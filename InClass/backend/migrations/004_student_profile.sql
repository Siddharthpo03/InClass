-- ============================================================================
-- Migration 004: keep everything the user enters at sign-up
--
--   section            'A'..'E' (students)
--   semester           1..10    (students; year = ceil(semester / 2))
--   college_id_number  ID-card number printed by the college (optional)
--
--   Also fills users.college / users.department (names) from the chosen
--   college_id / department_id, so old accounts show real names instead of
--   placeholders.
--
--   Safe to run more than once. Run it on the database the server uses
--   (the one named in DATABASE_URL, currently "postgres").
-- ============================================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS section VARCHAR(10);
ALTER TABLE users ADD COLUMN IF NOT EXISTS semester SMALLINT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS college_id_number VARCHAR(50);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_semester_range'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_semester_range
      CHECK (semester IS NULL OR semester BETWEEN 1 AND 10);
  END IF;
END $$;

-- Names from the picked college / department
UPDATE users u
   SET college = c.name
  FROM colleges c
 WHERE u.college_id = c.id
   AND (u.college IS NULL OR u.college = '' OR u.college <> c.name);

UPDATE users u
   SET department = d.name
  FROM departments d
 WHERE u.department_id = d.id
   AND (u.department IS NULL OR u.department = '' OR u.department <> d.name);

-- Faster "faculty of my college" lookups for course registration
CREATE INDEX IF NOT EXISTS idx_users_faculty_college
    ON users (college_id, department_id) WHERE role = 'faculty';

-- Show the result
SELECT id, name, role, college, department, section, semester
  FROM users
 ORDER BY id;