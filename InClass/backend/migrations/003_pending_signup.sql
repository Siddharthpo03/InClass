-- ============================================================================
-- Migration 003: pending signups (account is not active until onboarding ends)
--
--   registration_completed_at  NULL = signup still in progress (email + face
--                              not finished). Such accounts cannot sign in and
--                              are deleted automatically after 24 hours.
--   email_verified_at          set when the email OTP is verified.
--
--   Safe to run more than once. Existing accounts that already have a face
--   (and all admins) are marked complete, so nobody is locked out.
--
--   psql "$DATABASE_URL" -1 -f 003_pending_signup.sql
-- ============================================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS registration_completed_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

-- Grandfather existing accounts
UPDATE users
   SET registration_completed_at = COALESCE(created_at, CURRENT_TIMESTAMP)
 WHERE registration_completed_at IS NULL
   AND (role = 'admin' OR face_enrolled = TRUE OR embedding IS NOT NULL);

UPDATE users
   SET email_verified_at = COALESCE(registration_completed_at, CURRENT_TIMESTAMP)
 WHERE email_verified_at IS NULL
   AND registration_completed_at IS NOT NULL;

-- Old accounts that never set up a face are now "unfinished signups".
-- Give them 24 hours from now (signing in and finishing setup keeps them).
UPDATE users SET updated_at = CURRENT_TIMESTAMP
 WHERE registration_completed_at IS NULL;

-- Fast lookup for the cleanup job and "is this signup unfinished?" checks
CREATE INDEX IF NOT EXISTS idx_users_signup_pending
    ON users (created_at) WHERE registration_completed_at IS NULL;

-- Show what was done
SELECT
  COUNT(*) FILTER (WHERE registration_completed_at IS NOT NULL) AS active_accounts,
  COUNT(*) FILTER (WHERE registration_completed_at IS NULL)     AS unfinished_signups
FROM users;