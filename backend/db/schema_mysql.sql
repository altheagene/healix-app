-- The clinic database for MySQL and TiDB. No data. The server runs this at startup, and
-- it only ever adds tables that are missing.
--
-- schema.sql is the SQLite version. Columns added later go in migrations.py AND here; a
-- test (tests/test_mysql.py) compares the two. Dates and times are text, as in SQLite:
-- "2026-01-31", "2026-01-31 09:05:00". AUTO_ID_CACHE 1 makes TiDB number rows 1, 2, 3
-- without gaps after a restart; MySQL reads it as a comment.

CREATE TABLE IF NOT EXISTS students (
    student_id VARCHAR(50) PRIMARY KEY,
    first_name VARCHAR(255) NOT NULL,
    middle_name VARCHAR(255),
    last_name VARCHAR(255) NOT NULL,
    birthday VARCHAR(32) NOT NULL,
    sex VARCHAR(32) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(50),
    department VARCHAR(255),
    level INTEGER,
    emergency_contact_name VARCHAR(255) NOT NULL,
    emergency_contact_phone VARCHAR(50) NOT NULL
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS conditions (
    condition_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    condition_name VARCHAR(255) NOT NULL
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS allergies (
    allergy_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    allergy_name VARCHAR(255) NOT NULL
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS patients (
    patient_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    is_student BOOLEAN NOT NULL,
    student_id VARCHAR(50) UNIQUE,
    department VARCHAR(255),
    level INTEGER,
    first_name VARCHAR(255) NOT NULL,
    middle_name VARCHAR(255),
    last_name VARCHAR(255) NOT NULL,
    birthday VARCHAR(32) NOT NULL,
    sex VARCHAR(32) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(50),
    notes TEXT,
    emergency_contact_name VARCHAR(255),
    emergency_contact_phone VARCHAR(50),
    archived INTEGER NOT NULL DEFAULT 0,
    strand VARCHAR(50)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS patient_allergies (
    patient_id INTEGER NOT NULL,
    allergy_id INTEGER NOT NULL,
    PRIMARY KEY (patient_id, allergy_id),
    FOREIGN KEY (patient_id) REFERENCES patients (patient_id),
    FOREIGN KEY (allergy_id) REFERENCES allergies (allergy_id)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS patient_conditions (
    patient_id INTEGER NOT NULL,
    condition_id INTEGER NOT NULL,
    PRIMARY KEY (patient_id, condition_id),
    FOREIGN KEY (patient_id) REFERENCES patients (patient_id),
    FOREIGN KEY (condition_id) REFERENCES conditions (condition_id)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS supplies_categories (
    category_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    category_name VARCHAR(255) NOT NULL
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS supplies (
    supply_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    supply_name VARCHAR(255) NOT NULL,
    brand VARCHAR(255),
    category_id INTEGER,
    description TEXT,
    auto_deduct BOOLEAN,
    is_active BOOLEAN,
    unit VARCHAR(100),
    reorder_level INTEGER,
    active_ingredients TEXT,
    min_hours INTEGER,
    FOREIGN KEY (category_id) REFERENCES supplies_categories (category_id)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS batches (
    batch_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    supply_id INTEGER NOT NULL,
    batch_number VARCHAR(100) UNIQUE NOT NULL,
    expiration_date VARCHAR(32),
    stock_level INTEGER,
    is_active BOOLEAN DEFAULT 1,
    FOREIGN KEY (supply_id) REFERENCES supplies (supply_id)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS inventory (
    inv_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    inv_date VARCHAR(32) NOT NULL,
    batch_id INTEGER NOT NULL,
    item_in INTEGER NOT NULL,
    item_out INTEGER NOT NULL,
    reason VARCHAR(50),
    note TEXT,
    staff_id INTEGER,
    visit_id INTEGER,
    created_at VARCHAR(32),
    FOREIGN KEY (batch_id) REFERENCES batches (batch_id)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS services (
    service_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    service_name VARCHAR(255) NOT NULL
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS staff_categories (
    staff_category_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    category_name VARCHAR(50) NOT NULL
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS staff (
    staff_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    first_name VARCHAR(255) NOT NULL,
    last_name VARCHAR(255) NOT NULL,
    staff_category_id INTEGER NOT NULL,
    sex VARCHAR(32),
    phone VARCHAR(50),
    email VARCHAR(255),
    username VARCHAR(100) UNIQUE,
    password VARCHAR(255),
    middle_name VARCHAR(255),
    birthday VARCHAR(32),
    is_active INTEGER NOT NULL DEFAULT 1,
    must_change_password INTEGER NOT NULL DEFAULT 0,
    totp_secret VARCHAR(255),
    totp_pending_secret VARCHAR(255),
    totp_enabled INTEGER NOT NULL DEFAULT 0,
    totp_last_step BIGINT,
    token_version INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (staff_category_id) REFERENCES staff_categories (staff_category_id)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS appointments (
    appointment_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    appointment_date VARCHAR(32),
    patient_id INTEGER NOT NULL,
    service_id INTEGER NOT NULL,
    start_time VARCHAR(32),
    status VARCHAR(50) NOT NULL,
    Notes TEXT,
    KEY idx_appointments_date (appointment_date),
    FOREIGN KEY (service_id) REFERENCES services (service_id)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS visit_logs (
    visit_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    appointment_id INTEGER,
    patient_id INTEGER NOT NULL,
    service_id INTEGER NOT NULL,
    staff_id INTEGER NOT NULL,
    visit_datetime VARCHAR(32) NOT NULL,
    Weight VARCHAR(100),
    Temperature VARCHAR(100),
    notes TEXT,
    complaint TEXT,
    assessment TEXT,
    treatment TEXT,
    time_in VARCHAR(32),
    time_out VARCHAR(32),
    disposition VARCHAR(50),
    referred_to TEXT,
    picked_up_by TEXT,
    picked_up_at VARCHAR(32),
    parent_notified INTEGER NOT NULL DEFAULT 0,
    notified_at VARCHAR(32),
    notified_method VARCHAR(100),
    notified_by VARCHAR(255),
    blood_pressure VARCHAR(100),
    pulse_rate VARCHAR(100),
    respiratory_rate VARCHAR(100),
    KEY idx_visit_logs_patient (patient_id, visit_datetime),
    KEY idx_visit_logs_date (visit_datetime),
    FOREIGN KEY (appointment_id) REFERENCES appointments (appointment_id),
    FOREIGN KEY (service_id) REFERENCES services (service_id)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS medication_details (
    medication_detail_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    visit_id INTEGER NOT NULL,
    supply_id INTEGER NOT NULL,
    quantity INTEGER,
    dose VARCHAR(255),
    given_at VARCHAR(32),
    given_by INTEGER,
    warning TEXT,
    override_reason TEXT,
    FOREIGN KEY (visit_id) REFERENCES visit_logs (visit_id),
    FOREIGN KEY (supply_id) REFERENCES supplies (supply_id)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS audit_logs (
    audit_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    created_at VARCHAR(32) NOT NULL,
    staff_id INTEGER,
    username VARCHAR(255),
    role_name VARCHAR(50),
    action VARCHAR(100) NOT NULL,
    resource VARCHAR(255),
    method VARCHAR(10),
    path TEXT,
    status_code INTEGER,
    ip_address VARCHAR(100),
    user_agent TEXT,
    details TEXT,
    success INTEGER NOT NULL,
    KEY idx_audit_logs_created_at (created_at),
    KEY idx_audit_logs_staff_id (staff_id),
    KEY idx_audit_logs_action (action)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS login_failures (
    throttle_key VARCHAR(400) NOT NULL,
    failed_at DOUBLE NOT NULL,
    KEY login_failures_key (throttle_key, failed_at)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
    staff_id INTEGER NOT NULL,
    code_hash VARCHAR(64) NOT NULL,
    used_at VARCHAR(32),
    KEY idx_mfa_recovery_codes_staff (staff_id)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS clinic_queue (
    queue_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    patient_id INTEGER NOT NULL,
    reason TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'waiting',
    arrived_at VARCHAR(32) NOT NULL,
    added_by INTEGER,
    called_at VARCHAR(32),
    called_by INTEGER,
    finished_at VARCHAR(32),
    visit_id INTEGER,
    KEY idx_clinic_queue_status (status, arrived_at)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;

CREATE TABLE IF NOT EXISTS excuse_slips (
    slip_id INTEGER PRIMARY KEY AUTO_INCREMENT,
    visit_id INTEGER NOT NULL,
    patient_id INTEGER NOT NULL,
    excused_from VARCHAR(255) NOT NULL,
    subject TEXT,
    instructor TEXT,
    from_time VARCHAR(32),
    to_time VARCHAR(32),
    pe_until VARCHAR(32),
    advice VARCHAR(100),
    issued_by INTEGER,
    issued_by_name VARCHAR(255),
    issued_by_role VARCHAR(50),
    issued_at VARCHAR(32) NOT NULL,
    KEY idx_excuse_slips_visit (visit_id)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE 1 */;
