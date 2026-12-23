"""Lets the models use MySQL or TiDB through the same few calls they make on SQLite.

connect() returns an object that acts like a sqlite3 connection: `?` and `:name`
placeholders, rows as tuples (or Row), `with conn:` to commit or roll back, and a
transaction that starts by itself at the first write. Models keep one version of each
query; the differences that syntax alone can bridge are bridged in _translate().

Connections are kept open and reused, because opening one over the internet takes many
times longer than the query itself.
"""

import os
import queue
import re
import time
from contextlib import suppress
from datetime import date, datetime
from decimal import Decimal
from functools import lru_cache

import mysql.connector
from mysql.connector.constants import ClientFlag

POOL_SIZE = 8
# A connection idle for longer than this is checked before use, in case it was closed.
IDLE_PING_SECONDS = 30
SYSTEM_CA_FILE = "/etc/ssl/certs/ca-certificates.crt"
LOCAL_HOSTS = ("127.0.0.1", "localhost", "::1")

HOST = os.environ.get("MYSQL_HOST", "").strip()
USES_TLS = os.environ.get("MYSQL_SSL", "").strip() == "1"

# || joins text as it does in SQLite, and a value that does not fit is refused, not cut short.
SQL_MODE = "STRICT_TRANS_TABLES,PIPES_AS_CONCAT,NO_ENGINE_SUBSTITUTION"

# The database said no to this value: duplicate, missing reference, wrong type, too long.
_REFUSED = {1022, 1048, 1062, 1264, 1265, 1292, 1364, 1366, 1406, 1451, 1452, 3819}

DatabaseError = mysql.connector.Error


class Refused(DatabaseError):
    """A write the database turned down, as opposed to a database that is not working."""


class Row(tuple):
    """A row read by position or by column name, like sqlite3.Row."""

    def __new__(cls, names, values):
        row = super().__new__(cls, values)
        row._names = names
        return row

    def keys(self):
        return list(self._names)

    def __getitem__(self, key):
        if isinstance(key, str):
            for index, name in enumerate(self._names):
                if name.lower() == key.lower():
                    return super().__getitem__(index)
            raise IndexError(f"No item with that key: {key}")
        return super().__getitem__(key)


_TOKENS = re.compile(
    r"""(?P<skip>'(?:[^']|'')*'|"[^"]*"|`[^`]*`|--[^\n]*)
      | (?P<mark>\?)
      | (?P<name>:[A-Za-z_]\w*)""",
    re.VERBOSE,
)


@lru_cache(maxsize=512)
def _translate(sql):
    """MySQL's spelling of a query, and the named parameters in the order it uses them."""
    names = []

    def swap(match):
        if match["skip"]:
            return match["skip"]
        if match["name"]:
            names.append(match["name"][1:])
        return "%s"

    sql = re.sub(r"\bAS\s+TEXT\)", "AS CHAR)", sql, flags=re.IGNORECASE)
    sql = re.sub(r"\bAS\s+INTEGER\)", "AS SIGNED)", sql, flags=re.IGNORECASE)
    # group_concat(x, ', ')  ->  group_concat(x SEPARATOR ', ')
    if "group_concat(" in sql.lower():
        sql = re.sub(r",\s*', '\)", " SEPARATOR ', ')", sql)
    return _TOKENS.sub(swap, sql), tuple(names)


def _plain(value):
    """SUM() comes back as Decimal, which JSON cannot carry."""
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    return value


def _check_values(values):
    for value in values:
        if value is not None and not isinstance(value, (str, int, float, bytes, Decimal, date, datetime)):
            raise Refused(f"A {type(value).__name__} cannot be stored in a column")
    return tuple(values)


class Cursor:
    def __init__(self, connection):
        self._connection = connection
        self._cursor = connection.raw.cursor(buffered=True)
        self.rowcount = -1
        self.lastrowid = None

    def execute(self, sql, params=()):
        if sql.lstrip()[:19].upper() == "PRAGMA FOREIGN_KEYS":
            return self  # always on in MySQL
        statement, names = _translate(sql)
        values = _check_values([params[name] for name in names] if isinstance(params, dict) else params)
        first_word = statement.split(None, 1)[0].upper()
        if first_word in ("INSERT", "UPDATE", "DELETE") or "FOR UPDATE" in statement:
            self._connection.begin()
        try:
            self._cursor.execute(statement, values)
        except mysql.connector.Error as error:
            if error.errno in _REFUSED:
                raise Refused(msg=error.msg, errno=error.errno, sqlstate=error.sqlstate) from error
            raise
        self.rowcount = self._cursor.rowcount
        self.lastrowid = self._cursor.lastrowid
        return self

    def executemany(self, sql, rows):
        for row in rows:
            self.execute(sql, row)
        return self

    def _row(self, values):
        values = [_plain(value) for value in values]
        if self._connection.row_factory:
            return self._connection.row_factory(self._cursor.column_names, values)
        return tuple(values)

    def fetchone(self):
        values = self._cursor.fetchone() if self._cursor.with_rows else None
        return None if values is None else self._row(values)

    def fetchall(self):
        return [self._row(values) for values in self._cursor.fetchall()] if self._cursor.with_rows else []

    def __iter__(self):
        return iter(self.fetchall())


class Connection:
    def __init__(self, raw, name):
        self.raw = raw
        self._name = name
        self._writing = False
        self.row_factory = None

    def begin(self):
        if not self._writing:
            self.raw.start_transaction()
            self._writing = True

    def cursor(self):
        return Cursor(self)

    def execute(self, sql, params=()):
        return self.cursor().execute(sql, params)

    def executemany(self, sql, rows):
        return self.cursor().executemany(sql, rows)

    def commit(self):
        if self._writing:
            self.raw.commit()
            self._writing = False

    def rollback(self):
        if self._writing:
            self._writing = False
            self.raw.rollback()

    def __enter__(self):
        return self

    def __exit__(self, kind, error, trace):
        if kind is None:
            self.commit()
        else:
            self.rollback()

    def close(self):
        """Back to the pool, unless something is wrong with it."""
        raw, self.raw = self.raw, None
        if raw is None:
            return
        try:
            if self._writing:
                raw.rollback()
            _pool(self._name).put_nowait((raw, time.monotonic()))
        except (mysql.connector.Error, queue.Full):
            _discard(raw)


_pools = {}


def _pool(name):
    # Most recently used first, so spare connections go idle instead of all staying half used.
    return _pools.setdefault(name, queue.LifoQueue(maxsize=POOL_SIZE))


def _discard(raw):
    with suppress(Exception):
        raw.close()


def connect(name):
    """A connection to the database called `name`, reused when one is free."""
    pool = _pool(name)
    while True:
        try:
            raw, last_used = pool.get_nowait()
        except queue.Empty:
            return Connection(_open(name), name)
        if time.monotonic() - last_used >= IDLE_PING_SECONDS:
            try:
                raw.ping(reconnect=False)
            except mysql.connector.Error:
                _discard(raw)
                continue
        return Connection(raw, name)


def create_database(name):
    """Makes the database itself if the server does not have it yet."""
    if not re.fullmatch(r"\w+", name):
        raise RuntimeError("MYSQL_DATABASE may only use letters, digits and _")
    raw = _open(None)
    try:
        with raw.cursor() as cursor:
            cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_bin")
    finally:
        _discard(raw)


def _open(name):
    tls = {
        "ssl_ca": os.environ.get("MYSQL_SSL_CA") or SYSTEM_CA_FILE,
        "ssl_verify_cert": True,
        "ssl_verify_identity": True,
    } if USES_TLS else {}
    raw = mysql.connector.connect(
        host=HOST,
        port=int(os.environ.get("MYSQL_PORT") or 3306),
        user=os.environ.get("MYSQL_USER", ""),
        password=os.environ.get("MYSQL_PASSWORD", ""),
        database=name,
        charset="utf8mb4",
        collation="utf8mb4_bin",
        time_zone="+00:00",
        sql_mode=SQL_MODE,
        autocommit=True,
        connection_timeout=15,
        # UPDATE reports the rows it matched, as SQLite does, not only those that changed.
        client_flags=[ClientFlag.FOUND_ROWS],
        **tls,
    )
    with raw.cursor() as cursor:
        cursor.execute("SET SESSION group_concat_max_len = 100000")
    return raw


def table_columns(conn, table):
    rows = conn.execute(
        "SELECT column_name FROM information_schema.columns"
        " WHERE table_schema = DATABASE() AND lower(table_name) = ?", [table.lower()]).fetchall()
    return {str(row[0]).lower() for row in rows}


def create_tables(conn, schema_file):
    """Adds every table that is not there yet. Existing ones, and their rows, are left alone."""
    with open(schema_file, encoding="utf-8") as f:
        statements = re.sub(r"(?m)^\s*--.*$", "", f.read()).split(";")
    for statement in statements:
        if statement.strip():
            conn.execute(statement)
