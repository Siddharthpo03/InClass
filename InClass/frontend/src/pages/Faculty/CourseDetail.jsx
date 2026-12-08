import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import FacultyShell, { refreshFacultyInbox } from "../../components/faculty/FacultyShell";
import { StudentToasts as Toasts } from "../../components/student/StudentShell";
import {
  Avatar,
  ConfirmDialog,
  CourseFormModal,
  apiMessage,
  dayLabel,
  downloadCsv,
  PERIODS,
  periodRange,
  prettyDate,
  printReport,
  timeLabel,
  useToasts,
} from "./facultyKit";

import dash from "./InClassFaculty.module.css";
import ui from "./FacultyPages.module.css";

const STATUS_SHORT = { present: "P", late: "L", excused: "E", absent: "A" };


// One course: students with their attendance %, every session, join
// requests, the attendance register (CSV) and course settings.
const CourseDetail = () => {
  const { courseId } = useParams();
  const navigate = useNavigate();
  const { toasts, showToast, removeToast } = useToasts();

  const [profile, setProfile] = useState(null);
  const [data, setData] = useState(null); // { course, threshold, sessions, students }
  const [requests, setRequests] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState("students");
  const [query, setQuery] = useState("");
  const [studentFilter, setStudentFilter] = useState("all");
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(null); // { kind: 'archive' } | { kind: 'remove', student }
  const [busy, setBusy] = useState(false);
  const [busyRequest, setBusyRequest] = useState(null);
  const [period, setPeriod] = useState("all");
  const [range, setRange] = useState({ from: "", to: "" });
  const [rangeLoading, setRangeLoading] = useState(false);
  const ranged = Boolean(range.from || range.to);

  const load = useCallback(async () => {
    try {
      const [registerRes, pendingRes] = await Promise.all([
        apiClient.get(`/faculty/courses/${courseId}/register`, {
          params: { from: range.from || undefined, to: range.to || undefined },
        }),
        apiClient.get("/faculty/pending-students").catch(() => ({ data: null })),
      ]);
      setData(registerRes.data);
      setRequests(
        (pendingRes.data?.pendingStudents || []).filter((p) => String(p.course?.id) === String(courseId)),
      );
      setLoadError("");
    } catch (error) {
      setLoadError(
        error.response?.status === 404
          ? "This course doesn't exist or isn't one of yours."
          : apiMessage(error, "We couldn't load this course."),
      );
    } finally {
      setRangeLoading(false);
    }
  }, [courseId, range.from, range.to]);

  const choosePeriod = (key) => {
    setPeriod(key);
    if (key === "custom") return; // wait for the dates
    setRangeLoading(true);
    setRange(periodRange(key));
  };
  const setCustom = (key, value) => {
    setRangeLoading(true);
    setRange((r) => ({ ...r, [key]: value }));
  };
  const periodText = ranged
    ? `${range.from ? prettyDate(range.from) : "First class"} – ${range.to ? prettyDate(range.to) : "today"}`
    : "All classes";

  useEffect(() => {
    void load();
    apiClient
      .get("/auth/profile")
      .then(({ data: p }) => setProfile(p))
      .catch(() => { });
  }, [load]);

  const course = data?.course;
  const threshold = data?.threshold || 75;
  const sessions = useMemo(() => data?.sessions || [], [data]);
  const students = useMemo(() => data?.students || [], [data]);
  const closedSessions = useMemo(() => sessions.filter((s) => !s.is_active), [sessions]);

  const lowStudents = useMemo(
    () => students.filter((s) => s.percentage !== null && s.percentage < threshold),
    [students, threshold],
  );

  const avg = useMemo(() => {
    const scored = students.filter((s) => s.counted > 0);
    if (!scored.length) return null;
    const attended = scored.reduce((n, s) => n + s.attended, 0);
    const counted = scored.reduce((n, s) => n + s.counted, 0);
    return Math.round((attended / counted) * 100);
  }, [students]);

  const visibleStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter((s) => {
      if (studentFilter === "low" && !(s.percentage !== null && s.percentage < threshold)) return false;
      if (!q) return true;
      return [s.name, s.roll_no, s.email].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [students, query, studentFilter, threshold]);

  // ---------- actions ----------
  const exportRegister = () => {
    const header = [
      "Roll no",
      "Name",
      "Email",
      ...closedSessions.map((s) =>
        new Date(s.started_at).toLocaleString("en-IN", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }),
      ),
      "Attended",
      "Classes",
      "Attendance %",
    ];
    const rows = students.map((st) => [
      st.roll_no || "",
      st.name,
      st.email || "",
      ...closedSessions.map((s) => {
        const value = st.statuses?.[s.id];
        if (!value) return "-";
        return STATUS_SHORT[value.replace("*", "")] || value;
      }),
      st.attended,
      st.counted,
      st.percentage === null ? "" : st.percentage,
    ]);
    const stamp = ranged ? `${range.from || "start"}-to-${range.to || "today"}` : new Date().toISOString().slice(0, 10);
    downloadCsv(`register-${course.course_code.replace(/\s+/g, "")}-${stamp}.csv`, [
      [`${course.course_code} ${course.title}`],
      [`Period: ${periodText}`],
      ["P = present, L = late, E = excused, A = absent, - = not in the course yet"],
      [],
      header,
      ...rows,
    ]);
  };

  const printRegister = () => {
    const sorted = [...students].sort(
      (a, b) => (a.percentage ?? 101) - (b.percentage ?? 101) || String(a.roll_no || a.name).localeCompare(String(b.roll_no || b.name)),
    );
    printReport({
      title: `${course.course_code} · ${course.title}`,
      subtitle: `${periodText} · ${closedSessions.length} ${closedSessions.length === 1 ? "class" : "classes"} · ${students.length} students${avg === null ? "" : ` · average ${avg}%`}`,
      sections: [
        {
          heading: `Below ${threshold}% (${lowStudents.length})`,
          note: lowStudents.length ? "Students who need to attend more classes." : `Everyone is at ${threshold}% or above.`,
          head: ["Roll no", "Name", "Attended", "Attendance"],
          rows: sorted
            .filter((s) => s.percentage !== null && s.percentage < threshold)
            .map((s) => [s.roll_no || "–", s.name, `${s.attended} of ${s.counted}`, { text: `${s.percentage}%`, tone: "bad" }]),
        },
        {
          heading: "All students",
          note: "Present, late and excused count as attended.",
          head: ["Roll no", "Name", "Email", "Attended", "Attendance"],
          rows: [...students]
            .sort((a, b) => String(a.roll_no || "~" + a.name).localeCompare(String(b.roll_no || "~" + b.name), undefined, { numeric: true }))
            .map((s) => [
              s.roll_no || "–",
              s.name,
              s.email || "",
              s.counted ? `${s.attended} of ${s.counted}` : "–",
              s.percentage === null
                ? "–"
                : { text: `${s.percentage}%`, tone: s.percentage < threshold ? "bad" : "" },
            ]),
        },
        {
          heading: "Classes",
          head: ["Date", "Time", "Attended", "Marked"],
          rows: closedSessions.map((x) => [
            new Date(x.started_at).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
            timeLabel(x.started_at),
            String(x.present_count),
            String(x.marked_count),
          ]),
        },
      ],
    });
  };

  const exportLowList = () => {
    downloadCsv(`below-${threshold}-${course.course_code.replace(/\s+/g, "")}.csv`, [
      ["Roll no", "Name", "Email", "Attended", "Classes", "Attendance %"],
      ...lowStudents.map((s) => [s.roll_no || "", s.name, s.email || "", s.attended, s.counted, s.percentage]),
    ]);
  };

  const archive = async () => {
    setBusy(true);
    try {
      await apiClient.post(`/faculty/courses/${courseId}/archive`);
      navigate("/faculty/courses", { replace: true });
    } catch (error) {
      showToast(apiMessage(error, "Couldn't archive the course."), "error");
      setBusy(false);
      setConfirm(null);
    }
  };

  const removeStudent = async (student) => {
    setBusy(true);
    try {
      await apiClient.delete(`/faculty/courses/${courseId}/students/${student.id}`);
      showToast(`${student.name} removed from ${course.course_code}.`, "success");
      setConfirm(null);
      await load();
    } catch (error) {
      showToast(apiMessage(error, "Couldn't remove the student."), "error");
    } finally {
      setBusy(false);
    }
  };

  const answerRequest = async (pending, action) => {
    setBusyRequest(pending.pendingId);
    try {
      await apiClient.post(`/faculty/pending-students/${pending.pendingId}/${action}`, { notes: "" });
      showToast(action === "approve" ? `${pending.student?.name} added.` : "Request declined.", "success");
      refreshFacultyInbox();
      await load();
    } catch (error) {
      showToast(apiMessage(error, "Couldn't update the request."), "error");
    } finally {
      setBusyRequest(null);
    }
  };

  // ---------- states ----------
  if (loadError && !data) {
    return (
      <FacultyShell active="courses" userName={profile?.name}>
        <div className={dash.errorCard} role="alert">
          <i className="bx bx-error-circle" aria-hidden="true" />
          <h2>Course unavailable</h2>
          <p>{loadError}</p>
          <Link to="/faculty/courses" className={dash.primaryBtn} style={{ textDecoration: "none" }}>
            All courses
          </Link>
        </div>
      </FacultyShell>
    );
  }

  if (!data) {
    return (
      <FacultyShell active="courses" userName={profile?.name}>
        <div className={ui.skeletonStack} aria-busy="true" aria-label="Loading course">
          <div className={ui.skeleton} style={{ height: 110 }} />
          <div className={ui.skeleton} style={{ height: 96 }} />
          <div className={ui.skeleton} style={{ height: 320 }} />
        </div>
      </FacultyShell>
    );
  }

  const isLive = Boolean(course.live_session_id);
  const TABS = [
    { key: "students", label: "Students", count: students.length },
    { key: "sessions", label: "Sessions", count: sessions.length },
    { key: "requests", label: "Join requests", badge: requests.length },
  ];

  return (
    <FacultyShell active="courses" userName={profile?.name}>
      <Link to="/faculty/courses" className={ui.backLink}>
        <i className="bx bx-chevron-left" aria-hidden="true" />
        Courses
      </Link>

      <header className={ui.pageHead}>
        <div>
          <div className={ui.chips}>
            <span className={`${ui.chip} ${ui.chipAccent}`}>{course.course_code}</span>
            {course.section && <span className={ui.chip}>Section {course.section}</span>}
            {course.semester && <span className={ui.chip}>Semester {course.semester}</span>}
            {isLive && (
              <span className={dash.liveTag}>
                <span className={dash.liveDot} /> Live now
              </span>
            )}
          </div>
          <h1 className={ui.title}>{course.title}</h1>
          <p className={ui.subtitle}>
            {course.last_session_at
              ? `Last class ${dayLabel(course.last_session_at).toLowerCase()}, ${timeLabel(course.last_session_at)}`
              : "No classes yet"}
          </p>
        </div>
        <div className={ui.headActions}>
          <button type="button" className={dash.ghostBtn} onClick={() => setEditing(true)}>
            <i className="bx bx-edit-alt" aria-hidden="true" />
            Edit
          </button>
          <button
            type="button"
            className={dash.primaryBtn}
            onClick={() =>
              navigate(isLive ? `/faculty/sessions/${course.live_session_id}` : `/faculty/attendance/new?course=${course.id}`)
            }
          >
            <i className={`bx ${isLive ? "bx-fullscreen" : "bx-scan"}`} aria-hidden="true" />
            {isLive ? "Open live screen" : "Take attendance"}
          </button>
        </div>
      </header>

      <div className={ui.toolbar} aria-label="Report period">
        <select
          className={ui.select}
          value={period}
          onChange={(e) => choosePeriod(e.target.value)}
          aria-label="Period"
        >
          {PERIODS.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </select>
        {period === "custom" && (
          <>
            <input
              type="date"
              className={ui.select}
              value={range.from}
              max={range.to || undefined}
              onChange={(e) => setCustom("from", e.target.value)}
              aria-label="From date"
              style={{ paddingRight: 14, backgroundImage: "none" }}
            />
            <input
              type="date"
              className={ui.select}
              value={range.to}
              min={range.from || undefined}
              onChange={(e) => setCustom("to", e.target.value)}
              aria-label="To date"
              style={{ paddingRight: 14, backgroundImage: "none" }}
            />
          </>
        )}
        {rangeLoading && <span className={ui.note} style={{ margin: 0, alignSelf: "center" }} role="status">Updating…</span>}
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className={dash.ghostBtn}
          onClick={printRegister}
          disabled={students.length === 0}
          title="Print, or save as PDF from the print window"
        >
          <i className="bx bx-printer" aria-hidden="true" />
          Print / PDF
        </button>
      </div>

      <div className={ui.tiles} style={rangeLoading ? { opacity: 0.6 } : undefined}>
        <div className={ui.tile}>
          <strong>{students.length}</strong>
          <span>Students</span>
        </div>
        <div className={ui.tile}>
          {ranged ? (
            <strong>{closedSessions.length}</strong>
          ) : (
            <strong>
              {course.sessions_held}
              {course.planned_classes ? <small> / {course.planned_classes}</small> : null}
            </strong>
          )}
          <span>{ranged ? "Classes in period" : "Classes held"}</span>
        </div>
        <div className={`${ui.tile} ${avg !== null && avg < threshold ? ui.tileWarn : ""}`}>
          <strong>{avg === null ? "–" : `${avg}%`}</strong>
          <span>Average attendance</span>
        </div>
        <div className={`${ui.tile} ${lowStudents.length ? ui.tileWarn : ""}`}>
          <strong>{lowStudents.length}</strong>
          <span>Below {threshold}%</span>
        </div>
      </div>

      <div className={ui.tabs} role="tablist" aria-label="Course sections">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`${ui.tab} ${tab === t.key ? ui.tabOn : ""}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
            {t.count !== undefined && <span className={ui.segmentCount}>{t.count}</span>}
            {t.badge > 0 && <span className={ui.tabBadge}>{t.badge}</span>}
          </button>
        ))}
      </div>

      {/* ===== Students ===== */}
      {tab === "students" &&
        (students.length === 0 ? (
          <div className={dash.empty}>
            <i className="bx bx-group" aria-hidden="true" />
            <strong>No students yet</strong>
            <p>Students find {course.course_code} in their course catalog and ask to join. You approve them here.</p>
          </div>
        ) : (
          <>
            <div className={ui.toolbar}>
              <label className={ui.search}>
                <i className="bx bx-search" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Name, roll no or email"
                  aria-label="Search students"
                />
              </label>
              <div className={ui.segments} role="tablist" aria-label="Filter students">
                <button
                  type="button"
                  role="tab"
                  aria-selected={studentFilter === "all"}
                  className={`${ui.segment} ${studentFilter === "all" ? ui.segmentOn : ""}`}
                  onClick={() => setStudentFilter("all")}
                >
                  All <span className={ui.segmentCount}>{students.length}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={studentFilter === "low"}
                  className={`${ui.segment} ${ui.segmentWarn} ${studentFilter === "low" ? ui.segmentOn : ""}`}
                  onClick={() => setStudentFilter("low")}
                >
                  Below {threshold}% <span className={ui.segmentCount}>{lowStudents.length}</span>
                </button>
              </div>
              <button
                type="button"
                className={dash.ghostBtn}
                onClick={exportRegister}
                disabled={closedSessions.length === 0}
                title={closedSessions.length === 0 ? "Hold a class first" : "Every student × every class"}
              >
                <i className="bx bx-download" aria-hidden="true" />
                Register (CSV)
              </button>
              {studentFilter === "low" && lowStudents.length > 0 && (
                <button type="button" className={dash.ghostBtn} onClick={exportLowList}>
                  <i className="bx bx-download" aria-hidden="true" />
                  This list
                </button>
              )}
            </div>

            {visibleStudents.length === 0 ? (
              <div className={dash.empty}>
                <p>{studentFilter === "low" ? `Everyone is at ${threshold}% or above.` : "No students match."}</p>
              </div>
            ) : (
              <ul className={dash.list}>
                {visibleStudents.map((st) => {
                  const low = st.percentage !== null && st.percentage < threshold;
                  return (
                    <li key={st.id} className={ui.studentRow}>
                      <Avatar className={ui.avatar} name={st.name} photo={st.photo_url} />
                      <div className={dash.rowText}>
                        <strong>{st.name}</strong>
                        <span>{[st.roll_no, st.email].filter(Boolean).join(" · ")}</span>
                      </div>
                      <div className={`${ui.pct} ${low ? ui.pctLow : ""}`}>
                        <strong>{st.percentage === null ? "–" : `${st.percentage}%`}</strong>
                        {st.counted > 0 ? (
                          <span
                            className={`${dash.meter} ${low ? dash.meterLow : ""}`}
                            aria-label={`${st.attended} of ${st.counted} classes`}
                          >
                            <span style={{ width: `${st.percentage}%` }} />
                          </span>
                        ) : (
                          <small>No classes yet</small>
                        )}
                        {st.counted > 0 && (
                          <small>
                            {st.attended}/{st.counted}
                          </small>
                        )}
                      </div>
                      <button
                        type="button"
                        className={ui.iconBtn}
                        onClick={() => setConfirm({ kind: "remove", student: st })}
                        aria-label={`Remove ${st.name} from the course`}
                        title="Remove from course"
                      >
                        <i className="bx bx-user-minus" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className={ui.note}>
              <i className="bx bx-info-circle" aria-hidden="true" />
              Late and excused count as attended. Change a student's status for a class from that session's page.
            </p>
          </>
        ))}

      {/* ===== Sessions ===== */}
      {tab === "sessions" &&
        (sessions.length === 0 ? (
          <div className={dash.empty}>
            <i className="bx bx-calendar-x" aria-hidden="true" />
            <strong>No classes yet</strong>
            <p>Take attendance and each class shows up here.</p>
          </div>
        ) : (
          <ul className={dash.list}>
            {[...sessions].reverse().map((s) => {
              const total = s.is_active ? students.length : s.marked_count;
              const pct = total ? Math.round((s.present_count / total) * 100) : null;
              return (
                <li key={s.id}>
                  <Link to={`/faculty/sessions/${s.id}`} className={dash.sessionRow}>
                    <div className={dash.rowText}>
                      <strong>
                        {dayLabel(s.started_at)}, {timeLabel(s.started_at)}
                      </strong>
                      <span>
                        {s.is_active ? "Taking attendance now" : `${s.present_count} present`}
                        {s.flagged_count > 0 && <em className={dash.flag}> · {s.flagged_count} to review</em>}
                      </span>
                    </div>
                    <div className={dash.turnout}>
                      {s.is_active ? (
                        <span className={dash.liveTag}>
                          <span className={dash.liveDot} /> Live
                        </span>
                      ) : (
                        <>
                          <strong>{total ? `${s.present_count}/${total}` : s.present_count}</strong>
                          {pct !== null && (
                            <span className={`${dash.meter} ${pct < threshold ? dash.meterLow : ""}`} aria-label={`${pct}% present`}>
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
        ))}

      {/* ===== Join requests ===== */}
      {tab === "requests" &&
        (requests.length === 0 ? (
          <div className={dash.empty}>
            <i className="bx bx-check-circle" aria-hidden="true" />
            <strong>No one waiting</strong>
            <p>When a student asks to join {course.course_code}, you approve them here or on your dashboard.</p>
          </div>
        ) : (
          <ul className={dash.list}>
            {requests.map((p) => (
              <li key={p.pendingId} className={dash.requestRow}>
                <Avatar className={ui.avatar} name={p.student?.name} photo={p.student?.passportPhotoUrl} />
                <div className={dash.rowText}>
                  <strong>{p.student?.name}</strong>
                  <span>
                    {[p.student?.rollNo, p.student?.email].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <div className={dash.rowActions}>
                  <button
                    type="button"
                    className={dash.ghostBtn}
                    disabled={busyRequest === p.pendingId}
                    onClick={() => answerRequest(p, "reject")}
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    className={dash.smallPrimary}
                    disabled={busyRequest === p.pendingId}
                    onClick={() => answerRequest(p, "approve")}
                  >
                    Approve
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ))}

      <div className={ui.moreRow} style={{ justifyContent: "flex-start", marginTop: 36 }}>
        <button type="button" className={dash.ghostBtn} onClick={() => setConfirm({ kind: "archive" })} disabled={isLive}>
          <i className="bx bx-archive-in" aria-hidden="true" />
          Archive course
        </button>
      </div>

      {editing && (
        <CourseFormModal
          course={course}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            setEditing(false);
            if (updated) setData((d) => ({ ...d, course: { ...d.course, ...updated } }));
            showToast("Course updated.", "success");
          }}
        />
      )}

      {confirm?.kind === "archive" && (
        <ConfirmDialog
          title={`Archive ${course.course_code}?`}
          confirmLabel="Archive"
          busy={busy}
          onConfirm={archive}
          onClose={() => setConfirm(null)}
        >
          <p>
            The course disappears from your lists and students can no longer join it. Attendance already taken is
            kept. Do this when the semester is over.
          </p>
        </ConfirmDialog>
      )}

      {confirm?.kind === "remove" && (
        <ConfirmDialog
          title={`Remove ${confirm.student.name}?`}
          confirmLabel="Remove"
          busy={busy}
          onConfirm={() => removeStudent(confirm.student)}
          onClose={() => setConfirm(null)}
        >
          <p>
            They leave {course.course_code} and won't be part of new classes. Their past attendance is kept. They can
            ask to join again.
          </p>
        </ConfirmDialog>
      )}

      <Toasts toasts={toasts} onRemove={removeToast} />
    </FacultyShell>
  );
};

export default CourseDetail;