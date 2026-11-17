-- ============================================================================
-- Migration 002: bring an EXISTING InClass database up to schema v3.0
--
--   * safe to run more than once (idempotent)
--   * never deletes user data; the only DROPs are redundant indexes and
--     unused tables that are completely EMPTY
--   * run it inside one transaction:   psql "$DATABASE_URL" -1 -f 002_schema_upgrade.sql
--   * BACK UP FIRST:                   pg_dump "$DATABASE_URL" > backup_before_002.sql
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- A. Missing columns the application already uses
-- ---------------------------------------------------------------------------
-- users: faculty approval (also created by add_faculty_approval.sql)
ALTER TABLE users ADD COLUMN IF NOT EXISTS approval_status VARCHAR(10) NOT NULL DEFAULT 'approved';
ALTER TABLE users ADD COLUMN IF NOT EXISTS approved_by      INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS approved_at      TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
DO $$ BEGIN
    ALTER TABLE users ADD CONSTRAINT users_approval_status_check
        CHECK (approval_status IN ('pending', 'approved', 'rejected'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- courses: routes/registrations.js selects semester + academic_year
ALTER TABLE courses ADD COLUMN IF NOT EXISTS semester      SMALLINT;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS academic_year VARCHAR(9);

-- registrations: faculty "reject" writes rejection_reason
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- sessions: server timer + geofence
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS duration_seconds INTEGER;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS latitude   DOUBLE PRECISION;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS longitude  DOUBLE PRECISION;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS radius_m   INTEGER;

-- attendance: location + face evidence, review flag
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS face_score  REAL;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS latitude    DOUBLE PRECISION;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS longitude   DOUBLE PRECISION;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS accuracy_m  REAL;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS distance_m  REAL;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS flagged     BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS flag_reason TEXT;

-- expired_code_reports
ALTER TABLE expired_code_reports ADD COLUMN IF NOT EXISTS faculty_response TEXT;

-- webauthn_credentials: the table had sign_count/device_type, the code uses
-- counter/device_name/is_active/enrolled_at/last_used_at
ALTER TABLE webauthn_credentials ADD COLUMN IF NOT EXISTS counter      BIGINT  NOT NULL DEFAULT 0;
ALTER TABLE webauthn_credentials ADD COLUMN IF NOT EXISTS device_name  VARCHAR(100);
ALTER TABLE webauthn_credentials ADD COLUMN IF NOT EXISTS is_active    BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE webauthn_credentials ADD COLUMN IF NOT EXISTS enrolled_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE webauthn_credentials ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ;
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'webauthn_credentials' AND column_name = 'sign_count') THEN
        UPDATE webauthn_credentials SET counter = sign_count WHERE counter = 0 AND sign_count > 0;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'webauthn_credentials' AND column_name = 'device_type') THEN
        UPDATE webauthn_credentials SET device_name = device_type WHERE device_name IS NULL;
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- B. Missing tables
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

CREATE TABLE IF NOT EXISTS audit_logs (
    id           BIGSERIAL PRIMARY KEY,
    actor_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action       VARCHAR(60) NOT NULL,
    target_type  VARCHAR(30),
    target_id    INTEGER,
    metadata     JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address   VARCHAR(64),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------------
-- C. Session codes: unique only among LIVE sessions
-- ---------------------------------------------------------------------------
ALTER TABLE sessions DROP CONSTRAINT IF EXISTS sessions_session_code_key;
-- if two live sessions share a code (should not happen), close the older one
UPDATE sessions s SET is_active = FALSE
WHERE s.is_active AND s.session_code IS NOT NULL
  AND EXISTS (SELECT 1 FROM sessions n
              WHERE n.session_code = s.session_code AND n.is_active AND n.id > s.id);
CREATE UNIQUE INDEX IF NOT EXISTS sessions_active_code_key
    ON sessions (session_code) WHERE is_active AND session_code IS NOT NULL;

-- ---------------------------------------------------------------------------
-- D. Integrity: NOT NULL on keys, only when existing data allows it
-- ---------------------------------------------------------------------------
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('sessions','course_id'), ('attendance','session_id'), ('attendance','student_id'),
        ('attendance','course_id'), ('registrations','student_id'), ('registrations','course_id'),
        ('expired_code_reports','student_id'), ('expired_code_reports','session_id'),
        ('otps','user_id'), ('biometric_face','user_id'), ('webauthn_credentials','user_id')
    ) AS t(tbl, col)
    LOOP
        BEGIN
            EXECUTE format('ALTER TABLE %I ALTER COLUMN %I SET NOT NULL', r.tbl, r.col);
        EXCEPTION WHEN not_null_violation OR undefined_table OR undefined_column THEN
            RAISE NOTICE 'skipped NOT NULL on %.% (rows with NULL exist or table missing)', r.tbl, r.col;
        END;
    END LOOP;
END $$;

-- unique constraints that the code already assumes, created only if data is clean
DO $$ BEGIN
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON users (LOWER(email));
EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'skipped users_email_lower_key: duplicate emails differing only by case exist';
END $$;
DO $$ BEGIN
    CREATE UNIQUE INDEX IF NOT EXISTS users_college_roll_key
        ON users (college_id, roll_no) WHERE roll_no IS NOT NULL AND college_id IS NOT NULL;
EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'skipped users_college_roll_key: duplicate roll numbers in one college exist';
END $$;
DO $$ BEGIN
    CREATE UNIQUE INDEX IF NOT EXISTS expired_code_reports_student_session_key
        ON expired_code_reports (student_id, session_id);
EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'skipped expired_code_reports unique: duplicates exist';
END $$;

-- ---------------------------------------------------------------------------
-- E. Indexes: add the useful ones, drop the ones that duplicate a UNIQUE index
-- ---------------------------------------------------------------------------
DROP INDEX IF EXISTS idx_users_email;              -- same as the UNIQUE on email
DROP INDEX IF EXISTS idx_otps_user_id;             -- same as UNIQUE(user_id)
DROP INDEX IF EXISTS idx_sessions_session_code;    -- replaced by sessions_active_code_key
DROP INDEX IF EXISTS idx_sessions_is_active;       -- replaced by the two below
DROP INDEX IF EXISTS idx_users_role;               -- replaced by (role, approval_status)
DROP INDEX IF EXISTS idx_registrations_student_id; -- UNIQUE(student_id, course_id) covers it
DROP INDEX IF EXISTS idx_registrations_course_id;
DROP INDEX IF EXISTS idx_registrations_status;
DROP INDEX IF EXISTS idx_attendance_session_id;    -- UNIQUE(session_id, student_id) covers it
DROP INDEX IF EXISTS idx_attendance_student_id;

CREATE INDEX IF NOT EXISTS idx_users_role_approval     ON users (role, approval_status);
CREATE INDEX IF NOT EXISTS idx_registrations_course_status ON registrations (course_id, status);
CREATE INDEX IF NOT EXISTS idx_sessions_course_active  ON sessions (course_id, is_active);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry_active  ON sessions (code_expires_at) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_attendance_student_time ON attendance (student_id, marked_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_flagged      ON attendance (session_id) WHERE flagged;
CREATE INDEX IF NOT EXISTS idx_webauthn_user_active    ON webauthn_credentials (user_id) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_ecr_session_status      ON expired_code_reports (session_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_created           ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor             ON audit_logs (actor_id);

-- ---------------------------------------------------------------------------
-- F. CHECK constraints for new columns
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    ALTER TABLE sessions ADD CONSTRAINT sessions_duration_check
        CHECK (duration_seconds IS NULL OR duration_seconds BETWEEN 10 AND 3600);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    ALTER TABLE sessions ADD CONSTRAINT sessions_geo_check
        CHECK ((latitude  IS NULL OR latitude  BETWEEN -90  AND 90)
           AND (longitude IS NULL OR longitude BETWEEN -180 AND 180)
           AND (radius_m  IS NULL OR radius_m  BETWEEN 5 AND 5000));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- G. updated_at triggers
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_registrations_updated_at ON registrations;
CREATE TRIGGER trg_registrations_updated_at BEFORE UPDATE ON registrations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- H. Drop unused tables, but ONLY if they hold no data
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT; n BIGINT;
BEGIN
    FOREACH t IN ARRAY ARRAY['duplicate_reports', 'medical_leaves'] LOOP
        IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('SELECT count(*) FROM %I', t) INTO n;
            IF n = 0 THEN
                EXECUTE format('DROP TABLE %I', t);
                RAISE NOTICE 'dropped empty unused table %', t;
            ELSE
                RAISE NOTICE 'kept % (% rows)', t, n;
            END IF;
        END IF;
    END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- I. TIMESTAMP -> TIMESTAMPTZ for every column in the public schema.
--    Existing values are read as local time of the DATABASE timezone
--    (SHOW TimeZone), which is how Postgres wrote them via CURRENT_TIMESTAMP.
-- ---------------------------------------------------------------------------
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT table_name, column_name
             FROM information_schema.columns c
             JOIN information_schema.tables t USING (table_schema, table_name)
             WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
               AND c.data_type = 'timestamp without time zone'
    LOOP
        EXECUTE format(
            'ALTER TABLE %I ALTER COLUMN %I TYPE TIMESTAMPTZ USING %I AT TIME ZONE current_setting(''TimeZone'')',
            r.table_name, r.column_name, r.column_name);
        RAISE NOTICE 'converted %.% to timestamptz', r.table_name, r.column_name;
    END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- J. OPTIONAL clean-up, left commented on purpose. These columns exist in the
--    old schema but no route reads or writes them. Look at your data, then
--    uncomment what you want to remove (also good for DPDP data minimisation):
-- ---------------------------------------------------------------------------
-- ALTER TABLE users DROP COLUMN IF EXISTS gender;
-- ALTER TABLE users DROP COLUMN IF EXISTS date_of_birth;
-- ALTER TABLE users DROP COLUMN IF EXISTS address;
-- ALTER TABLE users DROP COLUMN IF EXISTS section;
-- ALTER TABLE users DROP COLUMN IF EXISTS year_semester;
-- ALTER TABLE users DROP COLUMN IF EXISTS college_id_number;
-- ALTER TABLE users DROP COLUMN IF EXISTS fingerprint_enrolled;
-- ALTER TABLE courses DROP COLUMN IF EXISTS year_semester;
-- ALTER TABLE sessions DROP COLUMN IF EXISTS location;
-- ALTER TABLE attendance DROP COLUMN IF EXISTS is_duplicate;
-- ALTER TABLE otps DROP COLUMN IF EXISTS is_used;
-- ALTER TABLE webauthn_credentials DROP COLUMN IF EXISTS sign_count;
-- ALTER TABLE webauthn_credentials DROP COLUMN IF EXISTS device_type;