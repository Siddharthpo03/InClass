-- ============================================================================
-- InClass demo data: NIT Warangal (CSE + ECE)
--
-- Adds, for testing and demos:
--   * 6 faculty (4 CSE, 2 ECE), approved
--   * 8 courses for semester 5, 2026-27
--   * 48 students (CSE sections A and B, plus some ECE)
--   * course registrations (mostly approved, a few waiting)
--   * 4 weeks of finished classes with attendance (present / absent / flagged)
--
-- Also links YOUR test accounts so their screens have data:
--   * student siddharthpulugujja@gmail.com -> 3 CSE courses + past attendance
--   * faculty nitwlab@gmail.com            -> 2 courses with students, history
--                                            and 3 join requests to approve
--   (If either account has no college yet, it is set to NIT Warangal CSE.)
--
-- Demo accounts use @demo.inclass.app emails and CANNOT sign in (no password,
-- no face). They only fill lists, rosters and reports.
--
-- Safe to run again: it first removes the previous demo data.
-- Run on the database the server uses ("postgres").
-- To remove everything later: run demo_nitw_remove.sql
-- ============================================================================

BEGIN;

-- ---------- 0. remove previous demo data ----------
DELETE FROM courses WHERE description = 'inclass-demo';
DELETE FROM users   WHERE email LIKE '%@demo.inclass.app';

DO $$
DECLARE
  v_college   INT;
  v_cse       INT;
  v_ece       INT;
  v_me_stu    INT;
  v_me_fac    INT;
  v_fac       INT[] := '{}';
  v_course    INT;
  v_courses   INT[] := '{}';
  v_session   INT;
  v_start     TIMESTAMPTZ;
  v_day       INT;
  v_hour      INT;
  v_pick      INT;
  i           INT;
  r           RECORD;
  NITW_LAT CONSTANT DOUBLE PRECISION := 17.9837;
  NITW_LNG CONSTANT DOUBLE PRECISION := 79.5300;
  NO_LOGIN CONSTANT TEXT := '!demo-account-no-login';
BEGIN
  SELECT id INTO v_college FROM colleges WHERE name ILIKE '%warangal%' ORDER BY id LIMIT 1;
  SELECT id INTO v_cse FROM departments WHERE name ILIKE 'Computer Science and Engineering' ORDER BY id LIMIT 1;
  SELECT id INTO v_ece FROM departments WHERE name ILIKE 'Electronics and Communication Engineering' ORDER BY id LIMIT 1;

  IF v_college IS NULL OR v_cse IS NULL OR v_ece IS NULL THEN
    RAISE EXCEPTION 'NIT Warangal / CSE / ECE not found in colleges/departments';
  END IF;

  -- ---------- 1. faculty ----------
  FOR r IN
    SELECT * FROM (VALUES
      ('Dr. K. Ramesh',      'ramesh',  v_cse, 'Professor',           'NITW-F-1021'),
      ('Dr. P. Suresh',      'suresh',  v_cse, 'Associate Professor', 'NITW-F-1044'),
      ('Dr. Lakshmi Prasad', 'lakshmi', v_cse, 'Assistant Professor', 'NITW-F-1102'),
      ('Dr. Arjun Menon',    'arjun',   v_cse, 'Assistant Professor', 'NITW-F-1137'),
      ('Dr. Anitha Rao',     'anitha',  v_ece, 'Professor',           'NITW-F-2010'),
      ('Dr. Vikram Singh',   'vikram',  v_ece, 'Associate Professor', 'NITW-F-2056')
    ) AS t(name, slug, dept, designation, emp)
  LOOP
    INSERT INTO users (name, email, password, role, college_id, department_id, college, department,
                       designation, employee_id, approval_status, face_enrolled,
                       registration_completed_at, email_verified_at, country_code)
    VALUES (r.name, r.slug || '@demo.inclass.app', NO_LOGIN, 'faculty', v_college, r.dept,
            (SELECT name FROM colleges WHERE id = v_college),
            (SELECT name FROM departments WHERE id = r.dept),
            r.designation, r.emp, 'approved', FALSE, NOW(), NOW(), '+91')
    RETURNING id INTO i;
    v_fac := v_fac || i;
  END LOOP;

  -- ---------- 2. courses (semester 5) ----------
  FOR r IN
    SELECT * FROM (VALUES
      (1, 'Database Management Systems', 'CS301', v_cse, 4),
      (1, 'Computer Networks',           'CS302', v_cse, 4),
      (2, 'Operating Systems',           'CS303', v_cse, 4),
      (3, 'Machine Learning',            'CS351', v_cse, 3),
      (4, 'Compiler Design',             'CS304', v_cse, 3),
      (4, 'Software Engineering Lab',    'CS391', v_cse, 2),
      (5, 'Digital Signal Processing',   'EC301', v_ece, 4),
      (6, 'VLSI Design',                 'EC302', v_ece, 3)
    ) AS t(fac_idx, title, code, dept, credits)
  LOOP
    INSERT INTO courses (title, code, description, credits, faculty_id, college_id, department_id,
                         semester, academic_year)
    VALUES (r.title, r.code, 'inclass-demo', r.credits, v_fac[r.fac_idx], v_college, r.dept,
            5, '2026-2027')
    RETURNING id INTO v_course;
    v_courses := v_courses || v_course;
  END LOOP;

  -- ---------- 3. students ----------
  -- 40 CSE (sections A, B) + 8 ECE
  FOR i IN 1..48 LOOP
    INSERT INTO users (name, email, password, role, roll_no, college_id, department_id, college,
                       department, section, semester, college_id_number, approval_status,
                       face_enrolled, registration_completed_at, email_verified_at,
                       mobile_number, country_code)
    VALUES (
      (ARRAY['Aarav','Ananya','Rohan','Sneha','Karthik','Meghana','Rahul','Pooja','Vikas','Divya',
             'Sai','Harika','Nikhil','Keerthi','Varun','Lavanya','Aditya','Shreya','Manoj','Bhavana',
             'Tarun','Nandini','Pranav','Ishita','Abhinav','Sravya','Kiran','Tejaswi','Gautham','Ramya',
             'Akhil','Deepika','Charan','Mounika','Vamsi','Swathi','Yash','Niharika','Sandeep','Anjali',
             'Hemanth','Priyanka','Ravi','Sahithi','Ajay','Kavya','Naveen','Tanvi'])[i]
        || ' ' ||
      (ARRAY['Reddy','Sharma','Rao','Naidu','Kumar','Varma','Iyer','Patel','Goud','Menon'])[1 + (i * 7) % 10],
      'student' || i || '@demo.inclass.app',
      NO_LOGIN, 'student',
      -- 'D' prefix: demo roll numbers never clash with real students
      CASE WHEN i <= 40 THEN 'D23CSB0' || CASE WHEN i <= 20 THEN 'A' ELSE 'B' END || LPAD(((i - 1) % 20 + 1)::TEXT, 2, '0')
           ELSE 'D23ECB0A' || LPAD((i - 40)::TEXT, 2, '0') END,
      v_college,
      CASE WHEN i <= 40 THEN v_cse ELSE v_ece END,
      (SELECT name FROM colleges WHERE id = v_college),
      (SELECT name FROM departments WHERE id = CASE WHEN i <= 40 THEN v_cse ELSE v_ece END),
      CASE WHEN i <= 20 OR i > 40 THEN 'A' ELSE 'B' END,
      5,
      'NITW-2023-' || LPAD((1000 + i)::TEXT, 4, '0'),
      'approved', FALSE, NOW() - INTERVAL '40 days', NOW() - INTERVAL '40 days',
      '98' || LPAD((48000000 + i * 1373)::TEXT, 8, '0'), '+91'
    );
  END LOOP;

  -- ---------- 4. registrations ----------
  -- CSE students: CS301, CS302, CS303 (all), CS351 (section A), CS304 + CS391 (section B)
  INSERT INTO registrations (student_id, course_id, status, registered_at)
  SELECT u.id, c.id, 'approved', NOW() - INTERVAL '35 days'
    FROM users u
    JOIN courses c ON c.description = 'inclass-demo'
   WHERE u.email LIKE 'student%@demo.inclass.app'
     AND (
          (u.department_id = v_cse AND c.code IN ('CS301', 'CS302', 'CS303'))
       OR (u.department_id = v_cse AND u.section = 'A' AND c.code = 'CS351')
       OR (u.department_id = v_cse AND u.section = 'B' AND c.code IN ('CS304', 'CS391'))
       OR (u.department_id = v_ece AND c.code IN ('EC301', 'EC302'))
     );

  -- a few requests still waiting for approval (section B wants Machine Learning)
  INSERT INTO registrations (student_id, course_id, status, registered_at)
  SELECT u.id, c.id, 'pending', NOW() - INTERVAL '1 day'
    FROM users u, courses c
   WHERE u.email IN ('student21@demo.inclass.app', 'student22@demo.inclass.app',
                     'student23@demo.inclass.app')
     AND c.description = 'inclass-demo' AND c.code = 'CS351';

  -- ---------- 5. four weeks of classes ----------
  -- each course: 2 classes a week on fixed weekdays, last 4 weeks, 5-minute windows
  FOR r IN SELECT id, code, faculty_id FROM courses WHERE description = 'inclass-demo' ORDER BY id LOOP
    FOR i IN 0..7 LOOP
      v_day  := (i / 2) * 7 + CASE WHEN i % 2 = 0 THEN 2 ELSE 5 END + (r.id % 2); -- days ago
      v_hour := 9 + (r.id % 6);
      v_start := date_trunc('day', NOW() - make_interval(days => 28 - v_day))
                 + make_interval(hours => v_hour, mins => 5);
      CONTINUE WHEN v_start > NOW() - INTERVAL '1 hour';

      INSERT INTO sessions (course_id, faculty_id, session_code, code_expires_at, duration_seconds,
                            started_at, ended_at, is_active, latitude, longitude, radius_m, created_at)
      VALUES (r.id, r.faculty_id, NULL, v_start + INTERVAL '5 minutes', 300,
              v_start, v_start + INTERVAL '5 minutes', FALSE, NITW_LAT, NITW_LNG, 150, v_start)
      RETURNING id INTO v_session;

      -- every enrolled student gets a row: present (most), absent (some), flagged (few)
      INSERT INTO attendance (session_id, student_id, course_id, status, marked_at, marked_by,
                              face_verified, face_score, latitude, longitude, accuracy_m,
                              distance_m, flagged, flag_reason)
      SELECT v_session, reg.student_id, r.id,
             CASE WHEN p.pick < 82 THEN 'present' ELSE 'absent' END,
             v_start + make_interval(secs => 20 + (p.pick * 2.5)),
             CASE WHEN p.pick < 82 THEN 'student' ELSE 'system' END,
             p.pick < 82,
             CASE WHEN p.pick < 82 THEN 0.55 + (p.pick % 40) / 100.0 END,
             CASE WHEN p.pick < 82 THEN NITW_LAT + ((p.pick % 9) - 4) * 0.00008 END,
             CASE WHEN p.pick < 82 THEN NITW_LNG + ((p.pick % 7) - 3) * 0.00008 END,
             CASE WHEN p.pick < 82 THEN 8 + p.pick % 20 END,
             CASE WHEN p.pick < 82 THEN CASE WHEN p.pick < 3 THEN 260 ELSE 10 + p.pick % 60 END END,
             p.pick < 3 OR p.pick BETWEEN 96 AND 97,
             CASE WHEN p.pick < 3 THEN 'outside_geofence'
                  WHEN p.pick BETWEEN 96 AND 97 THEN 'left_attendance_screen' END
        FROM registrations reg
        CROSS JOIN LATERAL (
          SELECT abs(hashtext(reg.student_id::TEXT || '-' || v_session::TEXT)) % 100 AS pick
        ) p
       WHERE reg.course_id = r.id
         AND reg.status = 'approved'
         AND reg.registered_at <= v_start;
    END LOOP;
  END LOOP;

  -- ---------- 6. your test accounts ----------
  SELECT id INTO v_me_stu FROM users WHERE email = 'siddharthpulugujja@gmail.com' AND role = 'student';
  SELECT id INTO v_me_fac FROM users WHERE email = 'nitwlab@gmail.com' AND role = 'faculty';

  IF v_me_stu IS NOT NULL THEN
    UPDATE users
       SET college_id = v_college, college = (SELECT name FROM colleges WHERE id = v_college),
           department_id = v_cse, department = (SELECT name FROM departments WHERE id = v_cse)
     WHERE id = v_me_stu AND college_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM users x
                        WHERE x.college_id = v_college AND x.roll_no = users.roll_no
                          AND x.id <> users.id);
    UPDATE users SET section = COALESCE(section, 'A'), semester = COALESCE(semester, 5)
     WHERE id = v_me_stu;

    INSERT INTO registrations (student_id, course_id, status, registered_at)
    SELECT v_me_stu, c.id, 'approved', NOW() - INTERVAL '35 days'
      FROM courses c
     WHERE c.description = 'inclass-demo' AND c.code IN ('CS301', 'CS302', 'CS351')
    ON CONFLICT (student_id, course_id) DO NOTHING;

    -- past classes for those courses: 6 of every 7 present
    INSERT INTO attendance (session_id, student_id, course_id, status, marked_at, marked_by,
                            face_verified, face_score, latitude, longitude, accuracy_m, distance_m)
    SELECT s.id, v_me_stu, s.course_id,
           CASE WHEN row_number() OVER (ORDER BY s.started_at) % 7 = 0 THEN 'absent' ELSE 'present' END,
           s.started_at + INTERVAL '40 seconds',
           CASE WHEN row_number() OVER (ORDER BY s.started_at) % 7 = 0 THEN 'system' ELSE 'student' END,
           row_number() OVER (ORDER BY s.started_at) % 7 <> 0,
           0.78, NITW_LAT, NITW_LNG, 12, 18
      FROM sessions s
      JOIN courses c ON c.id = s.course_id
     WHERE c.description = 'inclass-demo' AND c.code IN ('CS301', 'CS302', 'CS351')
    ON CONFLICT (session_id, student_id) DO NOTHING;
  END IF;

  IF v_me_fac IS NOT NULL THEN
    UPDATE users
       SET college_id = v_college, college = (SELECT name FROM colleges WHERE id = v_college),
           department_id = v_cse, department = (SELECT name FROM departments WHERE id = v_cse)
     WHERE id = v_me_fac AND college_id IS NULL;

    -- 2 courses taught by your faculty account, with section A students
    FOR r IN
      SELECT * FROM (VALUES ('Artificial Intelligence', 'CS352'), ('Cloud Computing', 'CS353')) AS t(title, code)
    LOOP
      INSERT INTO courses (title, code, description, credits, faculty_id, college_id, department_id,
                           semester, academic_year)
      VALUES (r.title, r.code, 'inclass-demo', 3, v_me_fac, v_college, v_cse, 5, '2026-2027')
      RETURNING id INTO v_course;

      INSERT INTO registrations (student_id, course_id, status, registered_at)
      SELECT u.id, v_course, 'approved', NOW() - INTERVAL '30 days'
        FROM users u
       WHERE u.email LIKE 'student%@demo.inclass.app' AND u.department_id = v_cse
         AND u.section = 'A';

      -- 6 past classes
      FOR i IN 1..6 LOOP
        v_start := date_trunc('day', NOW() - make_interval(days => i * 4)) + INTERVAL '14 hours 5 minutes';
        INSERT INTO sessions (course_id, faculty_id, code_expires_at, duration_seconds, started_at,
                              ended_at, is_active, latitude, longitude, radius_m, created_at)
        VALUES (v_course, v_me_fac, v_start + INTERVAL '3 minutes', 180, v_start,
                v_start + INTERVAL '3 minutes', FALSE, NITW_LAT, NITW_LNG, 150, v_start)
        RETURNING id INTO v_session;

        INSERT INTO attendance (session_id, student_id, course_id, status, marked_at, marked_by,
                                face_verified, face_score, latitude, longitude, accuracy_m,
                                distance_m, flagged, flag_reason)
        SELECT v_session, reg.student_id, v_course,
               CASE WHEN p.pick < 85 THEN 'present' ELSE 'absent' END,
               v_start + make_interval(secs => 15 + p.pick),
               CASE WHEN p.pick < 85 THEN 'student' ELSE 'system' END,
               p.pick < 85,
               CASE WHEN p.pick < 85 THEN 0.6 + (p.pick % 30) / 100.0 END,
               CASE WHEN p.pick < 85 THEN NITW_LAT END,
               CASE WHEN p.pick < 85 THEN NITW_LNG END,
               CASE WHEN p.pick < 85 THEN 10 END,
               CASE WHEN p.pick < 85 THEN CASE WHEN p.pick < 4 THEN 240 ELSE 20 END END,
               p.pick < 4,
               CASE WHEN p.pick < 4 THEN 'outside_geofence' END
          FROM registrations reg
          CROSS JOIN LATERAL (
            SELECT abs(hashtext(reg.student_id::TEXT || '-' || v_session::TEXT)) % 100 AS pick
          ) p
         WHERE reg.course_id = v_course AND reg.status = 'approved';
      END LOOP;
    END LOOP;

    -- 3 section-B students asking to join Artificial Intelligence
    INSERT INTO registrations (student_id, course_id, status, registered_at)
    SELECT u.id, c.id, 'pending', NOW() - INTERVAL '3 hours'
      FROM users u, courses c
     WHERE u.email IN ('student24@demo.inclass.app', 'student25@demo.inclass.app',
                       'student26@demo.inclass.app')
       AND c.description = 'inclass-demo' AND c.code = 'CS352' AND c.faculty_id = v_me_fac;
  END IF;
END $$;

COMMIT;

-- ---------- summary ----------
SELECT 'faculty'       AS what, COUNT(*) FROM users WHERE email LIKE '%@demo.inclass.app' AND role = 'faculty'
UNION ALL SELECT 'students',    COUNT(*) FROM users WHERE email LIKE '%@demo.inclass.app' AND role = 'student'
UNION ALL SELECT 'courses',     COUNT(*) FROM courses WHERE description = 'inclass-demo'
UNION ALL SELECT 'registrations', COUNT(*) FROM registrations r JOIN courses c ON c.id = r.course_id WHERE c.description = 'inclass-demo'
UNION ALL SELECT 'classes held', COUNT(*) FROM sessions s JOIN courses c ON c.id = s.course_id WHERE c.description = 'inclass-demo'
UNION ALL SELECT 'attendance rows', COUNT(*) FROM attendance a JOIN courses c ON c.id = a.course_id WHERE c.description = 'inclass-demo';

SELECT id, email, role, college, department
  FROM users
 WHERE email IN ('siddharthpulugujja@gmail.com', 'nitwlab@gmail.com');