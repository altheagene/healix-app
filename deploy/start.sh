#!/usr/bin/env bash
# Start the API privately, wait for it, then start the public website.
# If either one stops, the container stops too, so the host restarts it.
set -u

# Shared by the two for as long as this container runs; the API refuses anyone without it.
HEALIX_PROXY_SECRET="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')"
export HEALIX_PROXY_SECRET

cd /app/backend
waitress-serve --host=127.0.0.1 --port=5000 app:app &
api=$!

ready=0
for _ in $(seq 1 90); do
  if (echo > /dev/tcp/127.0.0.1/5000) 2>/dev/null; then ready=1; break; fi
  if ! kill -0 "$api" 2>/dev/null; then
    echo "The API stopped while starting; see the error above." >&2
    exit 1
  fi
  sleep 1
done
if [ "$ready" = 0 ]; then
  echo "The API did not start within 90 seconds." >&2
  kill "$api" 2>/dev/null
  exit 1
fi

# The demo (demo_app.py): made-up records, on its own, without the clinic's settings. If it
# stops, it starts again by itself; the clinic carries on either way.
(
  while true; do
    env -u MYSQL_HOST -u MYSQL_USER -u MYSQL_PASSWORD -u HEALIX_SECRET \
      -u HEALIX_ADMIN_USERNAME -u HEALIX_ADMIN_PASSWORD \
      waitress-serve --host=127.0.0.1 --port=5001 demo_app:app
    echo "The demo stopped; starting it again." >&2
    sleep 5
  done
) &

cd /app
# The website has no use for the database's password or the session key.
env -u MYSQL_PASSWORD -u HEALIX_SECRET -u HEALIX_ADMIN_PASSWORD \
  PORT="${PORT:-10000}" node node_modules/@react-router/serve/bin.js ./build/server/index.js &
web=$!

trap 'kill "$api" "$web" 2>/dev/null' TERM INT
wait -n "$api" "$web"
status=$?
kill "$api" "$web" 2>/dev/null
exit "$status"
