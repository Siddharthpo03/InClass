import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import FacultyShell from "../../components/faculty/FacultyShell";
import { LOW_ATTENDANCE, apiMessage, dayLabel, downloadCsv, timeLabel } from "./facultyKit";

import dash from "./InClassFaculty.module.css";
import ui from "./FacultyPages.module.css";

const PAGE = 40;

// Every attendance session, newest first, grouped by day. Filters for
// "needs review" (flagged check-ins) and student attendance requests.
const SessionsList = () => {
  const [params, setParams] = useSearchParams();
  const courseFilter = params.get("course") || "all";
  const filter = params.get("show") || "all";

  const [profile, setProfile] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [limit, setLimit] = useState(PAGE);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const [sessionsRes, coursesRes, profileRes] = await Promise.all([
        apiClient.get("/faculty/sessions"),
        apiClient.get("/faculty/my-courses").catch(() => ({ data: [] })),
        apiClient.get("/auth/profile").catch(() => ({ data: null })),
      ]);
      setSessions(Array.isArray(sessionsRes.data) ? sessionsRes.data : []);
      setCourses(Array.isArray(coursesRes.data) ? coursesRes.data : []);
      if (profileRes.data) setProfile(profileRes.data);
    } catch (error) {
      setLoadError(apiMessage(error, "We couldn't load your sessions."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Refresh while something is live so the count keeps moving
  const anyLive = sessions.some((s) => s.is_active);
  useEffect(() => {
    if (!anyLive) return undefined;
    const id = setInterval(load, 10000);
    return () => clearInterval(id);
  }, [anyLive, load]);

  const setParam = (key, value, fallback) => {
    const next = new URLSearchParams(params);
    if (value === fallback) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
    setLimit(PAGE);
  };

  const sizeOf = useMemo(() => {
    const map = new Map(courses.map((c) => [String(c.id), c.student_count || 0]));
    return (s) => (s.is_active ? map.get(String(s.course_id)) || 0 : s.marked_count || map.get(String(s.course_id)) || 0);
  }, [courses]);

  const inCourse = useMemo(
    () => (courseFilter === "all" ? sessions : sessions.filter((s) => String(s.course_id) === courseFilter)),
    [sessions, courseFilter],
  );

  const counts = useMemo(
    () => ({
      all: inCourse.length,
      review: inCourse.filter((s) => s.flagged_count > 0).length,
      requests: inCourse.filter((s) => s.request_count > 0).length,
    }),
    [inCourse],
  );

  const filtered = useMemo(() => {
    if (filter === "review") return inCourse.filter((s) => s.flagged_count > 0);
    if (filter === "requests") return inCourse.filter((s) => s.request_count > 0);
    return inCourse;
  }, [inCourse, filter]);

  const groups = useMemo(() => {
    const out = [];
    filtered.slice(0, limit).forEach((s) => {
      const label = dayLabel(s.started_at || s.created_at);
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(s);
      else out.push({ label, items: [s] });
    });
    return out;
  }, [filtered, limit]);

  const exportList = () => {
    downloadCsv(`sessions-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Date", "Time", "Course code", "Course", "Present", "Students", "Attendance %", "To review"],
      ...filtered
        .filter((s) => !s.is_active)
        .map((s) => {
          const size = sizeOf(s);
          return [
            new Date(s.started_at).toLocaleDateString("en-IN"),
            timeLabel(s.started_at),
            s.course_code,
            s.course_title,
            s.present_count,
            size,
            size ? Math.round((s.present_count / size) * 100) : "",
            s.flagged_count,
          ];
        }),
    ]);
  };

  const FILTERS = [
    { key: "all", label: "All", n: counts.all },
    { key: "review", label: "To review", n: counts.review, warn: true },
    { key: "requests", label: "Requests", n: counts.requests, warn: true },
  ];

  return (
    <FacultyShell active="sessions" userName={profile?.name}>
      <header className={ui.pageHead}>
        <div>
          <p className={ui.eyebrow}>History</p>
          <h1 className={ui.title}>Sessions</h1>
          {!loading && sessions.length > 0 && (
            <p className={ui.subtitle}>
              {sessions.length} session{sessions.length === 1 ? "" : "s"} across {courses.length} course
              {courses.length === 1 ? "" : "s"}
            </p>
          )}
        </div>
        <div className={ui.headActions}>
          <Link to="/faculty/attendance/new" className={dash.primaryBtn} style={{ textDecoration: "none" }}>
            <i className="bx bx-scan" aria-hidden="true" />
            Take attendance
          </Link>
        </div>
      </header>

      {loading ? (
        <div className={ui.skeletonStack} aria-busy="true" aria-label="Loading sessions">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={ui.skeleton} style={{ height: 70 }} />
          ))}
        </div>
      ) : loadError ? (
        <div className={dash.errorCard} role="alert">
          <i className="bx bx-wifi-off" aria-hidden="true" />
          <h2>Sessions unavailable</h2>
          <p>{loadError}</p>
          <button type="button" className={dash.primaryBtn} onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : sessions.length === 0 ? (
        <div className={dash.empty}>
          <i className="bx bx-calendar-x" aria-hidden="true" />
          <strong>No sessions yet</strong>
          <p>Every time you take attendance, the class shows up here with its turnout.</p>
        </div>
      ) : (
        <>
          <div className={ui.toolbar}>
            {courses.length > 1 && (
              <select
                className={ui.select}
                value={courseFilter}
                onChange={(e) => setParam("course", e.target.value, "all")}
                aria-label="Course"
              >
                <option value="all">All courses</option>
                {courses.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.course_code} · {c.title}
                  </option>
                ))}
              </select>
            )}
            <div className={ui.segments} role="tablist" aria-label="Filter sessions">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.key}
                  className={`${ui.segment} ${f.warn && f.n ? ui.segmentWarn : ""} ${filter === f.key ? ui.segmentOn : ""}`}
                  onClick={() => setParam("show", f.key, "all")}
                >
                  {f.label}
                  <span className={ui.segmentCount}>{f.n}</span>
                </button>
              ))}
            </div>
            <button type="button" className={dash.ghostBtn} onClick={exportList} disabled={!filtered.length}>
              <i className="bx bx-download" aria-hidden="true" />
              CSV
            </button>
          </div>

          {filtered.length === 0 ? (
            <div className={dash.empty}>
              <i className="bx bx-check-circle" aria-hidden="true" />
              <strong>
                {filter === "review"
                  ? "Nothing to review"
                  : filter === "requests"
                    ? "No open attendance requests"
                    : "No sessions for this course yet"}
              </strong>
            </div>
          ) : (
            <>
              {groups.map((group) => (
                <section key={group.label} aria-label={group.label}>
                  <h2 className={ui.dayLabel}>{group.label}</h2>
                  <ul className={dash.list}>
                    {group.items.map((s) => {
                      const size = sizeOf(s);
                      const present = Number(s.present_count) || 0;
                      const pct = size ? Math.round((Math.min(present, size) / size) * 100) : null;
                      return (
                        <li key={s.id}>
                          <Link to={`/faculty/sessions/${s.id}`} className={dash.sessionRow}>
                            <div className={dash.rowText}>
                              <strong>
                                {s.course_code} · {s.course_title}
                              </strong>
                              <span>{timeLabel(s.started_at || s.created_at)}</span>
                              {(s.flagged_count > 0 || s.request_count > 0) && (
                                <span className={ui.inlineChips}>
                                  {s.flagged_count > 0 && (
                                    <span className={`${ui.chip} ${ui.chipWarn}`}>
                                      <i className="bx bx-error" aria-hidden="true" />
                                      {s.flagged_count} to review
                                    </span>
                                  )}
                                  {s.request_count > 0 && (
                                    <span className={`${ui.chip} ${ui.chipWarn}`}>
                                      <i className="bx bx-message-square-dots" aria-hidden="true" />
                                      {s.request_count} request{s.request_count === 1 ? "" : "s"}
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                            <div className={dash.turnout}>
                              {s.is_active ? (
                                <span className={dash.liveTag}>
                                  <span className={dash.liveDot} /> Live
                                </span>
                              ) : (
                                <>
                                  <strong>{size ? `${present}/${size}` : present}</strong>
                                  {pct !== null && (
                                    <span
                                      className={`${dash.meter} ${pct < LOW_ATTENDANCE ? dash.meterLow : ""}`}
                                      aria-label={`${pct}% present`}
                                    >
                                      <span style={{ width: `${pct}%` }} />
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                            <i className={`bx bx-chevron-right ${dash.chevron}`} aria-hidden="true" />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
              {filtered.length > limit && (
                <div className={ui.moreRow}>
                  <button type="button" className={dash.ghostBtn} onClick={() => setLimit((n) => n + PAGE)}>
                    Show more ({filtered.length - limit} left)
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </FacultyShell>
  );
};

export default SessionsList;