import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import FacultyShell, { clearFacultySession, refreshFacultyInbox } from "../../components/faculty/FacultyShell";
import { StudentToasts as Toasts } from "../../components/student/StudentShell";
import useFacultySocket from "../../hooks/useFacultySocket";

import styles from "./InClassFaculty.module.css";
import ui from "./FacultyPages.module.css";

const MOCK_PROFILE = {
  userId: 0,
  id: 0,
  name: "Preview Faculty",
  role: "faculty",
  department: "Computer Science",
  college: "Preview College",
};

const DAY_MS = 24 * 60 * 60 * 1000;

const greeting = () => {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return "Good morning";
  if (h >= 12 && h < 17) return "Good afternoon";
  if (h >= 17 && h < 21) return "Good evening";
  return "Good night"; // same wording as the student home
};

const formatClock = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const formatWhen = (value) => {
  if (!value) return "";
  const d = new Date(value);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const yesterday = new Date(today.getTime() - DAY_MS).toDateString() === d.toDateString();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (sameDay) return `Today, ${time}`;
  if (yesterday) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { day: "numeric", month: "short" })}, ${time}`;
};

const InClassFaculty = ({ previewMode = false }) => {
  const navigate = useNavigate();

  const [profile, setProfile] = useState(previewMode ? MOCK_PROFILE : null);
  const [courses, setCourses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [pendingStudents, setPendingStudents] = useState([]);
  const [attendanceRequests, setAttendanceRequests] = useState([]);
  const [loading, setLoading] = useState(!previewMode);
  const [loadError, setLoadError] = useState("");
  const [now, setNow] = useState(Date.now());

  const [showAddCourse, setShowAddCourse] = useState(false);
  const [courseForm, setCourseForm] = useState({ code: "", title: "", classes: "" });
  const [courseError, setCourseError] = useState("");
  const [savingCourse, setSavingCourse] = useState(false);

  const [toasts, setToasts] = useState([]);
  const showToast = useCallback((message, type = "info") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  }, []);
  const removeToast = useCallback(
    (id) => setToasts((prev) => prev.filter((t) => t.id !== id)),
    [],
  );

  const signOut = useCallback(() => {
    clearFacultySession();
    navigate("/login");
  }, [navigate]);

  // ---------- data ----------
  const loadSessions = useCallback(async () => {
    if (previewMode) return;
    try {
      const { data } = await apiClient.get("/faculty/sessions");
      setSessions(Array.isArray(data) ? data : []);
    } catch {
      /* the dashboard still works without the session list */
    }
  }, [previewMode]);

  const loadPendingStudents = useCallback(async () => {
    if (previewMode) return;
    const [joins, requests] = await Promise.allSettled([
      apiClient.get("/faculty/pending-students"),
      apiClient.get("/reports/expired-codes", { params: { status: "pending" } }),
    ]);
    if (joins.status === "fulfilled") setPendingStudents(joins.value.data?.pendingStudents || []);
    if (requests.status === "fulfilled") setAttendanceRequests(requests.value.data?.reports || []);
  }, [previewMode]);

  useEffect(() => {
    if (previewMode) return undefined;
    let cancelled = false;

    (async () => {
      try {
        const [profileRes, coursesRes] = await Promise.all([
          apiClient.get("/auth/profile"),
          apiClient.get("/faculty/my-courses"),
        ]);
        if (cancelled) return;
        setProfile(profileRes.data);
        setCourses(Array.isArray(coursesRes.data) ? coursesRes.data : []);
      } catch (error) {
        if (cancelled) return;
        const status = error.response?.status;
        if (status === 401 || status === 403) {
          signOut();
          return;
        }
        setLoadError("We couldn't load your dashboard. Check your connection and try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    loadSessions();
    loadPendingStudents();
    const pendingTimer = setInterval(loadPendingStudents, 30000);

    return () => {
      cancelled = true;
      clearInterval(pendingTimer);
    };
  }, [previewMode, signOut, loadSessions, loadPendingStudents]);

  // ---------- live session ----------
  const liveSession = useMemo(
    () =>
      sessions.find(
        (s) => s.is_active && (!s.expires_at || new Date(s.expires_at).getTime() > now),
      ) || null,
    [sessions, now],
  );

  // tick the countdown; refresh the live count while a session is open
  useEffect(() => {
    if (!liveSession) return undefined;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const refresh = setInterval(loadSessions, 10000);
    return () => {
      clearInterval(tick);
      clearInterval(refresh);
    };
  }, [liveSession, loadSessions]);

  // ---------- derived numbers ----------
  const courseById = useMemo(() => {
    const map = new Map();
    courses.forEach((c) => map.set(String(c.id), c));
    return map;
  }, [courses]);

  const stats = useMemo(() => {
    const totalStudents = courses.reduce((sum, c) => sum + (Number(c.student_count) || 0), 0);
    const weekAgo = Date.now() - 7 * DAY_MS;
    const thisWeek = sessions.filter(
      (s) => new Date(s.created_at || s.started_at).getTime() >= weekAgo,
    ).length;

    // average turnout over the last 10 finished sessions
    const finished = sessions.filter((s) => !s.is_active).slice(0, 10);
    let present = 0;
    let possible = 0;
    finished.forEach((s) => {
      const size = Number(courseById.get(String(s.course_id))?.student_count) || 0;
      if (size > 0) {
        present += Math.min(size, Number(s.present_count) || 0);
        possible += size;
      }
    });
    const avg = possible > 0 ? Math.round((present / possible) * 100) : null;

    return { totalStudents, thisWeek, avg };
  }, [courses, sessions, courseById]);

  // Today's classes when there are any, otherwise the latest few
  const todaySessions = useMemo(() => {
    const today = new Date().toDateString();
    return sessions.filter((s) => new Date(s.started_at || s.created_at).toDateString() === today);
  }, [sessions]);
  const showingToday = todaySessions.length > 0;
  const recentSessions = useMemo(
    () => (showingToday ? todaySessions : sessions.slice(0, 6)),
    [showingToday, todaySessions, sessions],
  );

  // ---------- realtime ----------
  const handleRegistrationCreated = useCallback(
    (data) => {
      showToast(
        `New course request from ${data?.studentName || data?.student_name || "a student"}`,
        "info",
      );
      loadPendingStudents();
      refreshFacultyInbox();
    },
    [showToast, loadPendingStudents],
  );

  useFacultySocket({
    facultyId: profile?.userId || profile?.id,
    collegeId: profile?.college_id,
    departmentId: profile?.department_id,
    onRegistrationCreated: handleRegistrationCreated,
    enabled: !previewMode && !!(profile?.userId || profile?.id),
  });

  // ---------- actions ----------
  const startAttendance = (courseId) =>
    navigate(courseId ? `/faculty/attendance/new?course=${courseId}` : "/faculty/attendance/new");

  const handleAddCourse = async (event) => {
    event.preventDefault();
    setCourseError("");

    const code = courseForm.code.trim().toUpperCase();
    const title = courseForm.title.trim();
    const classes = parseInt(courseForm.classes, 10);

    if (!code || !title || !(classes >= 1)) {
      setCourseError("Fill in the course code, title and number of classes.");
      return;
    }

    setSavingCourse(true);
    try {
      const { data } = await apiClient.post("/faculty/register-course", {
        course_code: code,
        title,
        total_classes: classes,
      });
      const created = data?.course;
      if (created) {
        setCourses((prev) => [
          ...prev,
          { student_count: 0, total_classes: 0, course_code: code, ...created },
        ]);
      }
      setCourseForm({ code: "", title: "", classes: "" });
      setShowAddCourse(false);
      showToast(`${title} added.`, "success");
    } catch (error) {
      setCourseError(
        error.response?.data?.error?.message ||
        error.response?.data?.message ||
        error.response?.data?.error ||
        "Couldn't add the course. Check that the code isn't already used.",
      );
    } finally {
      setSavingCourse(false);
    }
  };

  // ---------- render ----------
  // "Dr. Meera Krishnan" -> "Dr. Meera", "Meera Krishnan" -> "Meera"
  const nameParts = (profile?.name || "").trim().split(/\s+/).filter(Boolean);
  const firstName =
    nameParts.length > 1 && /^(dr|prof|mr|mrs|ms)\.?$/i.test(nameParts[0])
      ? `${nameParts[0]} ${nameParts[1]}`
      : nameParts[0] || "Professor";
  const todayLabel = new Date().toLocaleDateString([], {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  if (loading) {
    return (
      <FacultyShell active="dashboard" userName="">
        <div className={styles.skeletonHero} aria-busy="true" aria-label="Loading dashboard" />
        <div className={styles.skeletonRow}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={styles.skeletonTile} />
          ))}
        </div>
      </FacultyShell>
    );
  }

  if (loadError && !profile) {
    return (
      <FacultyShell active="dashboard">
        <div className={styles.errorCard} role="alert">
          <i className="bx bx-wifi-off" aria-hidden="true" />
          <h2>Dashboard unavailable</h2>
          <p>{loadError}</p>
          <button type="button" className={styles.primaryBtn} onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      </FacultyShell>
    );
  }

  const liveCourse = liveSession ? courseById.get(String(liveSession.course_id)) : null;
  const liveTotal = Number(liveCourse?.student_count) || 0;
  const livePresent = Number(liveSession?.present_count) || 0;
  const liveLeft = liveSession?.expires_at
    ? (new Date(liveSession.expires_at).getTime() - now) / 1000
    : 0;

  return (
    <FacultyShell active="dashboard" userName={profile?.name}>
      {previewMode && <div className={styles.previewBanner}>Preview mode: sample data, nothing is saved</div>}

      {/* ===== Hero ===== */}
      <section className={styles.hero} aria-labelledby="fac-hello">
        <div className={styles.heroTop}>
          <div>
            <p className={styles.heroDate}>{todayLabel}</p>
            <h1 id="fac-hello" className={styles.heroTitle}>
              {greeting()}, <span>{firstName}</span>
            </h1>
            <p className={styles.heroMeta}>
              {[profile?.department, profile?.college].filter(Boolean).join(" · ") || "Faculty"}
            </p>
          </div>
        </div>

        {liveSession ? (
          <div className={styles.liveCard}>
            <div className={styles.liveHead}>
              <span className={styles.livePill}>
                <span className={styles.liveDot} /> Live now
              </span>
              <span className={styles.liveTimer}>
                <i className="bx bx-time-five" aria-hidden="true" />
                {formatClock(liveLeft)} left
              </span>
            </div>
            <h2 className={styles.liveCourse}>
              {liveSession.course_title || liveCourse?.title || "Attendance session"}
            </h2>
            <div className={styles.liveCount}>
              <strong>{livePresent}</strong>
              <span>{liveTotal ? `of ${liveTotal} marked present` : "marked present"}</span>
            </div>
            {liveTotal > 0 && (
              <div className={styles.liveBar} aria-hidden="true">
                <span style={{ width: `${Math.min(100, (livePresent / liveTotal) * 100)}%` }} />
              </div>
            )}
            <button
              type="button"
              className={styles.heroCta}
              onClick={() => navigate(`/faculty/sessions/${liveSession.id}`)}
            >
              <i className="bx bx-fullscreen" aria-hidden="true" />
              Open live screen
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={styles.heroCta}
            onClick={() => startAttendance()}
            disabled={courses.length === 0}
          >
            <i className="bx bx-scan" aria-hidden="true" />
            Take attendance
          </button>
        )}
        {!liveSession && courses.length === 0 && (
          <p className={styles.heroHint}>Add your first course below to start taking attendance.</p>
        )}

        <div className={styles.statRow}>
          <div className={styles.stat}>
            <strong>{courses.length}</strong>
            <span>Courses</span>
          </div>
          <div className={styles.stat}>
            <strong>{stats.totalStudents}</strong>
            <span>Students</span>
          </div>
          <div className={styles.stat}>
            <strong>{stats.thisWeek}</strong>
            <span>This week</span>
          </div>
          <div className={styles.stat}>
            <strong>{stats.avg === null ? "–" : `${stats.avg}%`}</strong>
            <span>Avg. turnout</span>
          </div>
        </div>
      </section>

      {/* ===== Needs you: short summary, the work happens in Requests ===== */}
      {(attendanceRequests.length > 0 || pendingStudents.length > 0) && (
        <section className={styles.section} aria-labelledby="fac-needs">
          <div className={styles.sectionHead}>
            <div>
              <p className={styles.kicker}>Needs you</p>
              <h2 id="fac-needs" className={styles.sectionTitle}>Waiting for you</h2>
            </div>
            <Link to="/faculty/requests" className={styles.textLink}>
              Open requests
            </Link>
          </div>
          <ul className={styles.list}>
            {attendanceRequests.length > 0 && (
              <li>
                <Link to="/faculty/requests?tab=attendance" className={ui.inboxRow}>
                  <span className={ui.inboxIcon}>
                    <i className="bx bx-message-square-dots" aria-hidden="true" />
                  </span>
                  <span className={styles.rowText}>
                    <strong>
                      {attendanceRequests.length} attendance request{attendanceRequests.length === 1 ? "" : "s"}
                    </strong>
                    <small>
                      Students who say they were in class:{" "}
                      {[...new Set(attendanceRequests.map((r) => r.student_name))].slice(0, 3).join(", ")}
                      {attendanceRequests.length > 3 ? "…" : ""}
                    </small>
                  </span>
                  <i className={`bx bx-chevron-right ${styles.chevron}`} aria-hidden="true" />
                </Link>
              </li>
            )}
            {pendingStudents.length > 0 && (
              <li>
                <Link to="/faculty/requests?tab=joins" className={ui.inboxRow}>
                  <span className={ui.inboxIcon}>
                    <i className="bx bx-user-plus" aria-hidden="true" />
                  </span>
                  <span className={styles.rowText}>
                    <strong>
                      {pendingStudents.length} student{pendingStudents.length === 1 ? "" : "s"} waiting to join
                    </strong>
                    <small>
                      {[...new Set(pendingStudents.map((p) => p.course?.courseCode))].filter(Boolean).join(", ")}
                    </small>
                  </span>
                  <i className={`bx bx-chevron-right ${styles.chevron}`} aria-hidden="true" />
                </Link>
              </li>
            )}
          </ul>
        </section>
      )}

      <div className={styles.columns}>
        {/* ===== Courses ===== */}
        <section className={styles.section} aria-labelledby="fac-courses">
          <div className={styles.sectionHead}>
            <div>
              <p className={styles.kicker}>Teaching</p>
              <h2 id="fac-courses" className={styles.sectionTitle}>Your courses</h2>
            </div>
            <button
              type="button"
              className={styles.ghostBtn}
              onClick={() => {
                setShowAddCourse((v) => !v);
                setCourseError("");
              }}
              aria-expanded={showAddCourse}
            >
              <i className={`bx ${showAddCourse ? "bx-x" : "bx-plus"}`} aria-hidden="true" />
              {showAddCourse ? "Cancel" : "Add course"}
            </button>
          </div>

          {showAddCourse && (
            <form className={styles.addCourse} onSubmit={handleAddCourse} noValidate>
              {courseError && (
                <p className={styles.formError} role="alert">
                  {courseError}
                </p>
              )}
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  <span>Course code</span>
                  <input
                    value={courseForm.code}
                    onChange={(e) => setCourseForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                    placeholder="CS401"
                    autoComplete="off"
                    maxLength={20}
                  />
                </label>
                <label className={`${styles.field} ${styles.fieldWide}`}>
                  <span>Course title</span>
                  <input
                    value={courseForm.title}
                    onChange={(e) => setCourseForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="Database Systems"
                    autoComplete="off"
                    maxLength={120}
                  />
                </label>
                <label className={styles.field}>
                  <span>Planned classes</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={courseForm.classes}
                    onChange={(e) => setCourseForm((f) => ({ ...f, classes: e.target.value }))}
                    placeholder="40"
                  />
                </label>
              </div>
              <button type="submit" className={styles.primaryBtn} disabled={savingCourse}>
                {savingCourse ? "Adding…" : "Add course"}
              </button>
            </form>
          )}

          {courses.length === 0 ? (
            <div className={styles.empty}>
              <i className="bx bx-book-open" aria-hidden="true" />
              <strong>No courses yet</strong>
              <p>Add a course, then students can request to join it.</p>
            </div>
          ) : (
            <ul className={styles.courseGrid}>
              {courses.map((course) => {
                const isLive = liveSession && String(liveSession.course_id) === String(course.id);
                return (
                  <li key={course.id} className={styles.courseCard}>
                    <Link to={`/faculty/courses/${course.id}`} className={styles.courseLink}>
                      <span className={styles.courseCode}>{course.course_code}</span>
                      {isLive && (
                        <span className={styles.liveTag}>
                          <span className={styles.liveDot} /> Live
                        </span>
                      )}
                      <strong className={styles.courseTitle}>{course.title}</strong>
                      <span className={styles.courseMeta}>
                        <span>
                          <i className="bx bx-group" aria-hidden="true" />
                          {course.student_count || 0} students
                        </span>
                        <span>
                          <i className="bx bx-calendar" aria-hidden="true" />
                          {course.sessions_held ?? course.total_classes ?? 0}
                          {course.planned_classes ? ` of ${course.planned_classes}` : ""} classes held
                        </span>
                      </span>
                    </Link>
                    <button
                      type="button"
                      className={styles.courseAction}
                      onClick={() =>
                        isLive
                          ? navigate(`/faculty/sessions/${liveSession.id}`)
                          : startAttendance(course.id)
                      }
                      disabled={!isLive && Boolean(liveSession)}
                      title={
                        !isLive && liveSession
                          ? "Finish the running session first"
                          : undefined
                      }
                    >
                      <i className={`bx ${isLive ? "bx-fullscreen" : "bx-scan"}`} aria-hidden="true" />
                      {isLive ? "Open live screen" : "Take attendance"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* ===== Recent sessions ===== */}
        <section className={styles.section} aria-labelledby="fac-recent">
          <div className={styles.sectionHead}>
            <div>
              <p className={styles.kicker}>{showingToday ? "Today" : "History"}</p>
              <h2 id="fac-recent" className={styles.sectionTitle}>
                {showingToday ? "Today's classes" : "Recent sessions"}
              </h2>
            </div>
            {sessions.length > 0 && (
              <Link to="/faculty/sessions" className={styles.textLink}>
                See all
              </Link>
            )}
          </div>

          {recentSessions.length === 0 ? (
            <div className={styles.empty}>
              <i className="bx bx-calendar-x" aria-hidden="true" />
              <strong>No sessions yet</strong>
              <p>Sessions you run will show up here with their turnout.</p>
            </div>
          ) : (
            <ul className={styles.list}>
              {recentSessions.map((s) => {
                const size = Number(courseById.get(String(s.course_id))?.student_count) || 0;
                const present = Number(s.present_count) || 0;
                const pct = size ? Math.round((Math.min(present, size) / size) * 100) : null;
                const open = s.is_active && (!s.expires_at || new Date(s.expires_at).getTime() > now);
                return (
                  <li key={s.id}>
                    <Link to={`/faculty/sessions/${s.id}`} className={styles.sessionRow}>
                      <div className={styles.rowText}>
                        <strong>{s.course_title || "Session"}</strong>
                        <span>
                          {formatWhen(s.started_at || s.created_at)}
                          {s.flagged_count > 0 && (
                            <em className={styles.flag}> · {s.flagged_count} flagged</em>
                          )}
                        </span>
                      </div>
                      <div className={styles.turnout}>
                        {open ? (
                          <span className={styles.liveTag}>
                            <span className={styles.liveDot} /> Live
                          </span>
                        ) : (
                          <>
                            <strong>{size ? `${present}/${size}` : present}</strong>
                            {pct !== null && (
                              <span
                                className={`${styles.meter} ${pct < 60 ? styles.meterLow : ""}`}
                                aria-label={`${pct}% present`}
                              >
                                <span style={{ width: `${pct}%` }} />
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      <i className={`bx bx-chevron-right ${styles.chevron}`} aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <Toasts toasts={toasts} onRemove={removeToast} />
    </FacultyShell>
  );
};

export default InClassFaculty;