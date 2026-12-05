-- ============================================================================
-- Migration 006: faculty tools (Batch 4)
--
--   courses.planned_classes   how many classes the faculty plans to hold
--                             (progress: "12 of 40 held")
--   expired_code_reports      used again as "attendance requests": a student
--                             who was in class but couldn't mark asks the
--                             faculty to mark them present. This makes sure
--                             the table has the columns the new code uses,
--                             whatever version of it the database has.
--
--   Safe to run more than once. Run on the database the server uses
--   ("postgres"). No data is deleted.
-- ============================================================================

ALTER TABLE courses ADD COLUMN IF NOT EXISTS planned_classes INTEGER;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS section  VARCHAR(10);
ALTER TABLE courses ADD COLUMN IF NOT EXISTS semester SMALLINT;

DO $$
BEGIN
    ALTER TABLE courses ADD CONSTRAINT courses_planned_classes_range
        CHECK (planned_classes IS NULL OR planned_classes BETWEEN 1 AND 500);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Looking up "does this faculty already have a course with this code?"
CREATE INDEX IF NOT EXISTS idx_courses_faculty_code
    ON courses (faculty_id, LOWER(code)) WHERE is_active;

-- ---------------------------------------------------------------------------
-- Attendance requests
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS expired_code_reports (
    id                SERIAL PRIMARY KEY,
    student_id        INTEGER NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
    session_id        INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    reason            TEXT NOT NULL,
    status            VARCHAR(10) NOT NULL DEFAULT 'pending',
    faculty_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
    faculty_response  TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at       TIMESTAMPTZ,
    UNIQUE (student_id, session_id)
);

ALTER TABLE expired_code_reports ADD COLUMN IF NOT EXISTS reason           TEXT;
ALTER TABLE expired_code_reports ADD COLUMN IF NOT EXISTS faculty_id       INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE expired_code_reports ADD COLUMN IF NOT EXISTS faculty_response TEXT;
ALTER TABLE expired_code_reports ADD COLUMN IF NOT EXISTS resolved_at      TIMESTAMPTZ;

-- Older copies of the table called the column report_reason and used
-- 'Pending'/'Approved'/'Rejected'. Bring them in line.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'expired_code_reports' AND column_name = 'report_reason') THEN
        EXECUTE 'UPDATE expired_code_reports SET reason = report_reason WHERE reason IS NULL';
        EXECUTE 'ALTER TABLE expired_code_reports ALTER COLUMN report_reason DROP NOT NULL';
    END IF;
END $$;
UPDATE expired_code_reports SET reason = 'No reason given' WHERE reason IS NULL;
UPDATE expired_code_reports SET status = LOWER(status) WHERE status <> LOWER(status);

CREATE INDEX IF NOT EXISTS idx_ecr_session_status ON expired_code_reports (session_id, status);
CREATE INDEX IF NOT EXISTS idx_ecr_status_created ON expired_code_reports (status, created_at DESC);

SELECT
    (SELECT COUNT(*) FROM courses)               AS courses,
    (SELECT COUNT(*) FROM expired_code_reports)  AS attendance_requests;