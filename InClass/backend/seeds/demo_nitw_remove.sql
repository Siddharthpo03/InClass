-- Removes everything added by demo_nitw.sql.
-- Your own accounts stay; only their links to demo courses go away.
BEGIN;
DELETE FROM courses WHERE description = 'inclass-demo';      -- also removes their classes, attendance, registrations
DELETE FROM users   WHERE email LIKE '%@demo.inclass.app';    -- demo faculty and students
COMMIT;

SELECT COUNT(*) AS demo_users_left FROM users WHERE email LIKE '%@demo.inclass.app';