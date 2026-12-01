PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS departments (
    department_id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS courses (
    course_id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    department_id INTEGER NOT NULL REFERENCES departments(department_id)
);
CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('student', 'staff', 'admin', 'viewer')),
    department_id INTEGER NOT NULL REFERENCES departments(department_id),
    course_id INTEGER REFERENCES courses(course_id),
    username TEXT UNIQUE,
    password_hash TEXT,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);
CREATE TABLE IF NOT EXISTS resources (
    resource_id INTEGER PRIMARY KEY,
    resource_name TEXT NOT NULL UNIQUE,
    resource_type TEXT NOT NULL,
    department_id INTEGER NOT NULL REFERENCES departments(department_id),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);
CREATE TABLE IF NOT EXISTS booking_statuses (
    status_id INTEGER PRIMARY KEY,
    status_name TEXT NOT NULL UNIQUE CHECK (status_name IN ('confirmed', 'cancelled', 'completed'))
);
INSERT OR IGNORE INTO booking_statuses VALUES (1, 'confirmed'), (2, 'cancelled'), (3, 'completed');
CREATE TABLE IF NOT EXISTS bookings (
    booking_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(user_id),
    resource_id INTEGER NOT NULL REFERENCES resources(resource_id),
    status_id INTEGER NOT NULL DEFAULT 1 REFERENCES booking_statuses(status_id),
    booking_date TEXT NOT NULL CHECK (length(booking_date) = 10),
    start_time TEXT NOT NULL CHECK (length(start_time) = 5),
    end_time TEXT NOT NULL CHECK (length(end_time) = 5),
    reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
    created_by INTEGER NOT NULL REFERENCES users(user_id),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (start_time < end_time)
);
-- audit_log intentionally does not reference bookings: deletion must retain the event.
CREATE TABLE IF NOT EXISTS audit_log (
    event_id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER NOT NULL REFERENCES users(user_id),
    booking_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    details TEXT NOT NULL,
    recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_booking_resource_date ON bookings(resource_id, booking_date);
CREATE INDEX IF NOT EXISTS idx_booking_date_status ON bookings(booking_date, status_id);
