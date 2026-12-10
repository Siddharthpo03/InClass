-- ============================================================================
-- InClass Database Schema v3.0
--
-- Fresh install:   run this whole file once on an empty database.
-- Existing DB:     do NOT run this; run migrations/002_schema_upgrade.sql.
--
-- Conventions
--   * every timestamp is TIMESTAMPTZ (no more server-timezone surprises)
--   * only columns the application actually reads or writes are kept
--   * lowercase status values everywhere
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;

-- Keeps updated_at honest without every route having to remember it.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- 1. COLLEGES
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS colleges (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(255) NOT NULL UNIQUE,
    country     VARCHAR(100) DEFAULT 'India',
    state       VARCHAR(100),
    city        VARCHAR(100),
    type        VARCHAR(50)  DEFAULT 'University',
    settings    JSONB        NOT NULL DEFAULT '{}'::jsonb,  -- { "student_alerts": false } (missing = on)
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------------
-- 2. DEPARTMENTS
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS departments (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(255) NOT NULL UNIQUE,
    code        VARCHAR(20),
    description TEXT,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------------
-- 3. USERS
--    college / department (text) are kept next to the *_id columns because
--    the auth routes read and write both. Retire the text ones later.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id                  SERIAL PRIMARY KEY,
    name                VARCHAR(255) NOT NULL,
    email               VARCHAR(255) NOT NULL,
    password            VARCHAR(255) NOT NULL,
    role                VARCHAR(20)  NOT NULL CHECK (role IN ('admin', 'faculty', 'student')),
    roll_no             VARCHAR(50),
    employee_id         VARCHAR(50),
    designation         VARCHAR(100),
    section             VARCHAR(10),
    semester            SMALLINT CONSTRAINT users_semester_range
                        CHECK (semester IS NULL OR semester BETWEEN 1 AND 10),
    college_id_number   VARCHAR(50),
    token_version       INTEGER      NOT NULL DEFAULT 0,  -- bump = sign out everywhere
    password_changed_at TIMESTAMPTZ,
    mobile_number       VARCHAR(20),
    country_code        VARCHAR(5)   DEFAULT '+91',
    passport_photo_url  TEXT,
    college             VARCHAR(255),
    department          VARCHAR(255),
    college_id          INTEGER REFERENCES colleges(id)    ON DELETE SET NULL,
    department_id       INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    -- face data (written by the ai_service)
    face_enrolled       BOOLEAN      NOT NULL DEFAULT FALSE,
    embedding           vector(512),
    -- faculty approval
    approval_status     VARCHAR(10)  NOT NULL DEFAULT 'approved'
                        CHECK (approval_status IN ('pending', 'approved', 'rejected')),
    approved_by         INTEGER REFERENCES users(id) ON DELETE SET NULL,
    approved_at         TIMESTAMPTZ,
    rejection_reason    TEXT,
    -- signup: NULL = still onboarding (cannot sign in; deleted after 24 h)
    registration_completed_at TIMESTAMPTZ,
    email_verified_at   TIMESTAMPTZ,
    email_prefs         JSONB        NOT NULL DEFAULT '{}'::jsonb,  -- { "low_attendance": false } (missing = on)
    is_active           BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_users_faculty_college
    ON users (college_id, department_id) WHERE role = 'faculty';
CREATE INDEX IF NOT EXISTS idx_users_signup_pending
    ON users (created_at) WHERE registration_completed_at IS NULL;
-- Case-insensitive unique email (Foo@x.com and foo@x.com are the same person)
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON users (LOWER(email));
-- A roll number is unique inside one college (auth.js already assumes this)
CREATE UNIQUE INDEX IF NOT EXISTS users_college_roll_key
    ON users (college_id, roll_no) WHERE roll_no IS NOT NULL AND college_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_role_approval  ON users (role, approval_status);
CREATE INDEX IF NOT EXISTS idx_users_college_id     ON users (college_id);
CREATE INDEX IF NOT EXISTS idx_users_department_id  ON users (department_id);
DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. COURSES
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS courses (
    id             SERIAL PRIMARY KEY,
    title          VARCHAR(255) NOT NULL,
    code           VARCHAR(50),
    description    TEXT,
    credits        INTEGER      DEFAULT 3 CHECK (credits IS NULL OR credits BETWEEN 0 AND 30),
    faculty_id     INTEGER REFERENCES users(id)       ON DELETE SET NULL,
    college_id     INTEGER REFERENCES colleges(id)    ON DELETE SET NULL,
    department_id  INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    section        VARCHAR(10),
    semester       SMALLINT,
    academic_year  VARCHAR(9),                      -- e.g. '2026-2027'
    planned_classes INTEGER CONSTRAINT courses_planned_classes_range
                   CHECK (planned_classes IS NULL OR planned_classes BETWEEN 1 AND 500),
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_courses_faculty_id    ON courses (faculty_id);
CREATE INDEX IF NOT EXISTS idx_courses_college_id    ON courses (college_id);
CREATE INDEX IF NOT EXISTS idx_courses_department_id ON courses (department_id);
CREATE INDEX IF NOT EXISTS idx_courses_faculty_code    ON courses (faculty_id, LOWER(code)) WHERE is_active;

-- ---------------------------------------------------------------------------
-- 5. SESSIONS  (one attendance window)
--    code_expires_at  = started_at + duration_seconds  (server-authoritative timer)
--    latitude/longitude/radius_m = geofence centre (faculty phone) + radius
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
    id               SERIAL PRIMARY KEY,
    course_id        INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    faculty_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
    session_code     VARCHAR(10),
    code_expires_at  TIMESTAMPTZ,
    duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds BETWEEN 10 AND 3600),
    started_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at         TIMESTAMPTZ,
    is_active        BOOLEAN     NOT NULL DEFAULT TRUE,
    latitude         DOUBLE PRECISION CHECK (latitude  IS NULL OR latitude  BETWEEN -90  AND 90),
    longitude        DOUBLE PRECISION CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
    radius_m         INTEGER CHECK (radius_m IS NULL OR radius_m BETWEEN 5 AND 5000),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Codes only have to be unique among LIVE sessions. A global UNIQUE would
-- eventually collide with an old code and make "start session" fail.
CREATE UNIQUE INDEX IF NOT EXISTS sessions_active_code_key
    ON sessions (session_code) WHERE is_active AND session_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sessions_course_active ON sessions (course_id, is_active);
CREATE INDEX IF NOT EXISTS idx_sessions_faculty_id    ON sessions (faculty_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry_active ON sessions (code_expires_at) WHERE is_active;

-- ---------------------------------------------------------------------------
-- 6. ATTENDANCE
--    No is_duplicate column: UNIQUE(session_id, student_id) already makes a
--    duplicate impossible.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS attendance (
    id             SERIAL PRIMARY KEY,
    session_id     INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    student_id     INTEGER NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
    course_id      INTEGER NOT NULL REFERENCES courses(id)  ON DELETE CASCADE,
    status         VARCHAR(10) NOT NULL DEFAULT 'present'
                   CHECK (status IN ('present', 'absent', 'late', 'excused')),
    marked_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    marked_by      VARCHAR(10) NOT NULL DEFAULT 'student'
                   CHECK (marked_by IN ('student', 'faculty', 'system')),
    face_verified  BOOLEAN NOT NULL DEFAULT FALSE,
    face_score     REAL,
    -- location evidence (for geofence + faculty review)
    latitude       DOUBLE PRECISION,
    longitude      DOUBLE PRECISION,
    accuracy_m     REAL,
    distance_m     REAL,
    flagged        BOOLEAN NOT NULL DEFAULT FALSE,
    flag_reason    TEXT,
    notes          TEXT,
    UNIQUE (session_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_attendance_student_time ON attendance (student_id, marked_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_course_id    ON attendance (course_id);
CREATE INDEX IF NOT EXISTS idx_attendance_flagged      ON attendance (session_id) WHERE flagged;

-- ---------------------------------------------------------------------------
-- 7. REGISTRATIONS  (student -> course, approved by the faculty)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS registrations (
    id                SERIAL PRIMARY KEY,
    student_id        INTEGER NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
    course_id         INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    status            VARCHAR(10) NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'approved', 'rejected')),
    rejection_reason  TEXT,
    registered_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (student_id, course_id)
);
CREATE INDEX IF NOT EXISTS idx_registrations_course_status ON registrations (course_id, status);
DROP TRIGGER IF EXISTS trg_registrations_updated_at ON registrations;
CREATE TRIGGER trg_registrations_updated_at BEFORE UPDATE ON registrations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 8. OTPs  (password reset / email verification; one live OTP per user)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS otps (
    id          SERIAL PRIMARY KEY,
    user_id     INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    email       VARCHAR(255),
    otp_hash    VARCHAR(64) NOT NULL,
    purpose     VARCHAR(20) NOT NULL DEFAULT 'verify',   -- verify | reset
    attempts    SMALLINT    NOT NULL DEFAULT 0,
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------------
-- 9. BIOMETRIC FACE (legacy encrypted copy; auth.js still LEFT JOINs it)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS biometric_face (
    id                   SERIAL PRIMARY KEY,
    user_id              INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    encrypted_embedding  TEXT,
    embedding_version    VARCHAR(20) DEFAULT 'v1',
    is_active            BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_biometric_face_user_id ON biometric_face (user_id);

-- ---------------------------------------------------------------------------
-- 10. WEBAUTHN CREDENTIALS  (columns now match routes/biometrics.js)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS webauthn_credentials (
    id             SERIAL PRIMARY KEY,
    user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    credential_id  TEXT    NOT NULL UNIQUE,
    public_key     TEXT    NOT NULL,
    counter        BIGINT  NOT NULL DEFAULT 0,
    device_name    VARCHAR(100),
    is_active      BOOLEAN     NOT NULL DEFAULT TRUE,
    enrolled_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_used_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_webauthn_user_active ON webauthn_credentials (user_id) WHERE is_active;

-- ---------------------------------------------------------------------------
-- 11. BIOMETRIC CONSENT  (this table was missing; /consent and /status need it)
--     One row per user; withdrawn_at supports consent withdrawal (DPDP).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS biometric_consent (
    id               SERIAL PRIMARY KEY,
    user_id          INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    method           VARCHAR(30),
    consent_version  VARCHAR(20) NOT NULL DEFAULT 'v1',
    ip_address       VARCHAR(64),
    user_agent       TEXT,
    is_active        BOOLEAN     NOT NULL DEFAULT TRUE,
    consented_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    withdrawn_at     TIMESTAMPTZ
);

-- ---------------------------------------------------------------------------
-- 12. EXPIRED-CODE REPORTS  (student says "my code expired, please mark me")
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS expired_code_reports (
    id                SERIAL PRIMARY KEY,
    student_id        INTEGER NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
    session_id        INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    reason            TEXT NOT NULL,
    status            VARCHAR(10) NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'approved', 'rejected')),
    faculty_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
    faculty_response  TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at       TIMESTAMPTZ,
    UNIQUE (student_id, session_id)
);
CREATE INDEX IF NOT EXISTS idx_ecr_session_status ON expired_code_reports (session_id, status);
CREATE INDEX IF NOT EXISTS idx_ecr_status_created ON expired_code_reports (status, created_at DESC);

-- ---------------------------------------------------------------------------
-- 13. AUDIT LOGS  (who approved / overrode / exported what)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
    id           BIGSERIAL PRIMARY KEY,
    actor_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action       VARCHAR(60) NOT NULL,        -- e.g. 'faculty.approve'
    target_type  VARCHAR(30),                 -- e.g. 'user', 'session'
    target_id    INTEGER,
    metadata     JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address   VARCHAR(64),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor   ON audit_logs (actor_id);

-- ---------------------------------------------------------------------------
-- 13b. LOGIN EVENTS  (every successful sign-in: device, network, new or not)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS login_events (
    id          BIGSERIAL PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device      VARCHAR(120),
    ip_address  VARCHAR(64),
    new_device  BOOLEAN NOT NULL DEFAULT FALSE,
    method      VARCHAR(20) NOT NULL DEFAULT 'password',   -- password | device_code
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_login_events_user ON login_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_role_college ON users (role, college_id);
CREATE INDEX IF NOT EXISTS idx_audit_action      ON audit_logs (action, created_at DESC);

-- ---------------------------------------------------------------------------
-- 13c. EMAIL ALERTS  (jobs/notifications.js)
--      attendance_alerts: already warned this student about this course
--      (row removed once they're back above the line, so a new drop warns again)
--      weekly_summaries: Monday summary already sent for that week
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS attendance_alerts (
    student_id  INTEGER NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
    course_id   INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    percentage  SMALLINT NOT NULL,
    sent_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id, course_id)
);
CREATE TABLE IF NOT EXISTS weekly_summaries (
    faculty_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    week_start  DATE    NOT NULL,
    sent_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (faculty_id, week_start)
);
CREATE INDEX IF NOT EXISTS idx_sessions_course_started ON sessions (course_id, started_at);

-- ---------------------------------------------------------------------------
-- 13d. PUBLIC SITE FORMS  (routes/contact.js, admin -> Messages)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS contact_messages (
    id          SERIAL PRIMARY KEY,
    kind        VARCHAR(20)  NOT NULL
                CHECK (kind IN ('contact', 'report', 'support', 'newsletter', 'job')),
    name        VARCHAR(120),
    email       VARCHAR(255) NOT NULL,
    phone       VARCHAR(40),
    subject     VARCHAR(200),
    message     TEXT,
    details     JSONB        NOT NULL DEFAULT '{}'::jsonb,   -- form-specific fields
    status      VARCHAR(12)  NOT NULL DEFAULT 'new'
                CHECK (status IN ('new', 'read', 'done')),
    ip_hash     VARCHAR(64),                                  -- hashed, for abuse checks only
    user_agent  VARCHAR(255),
    handled_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
    handled_at  TIMESTAMPTZ,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_status ON contact_messages (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_messages_kind   ON contact_messages (kind, created_at DESC);
-- one newsletter sign-up per address
CREATE UNIQUE INDEX IF NOT EXISTS uq_contact_messages_newsletter
    ON contact_messages (LOWER(email)) WHERE kind = 'newsletter';

-- ---------------------------------------------------------------------------
-- 14. SEED DATA (departments, colleges). Safe to re-run.
-- ---------------------------------------------------------------------------
INSERT INTO departments (name, code, description) VALUES
('Computer Science and Engineering', 'CSE', 'Computer Science and Engineering'),
('Electrical Engineering', 'EE', 'Electrical and Electronics Engineering'),
('Mechanical Engineering', 'ME', 'Mechanical Engineering'),
('Civil Engineering', 'CE', 'Civil Engineering'),
('Chemical Engineering', 'CHE', 'Chemical Engineering'),
('Aerospace Engineering', 'AE', 'Aerospace and Aeronautical Engineering'),
('Biomedical Engineering', 'BME', 'Biomedical and Bioengineering'),
('Mathematics', 'MATH', 'Mathematics and Applied Mathematics'),
('Physics', 'PHY', 'Physics and Applied Physics'),
('Chemistry', 'CHEM', 'Chemistry and Chemical Sciences'),
('Biology', 'BIO', 'Biological Sciences'),
('Biotechnology', 'BT', 'Biotechnology and Life Sciences'),
('Information Technology', 'IT', 'Information Technology'),
('Electronics and Communication Engineering', 'ECE', 'Electronics and Communication Engineering'),
('Data Science', 'DS', 'Data Science and Analytics'),
('Artificial Intelligence', 'AI', 'Artificial Intelligence and Machine Learning'),
('Cybersecurity', 'CSEC', 'Cybersecurity and Information Security'),
('Software Engineering', 'SE', 'Software Engineering'),
('Business Administration', 'MBA', 'Business Administration and Management'),
('Economics', 'ECON', 'Economics and Finance'),
('English', 'ENG', 'English Language and Literature'),
('History', 'HIST', 'History and Social Sciences'),
('Psychology', 'PSY', 'Psychology and Behavioral Sciences'),
('Architecture', 'ARCH', 'Architecture and Design'),
('Pharmacy', 'PHARM', 'Pharmaceutical Sciences'),
('Medicine', 'MED', 'Medical Sciences'),
('Law', 'LAW', 'Law and Legal Studies'),
('Education', 'EDU', 'Education and Teaching'),
('Environmental Science', 'ENV', 'Environmental Science and Engineering'),
('Materials Science', 'MS', 'Materials Science and Engineering')
ON CONFLICT (name) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 15. SEED: COLLEGES (Real World)
-- ---------------------------------------------------------------------------
INSERT INTO colleges (name, country, state, city, type) VALUES
-- NITs India
('NIT Warangal', 'India', 'Telangana', 'Warangal', 'Institute'),
('NIT Trichy', 'India', 'Tamil Nadu', 'Tiruchirappalli', 'Institute'),
('NIT Surathkal', 'India', 'Karnataka', 'Mangalore', 'Institute'),
('NIT Calicut', 'India', 'Kerala', 'Kozhikode', 'Institute'),
('NIT Rourkela', 'India', 'Odisha', 'Rourkela', 'Institute'),
('NIT Jaipur', 'India', 'Rajasthan', 'Jaipur', 'Institute'),
('NIT Kurukshetra', 'India', 'Haryana', 'Kurukshetra', 'Institute'),
('NIT Durgapur', 'India', 'West Bengal', 'Durgapur', 'Institute'),
('NIT Silchar', 'India', 'Assam', 'Silchar', 'Institute'),
('NIT Allahabad', 'India', 'Uttar Pradesh', 'Prayagraj', 'Institute'),
('NIT Nagpur', 'India', 'Maharashtra', 'Nagpur', 'Institute'),
('NIT Bhopal', 'India', 'Madhya Pradesh', 'Bhopal', 'Institute'),
('NIT Patna', 'India', 'Bihar', 'Patna', 'Institute'),
('NIT Raipur', 'India', 'Chhattisgarh', 'Raipur', 'Institute'),
('NIT Srinagar', 'India', 'Jammu and Kashmir', 'Srinagar', 'Institute'),
('NIT Hamirpur', 'India', 'Himachal Pradesh', 'Hamirpur', 'Institute'),
('NIT Jalandhar', 'India', 'Punjab', 'Jalandhar', 'Institute'),
('NIT Agartala', 'India', 'Tripura', 'Agartala', 'Institute'),
('NIT Meghalaya', 'India', 'Meghalaya', 'Shillong', 'Institute'),
('NIT Manipur', 'India', 'Manipur', 'Imphal', 'Institute'),
('NIT Mizoram', 'India', 'Mizoram', 'Aizawl', 'Institute'),
('NIT Nagaland', 'India', 'Nagaland', 'Dimapur', 'Institute'),
('NIT Puducherry', 'India', 'Puducherry', 'Karaikal', 'Institute'),
('NIT Sikkim', 'India', 'Sikkim', 'Ravangla', 'Institute'),
('NIT Arunachal Pradesh', 'India', 'Arunachal Pradesh', 'Yupia', 'Institute'),
('NIT Goa', 'India', 'Goa', 'Ponda', 'Institute'),
('NIT Delhi', 'India', 'Delhi', 'New Delhi', 'Institute'),
('NIT Andhra Pradesh', 'India', 'Andhra Pradesh', 'Tadepalligudem', 'Institute'),
('NIT Uttarakhand', 'India', 'Uttarakhand', 'Srinagar', 'Institute'),
('NIT Jamshedpur', 'India', 'Jharkhand', 'Jamshedpur', 'Institute'),
-- IITs India
('IIT Bombay', 'India', 'Maharashtra', 'Mumbai', 'Institute'),
('IIT Delhi', 'India', 'Delhi', 'New Delhi', 'Institute'),
('IIT Madras', 'India', 'Tamil Nadu', 'Chennai', 'Institute'),
('IIT Kanpur', 'India', 'Uttar Pradesh', 'Kanpur', 'Institute'),
('IIT Kharagpur', 'India', 'West Bengal', 'Kharagpur', 'Institute'),
('IIT Roorkee', 'India', 'Uttarakhand', 'Roorkee', 'Institute'),
('IIT Guwahati', 'India', 'Assam', 'Guwahati', 'Institute'),
('IIT Hyderabad', 'India', 'Telangana', 'Hyderabad', 'Institute'),
('IIT Indore', 'India', 'Madhya Pradesh', 'Indore', 'Institute'),
('IIT Jodhpur', 'India', 'Rajasthan', 'Jodhpur', 'Institute'),
('IIT Mandi', 'India', 'Himachal Pradesh', 'Mandi', 'Institute'),
('IIT Patna', 'India', 'Bihar', 'Patna', 'Institute'),
('IIT Ropar', 'India', 'Punjab', 'Ropar', 'Institute'),
('IIT Bhubaneswar', 'India', 'Odisha', 'Bhubaneswar', 'Institute'),
('IIT Gandhinagar', 'India', 'Gujarat', 'Gandhinagar', 'Institute'),
('IIT Varanasi (BHU)', 'India', 'Uttar Pradesh', 'Varanasi', 'Institute'),
('IIT Palakkad', 'India', 'Kerala', 'Palakkad', 'Institute'),
('IIT Tirupati', 'India', 'Andhra Pradesh', 'Tirupati', 'Institute'),
('IIT Dhanbad (ISM)', 'India', 'Jharkhand', 'Dhanbad', 'Institute'),
('IIT Bhilai', 'India', 'Chhattisgarh', 'Bhilai', 'Institute'),
('IIT Goa', 'India', 'Goa', 'Ponda', 'Institute'),
('IIT Jammu', 'India', 'Jammu and Kashmir', 'Jammu', 'Institute'),
('IIT Dharwad', 'India', 'Karnataka', 'Dharwad', 'Institute'),
-- IIMs India
('IIM Ahmedabad', 'India', 'Gujarat', 'Ahmedabad', 'Institute'),
('IIM Bangalore', 'India', 'Karnataka', 'Bangalore', 'Institute'),
('IIM Calcutta', 'India', 'West Bengal', 'Kolkata', 'Institute'),
('IIM Lucknow', 'India', 'Uttar Pradesh', 'Lucknow', 'Institute'),
('IIM Kozhikode', 'India', 'Kerala', 'Kozhikode', 'Institute'),
('IIM Indore', 'India', 'Madhya Pradesh', 'Indore', 'Institute'),
('IIM Shillong', 'India', 'Meghalaya', 'Shillong', 'Institute'),
('IIM Rohtak', 'India', 'Haryana', 'Rohtak', 'Institute'),
('IIM Ranchi', 'India', 'Jharkhand', 'Ranchi', 'Institute'),
('IIM Raipur', 'India', 'Chhattisgarh', 'Raipur', 'Institute'),
('IIM Trichy', 'India', 'Tamil Nadu', 'Tiruchirappalli', 'Institute'),
('IIM Udaipur', 'India', 'Rajasthan', 'Udaipur', 'Institute'),
('IIM Kashipur', 'India', 'Uttarakhand', 'Kashipur', 'Institute'),
('IIM Nagpur', 'India', 'Maharashtra', 'Nagpur', 'Institute'),
('IIM Visakhapatnam', 'India', 'Andhra Pradesh', 'Visakhapatnam', 'Institute'),
('IIM Bodh Gaya', 'India', 'Bihar', 'Bodh Gaya', 'Institute'),
('IIM Sirmaur', 'India', 'Himachal Pradesh', 'Sirmaur', 'Institute'),
('IIM Sambalpur', 'India', 'Odisha', 'Sambalpur', 'Institute'),
('IIM Jammu', 'India', 'Jammu and Kashmir', 'Jammu', 'Institute'),
('IIM Amritsar', 'India', 'Punjab', 'Amritsar', 'Institute'),
-- IISc & Other Premier Institutes
('Indian Institute of Science', 'India', 'Karnataka', 'Bangalore', 'Institute'),
('BITS Pilani', 'India', 'Rajasthan', 'Pilani', 'Institute'),
('BITS Hyderabad', 'India', 'Telangana', 'Hyderabad', 'Institute'),
('BITS Goa', 'India', 'Goa', 'Goa', 'Institute'),
('BITS Mumbai', 'India', 'Maharashtra', 'Mumbai', 'Institute'),
('VIT Vellore', 'India', 'Tamil Nadu', 'Vellore', 'University'),
('VIT Chennai', 'India', 'Tamil Nadu', 'Chennai', 'University'),
('VIT Amaravati', 'India', 'Andhra Pradesh', 'Amaravati', 'University'),
('VIT Bhopal', 'India', 'Madhya Pradesh', 'Bhopal', 'University'),
('Manipal Institute of Technology', 'India', 'Karnataka', 'Manipal', 'Institute'),
('SRM Institute of Science and Technology', 'India', 'Tamil Nadu', 'Chennai', 'University'),
('Amrita Vishwa Vidyapeetham', 'India', 'Tamil Nadu', 'Coimbatore', 'University'),
('Thapar Institute of Engineering', 'India', 'Punjab', 'Patiala', 'Institute'),
('SASTRA University', 'India', 'Tamil Nadu', 'Thanjavur', 'University'),
('PSG College of Technology', 'India', 'Tamil Nadu', 'Coimbatore', 'College'),
('SSN College of Engineering', 'India', 'Tamil Nadu', 'Chennai', 'College'),
('RV College of Engineering', 'India', 'Karnataka', 'Bangalore', 'College'),
('PES University', 'India', 'Karnataka', 'Bangalore', 'University'),
('BMS College of Engineering', 'India', 'Karnataka', 'Bangalore', 'College'),
('MSRIT', 'India', 'Karnataka', 'Bangalore', 'Institute'),
('Jadavpur University', 'India', 'West Bengal', 'Kolkata', 'University'),
('Anna University', 'India', 'Tamil Nadu', 'Chennai', 'University'),
('Osmania University', 'India', 'Telangana', 'Hyderabad', 'University'),
('University of Hyderabad', 'India', 'Telangana', 'Hyderabad', 'University'),
('JNTU Hyderabad', 'India', 'Telangana', 'Hyderabad', 'University'),
('JNTU Kakinada', 'India', 'Andhra Pradesh', 'Kakinada', 'University'),
('JNTU Anantapur', 'India', 'Andhra Pradesh', 'Anantapur', 'University'),
('Andhra University', 'India', 'Andhra Pradesh', 'Visakhapatnam', 'University'),
('Sri Venkateswara University', 'India', 'Andhra Pradesh', 'Tirupati', 'University'),
('Kakatiya University', 'India', 'Telangana', 'Warangal', 'University'),
('University of Delhi', 'India', 'Delhi', 'New Delhi', 'University'),
('Jawaharlal Nehru University', 'India', 'Delhi', 'New Delhi', 'University'),
('University of Mumbai', 'India', 'Maharashtra', 'Mumbai', 'University'),
('Pune University', 'India', 'Maharashtra', 'Pune', 'University'),
('University of Calcutta', 'India', 'West Bengal', 'Kolkata', 'University'),
('University of Madras', 'India', 'Tamil Nadu', 'Chennai', 'University'),
('Bangalore University', 'India', 'Karnataka', 'Bangalore', 'University'),
('Kerala University', 'India', 'Kerala', 'Thiruvananthapuram', 'University'),
('Calicut University', 'India', 'Kerala', 'Malappuram', 'University'),
('Cochin University of Science and Technology', 'India', 'Kerala', 'Kochi', 'University'),
('Gujarat University', 'India', 'Gujarat', 'Ahmedabad', 'University'),
('Rajasthan University', 'India', 'Rajasthan', 'Jaipur', 'University'),
('Panjab University', 'India', 'Punjab', 'Chandigarh', 'University'),
('Banaras Hindu University', 'India', 'Uttar Pradesh', 'Varanasi', 'University'),
('Aligarh Muslim University', 'India', 'Uttar Pradesh', 'Aligarh', 'University'),
('Hyderabad Central University', 'India', 'Telangana', 'Hyderabad', 'University'),
-- US Universities
('Massachusetts Institute of Technology', 'USA', 'Massachusetts', 'Cambridge', 'Institute'),
('Stanford University', 'USA', 'California', 'Stanford', 'University'),
('Harvard University', 'USA', 'Massachusetts', 'Cambridge', 'University'),
('California Institute of Technology', 'USA', 'California', 'Pasadena', 'Institute'),
('Carnegie Mellon University', 'USA', 'Pennsylvania', 'Pittsburgh', 'University'),
('University of California Berkeley', 'USA', 'California', 'Berkeley', 'University'),
('Princeton University', 'USA', 'New Jersey', 'Princeton', 'University'),
('Yale University', 'USA', 'Connecticut', 'New Haven', 'University'),
('Columbia University', 'USA', 'New York', 'New York', 'University'),
('University of Chicago', 'USA', 'Illinois', 'Chicago', 'University'),
('University of Pennsylvania', 'USA', 'Pennsylvania', 'Philadelphia', 'University'),
('Cornell University', 'USA', 'New York', 'Ithaca', 'University'),
('Johns Hopkins University', 'USA', 'Maryland', 'Baltimore', 'University'),
('University of Michigan', 'USA', 'Michigan', 'Ann Arbor', 'University'),
('University of California Los Angeles', 'USA', 'California', 'Los Angeles', 'University'),
('New York University', 'USA', 'New York', 'New York', 'University'),
('Duke University', 'USA', 'North Carolina', 'Durham', 'University'),
('Northwestern University', 'USA', 'Illinois', 'Evanston', 'University'),
('Georgia Institute of Technology', 'USA', 'Georgia', 'Atlanta', 'Institute'),
('University of Texas Austin', 'USA', 'Texas', 'Austin', 'University'),
-- UK Universities
('University of Oxford', 'UK', 'England', 'Oxford', 'University'),
('University of Cambridge', 'UK', 'England', 'Cambridge', 'University'),
('Imperial College London', 'UK', 'England', 'London', 'College'),
('University College London', 'UK', 'England', 'London', 'University'),
('London School of Economics', 'UK', 'England', 'London', 'School'),
('University of Edinburgh', 'UK', 'Scotland', 'Edinburgh', 'University'),
('University of Manchester', 'UK', 'England', 'Manchester', 'University'),
('Kings College London', 'UK', 'England', 'London', 'College'),
-- Australian Universities
('University of Melbourne', 'Australia', 'Victoria', 'Melbourne', 'University'),
('Australian National University', 'Australia', 'ACT', 'Canberra', 'University'),
('University of Sydney', 'Australia', 'New South Wales', 'Sydney', 'University'),
('University of Queensland', 'Australia', 'Queensland', 'Brisbane', 'University'),
('UNSW Sydney', 'Australia', 'New South Wales', 'Sydney', 'University'),
-- Canadian Universities
('University of Toronto', 'Canada', 'Ontario', 'Toronto', 'University'),
('McGill University', 'Canada', 'Quebec', 'Montreal', 'University'),
('University of British Columbia', 'Canada', 'British Columbia', 'Vancouver', 'University'),
('University of Waterloo', 'Canada', 'Ontario', 'Waterloo', 'University'),
-- Singapore
('National University of Singapore', 'Singapore', NULL, 'Singapore', 'University'),
('Nanyang Technological University', 'Singapore', NULL, 'Singapore', 'University'),
-- Other
('ETH Zurich', 'Switzerland', NULL, 'Zurich', 'Institute'),
('Technical University of Munich', 'Germany', 'Bavaria', 'Munich', 'University'),
('University of Tokyo', 'Japan', 'Tokyo', 'Tokyo', 'University'),
('Peking University', 'China', 'Beijing', 'Beijing', 'University'),
('Tsinghua University', 'China', 'Beijing', 'Beijing', 'University')
ON CONFLICT (name) DO NOTHING;