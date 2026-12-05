import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import FacultyShell from "../../components/faculty/FacultyShell";
import { StudentToasts as Toasts } from "../../components/student/StudentShell";
import { ClassProgress, CourseFormModal, LOW_ATTENDANCE, apiMessage, useToasts } from "./facultyKit";

import dash from "./InClassFaculty.module.css";
import ui from "./FacultyPages.module.css";

// All of a faculty member's courses: progress, turnout, requests, and a
// one-tap "Take attendance".
const FacultyCourses = () => {
  const navigate = useNavigate();
  const { toasts, showToast, removeToast } = useToasts();

  const [profile, setProfile] = useState(null);
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const [coursesRes, profileRes] = await Promise.all([
        apiClient.get("/faculty/my-courses"),
        apiClient.get("/auth/profile").catch(() => ({ data: null })),
      ]);
      setCourses(Array.isArray(coursesRes.data) ? coursesRes.data : []);
      if (profileRes.data) setProfile(profileRes.data);
    } catch (error) {
      setLoadError(apiMessage(error, "We couldn't load your courses."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const liveCourse = courses.find((c) => c.live_session_id);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter((c) =>
      [c.course_code, c.title, c.section && `section ${c.section}`]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [courses, query]);

  const totals = useMemo(
    () => ({
      students: courses.reduce((n, c) => n + (c.student_count || 0), 0),
      pending: courses.reduce((n, c) => n + (c.pending_count || 0), 0),
    }),
    [courses],
  );

  const onCreated = (course) => {
    setCreating(false);
    if (course) {
      setCourses((prev) => [...prev, course].sort((a, b) => a.course_code.localeCompare(b.course_code)));
      showToast(`${course.course_code} created.`, "success");
    } else {
      void load();
    }
  };

  return (
    <FacultyShell active="courses" userName={profile?.name}>
      <header className={ui.pageHead}>
        <div>
          <p className={ui.eyebrow}>Teaching</p>
          <h1 className={ui.title}>Courses</h1>
          {!loading && courses.length > 0 && (
            <p className={ui.subtitle}>
              {courses.length} course{courses.length === 1 ? "" : "s"} · {totals.students} student
              {totals.students === 1 ? "" : "s"}
              {totals.pending > 0 && ` · ${totals.pending} waiting to join`}
            </p>
          )}
        </div>
        <div className={ui.headActions}>
          <button type="button" className={dash.primaryBtn} onClick={() => setCreating(true)}>
            <i className="bx bx-plus" aria-hidden="true" />
            New course
          </button>
        </div>
      </header>

      {loading ? (
        <div className={dash.courseGrid}>
          {[0, 1, 2].map((i) => (
            <div key={i} className={ui.skeleton} style={{ height: 210 }} />
          ))}
        </div>
      ) : loadError ? (
        <div className={dash.errorCard} role="alert">
          <i className="bx bx-wifi-off" aria-hidden="true" />
          <h2>Courses unavailable</h2>
          <p>{loadError}</p>
          <button type="button" className={dash.primaryBtn} onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : courses.length === 0 ? (
        <div className={dash.empty}>
          <i className="bx bx-book-open" aria-hidden="true" />
          <strong>No courses yet</strong>
          <p>Create a course, then students can find it and ask to join.</p>
          <button
            type="button"
            className={dash.primaryBtn}
            style={{ marginTop: 14 }}
            onClick={() => setCreating(true)}
          >
            Create your first course
          </button>
        </div>
      ) : (
        <>
          {courses.length > 4 && (
            <div className={ui.toolbar}>
              <label className={ui.search}>
                <i className="bx bx-search" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by code or title"
                  aria-label="Search courses"
                />
              </label>
            </div>
          )}

          {visible.length === 0 ? (
            <div className={dash.empty}>
              <i className="bx bx-search-alt" aria-hidden="true" />
              <strong>No courses match “{query}”</strong>
            </div>
          ) : (
            <ul className={dash.courseGrid}>
              {visible.map((course) => {
                const isLive = Boolean(course.live_session_id);
                const low = course.avg_attendance !== null && course.avg_attendance < LOW_ATTENDANCE;
                return (
                  <li key={course.id} className={dash.courseCard}>
                    <Link to={`/faculty/courses/${course.id}`} className={dash.courseLink}>
                      <span className={ui.cardChips}>
                        <span className={dash.courseCode}>{course.course_code}</span>
                        {course.section && <span className={ui.chip}>Sec {course.section}</span>}
                        {course.semester && <span className={ui.chip}>Sem {course.semester}</span>}
                      </span>
                      {isLive && (
                        <span className={dash.liveTag}>
                          <span className={dash.liveDot} /> Live
                        </span>
                      )}
                      <strong className={dash.courseTitle}>{course.title}</strong>
                      <span className={dash.courseMeta}>
                        <span>
                          <i className="bx bx-group" aria-hidden="true" />
                          {course.student_count} student{course.student_count === 1 ? "" : "s"}
                        </span>
                        {course.avg_attendance !== null && (
                          <span className={`${ui.attendanceBadge} ${low ? ui.attendanceLow : ""}`}>
                            <i className="bx bx-line-chart" aria-hidden="true" />
                            {course.avg_attendance}% attendance
                          </span>
                        )}
                        {course.pending_count > 0 && (
                          <span className={dash.flag}>
                            <i className="bx bx-user-plus" aria-hidden="true" />
                            {course.pending_count} to approve
                          </span>
                        )}
                      </span>
                      <ClassProgress held={course.sessions_held} planned={course.planned_classes} />
                    </Link>
                    <button
                      type="button"
                      className={dash.courseAction}
                      onClick={() =>
                        isLive
                          ? navigate(`/faculty/sessions/${course.live_session_id}`)
                          : navigate(`/faculty/attendance/new?course=${course.id}`)
                      }
                      disabled={!isLive && Boolean(liveCourse)}
                      title={!isLive && liveCourse ? `Finish the running ${liveCourse.course_code} session first` : undefined}
                    >
                      <i className={`bx ${isLive ? "bx-fullscreen" : "bx-scan"}`} aria-hidden="true" />
                      {isLive ? "Open live screen" : "Take attendance"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {creating && <CourseFormModal onSaved={onCreated} onClose={() => setCreating(false)} />}
      <Toasts toasts={toasts} onRemove={removeToast} />
    </FacultyShell>
  );
};

export default FacultyCourses;