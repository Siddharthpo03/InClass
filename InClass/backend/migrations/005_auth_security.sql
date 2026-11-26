-- ============================================================================
-- Migration 005: password reset + sign-out everywhere
--
--   users.token_version        bumped on password change / reset / "sign out
--                              of all devices" / deactivation -> every older
--                              sign-in token stops working at once
--   users.password_changed_at  when the password last changed
--   otps.purpose               'verify' (signup email) or 'reset' (password)
--   otps.attempts              wrong guesses; the code is destroyed after 5
--
--   Safe to run more than once. Run on the database the server uses
--   ("postgres"). Nobody is signed out by this migration.
-- ============================================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

ALTER TABLE otps ADD COLUMN IF NOT EXISTS purpose VARCHAR(20) NOT NULL DEFAULT 'verify';
ALTER TABLE otps ADD COLUMN IF NOT EXISTS attempts SMALLINT NOT NULL DEFAULT 0;

SELECT COUNT(*) AS users, MAX(token_version) AS max_token_version FROM users;