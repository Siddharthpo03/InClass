-- ============================================================================
-- Migration 008: email alerts + reports (Batch 6)
--
--   users.email_prefs        what emails a person wants
--                            { "low_attendance": true, "weekly_summary": true }
--                            (missing key = on)
--   colleges.settings        institution switches
--                            { "student_alerts": true }  (missing key = on)
--   attendance_alerts        "we already warned this student about this
--                            course"; removed when they're back above the line,
--                            so a second drop warns them again
--   weekly_summaries         which faculty got which Monday summary (no
--                            double emails if the server restarts)
--
--   Safe to run more than once. Run on the database the server uses
--   ("postgres"). No data is deleted.
-- ============================================================================

ALTER TABLE users    ADD COLUMN IF NOT EXISTS email_prefs JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE colleges ADD COLUMN IF NOT EXISTS settings    JSONB NOT NULL DEFAULT '{}'::jsonb;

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

-- reports filter attendance by class date
CREATE INDEX IF NOT EXISTS idx_sessions_course_started ON sessions (course_id, started_at);

SELECT
    (SELECT COUNT(*) FROM attendance_alerts) AS alerts_sent,
    (SELECT COUNT(*) FROM weekly_summaries)  AS summaries_sent;