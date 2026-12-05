-- ============================================================================
-- Migration 007: admin roles + sign-in security (Batch 5)
--
--   login_events   every successful sign-in: device, IP, new device or not.
--                  Shown to the user ("Recent sign-ins") and to admins.
--
--   Admin scope (no schema change, just a rule):
--     an admin whose users.college_id is NULL  = InClass admin (everything)
--     an admin with a college_id               = institution admin (only
--                                                that college's people)
--
--   Safe to run more than once. Run on the database the server uses
--   ("postgres"). No data is deleted.
-- ============================================================================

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

-- Faster admin lists
CREATE INDEX IF NOT EXISTS idx_users_role_college ON users (role, college_id);
CREATE INDEX IF NOT EXISTS idx_audit_action      ON audit_logs (action, created_at DESC);

SELECT
    (SELECT COUNT(*) FROM users WHERE role = 'admin' AND college_id IS NULL)     AS inclass_admins,
    (SELECT COUNT(*) FROM users WHERE role = 'admin' AND college_id IS NOT NULL) AS institution_admins;