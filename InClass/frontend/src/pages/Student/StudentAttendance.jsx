import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import StudentShell, { StudentToasts } from "../../components/student/StudentShell";
import { HistoryList, RequestSheet, attendanceAdvice } from "./studentAttendanceKit";

import home from "./InClassStudentModern.module.css";
import styles from "./StudentAttendance.module.css";

// Attendance, by subject.
//   /student/attendance            every subject + all classes
//   /student/attendance/:courseId  one subject, class by class
const StudentAttendance = () => {
    const { courseId } = useParams();
    const [params, setParams] = useSearchParams();

    const [name, setName] = useState("");
    const [courses, setCourses] = useState(null);
    const [threshold, setThreshold] = useState(75);
    const [history, setHistory] = useState([]);
    const [loadError, setLoadError] = useState("");
    const [requestFor, setRequestFor] = useState(null);
    const [toasts, setToasts] = useState([]);

    const show = params.get("show") || "all"; // all | absent | present
    const subject = params.get("subject") || "all";
    const [search, setSearch] = useState("");

    const addToast = useCallback((message, type = "info") => {
        const id = Date.now() + Math.random();
        setToasts((prev) => [...prev, { id, message, type }]);
        setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
    }, []);

    const load = useCallback(async () => {
        setLoadError("");
        try {
            const [coursesRes, historyRes, profileRes] = await Promise.all([
                apiClient.get("/student/my-courses"),
                apiClient.get("/student/attendance-history"),
                apiClient.get("/auth/profile").catch(() => ({ data: null })),
            ]);
            setCourses((coursesRes.data?.courses || []).filter((c) => c.status === "approved"));
            setThreshold(coursesRes.data?.threshold || 75);
            setHistory(historyRes.data?.history || []);
            setName(profileRes.data?.name || "");
        } catch (error) {
            setLoadError(
                error.response?.data?.error?.message || "We couldn't load your attendance. Check your connection.",
            );
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const setParam = (key, value, fallback) => {
        const next = new URLSearchParams(params);
        if (value === fallback) next.delete(key);
        else next.set(key, value);
        setParams(next, { replace: true });
    };

    const onSent = (record, message) => {
        setHistory((prev) =>
            prev.map((item) => (item.id === record.id ? { ...item, canRequest: false, requestStatus: "pending" } : item)),
        );
        setRequestFor(null);
        addToast(message || "Request sent to your faculty.", "success");
    };

    const totals = useMemo(() => {
        const list = courses || [];
        const attended = list.reduce((n, c) => n + (c.present || 0), 0);
        const held = list.reduce((n, c) => n + (c.sessionsHeld || 0), 0);
        return { attended, held, pct: held ? Math.round((attended / held) * 100) : null };
    }, [courses]);

    const course = courseId ? (courses || []).find((c) => String(c.courseId) === String(courseId)) : null;

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return history.filter((r) => {
            if (courseId && String(r.courseId) !== String(courseId)) return false;
            if (!courseId && subject !== "all" && String(r.courseId) !== subject) return false;
            const status = (r.status || "").toLowerCase();
            if (show === "absent" && status !== "absent") return false;
            if (show === "present" && status === "absent") return false;
            if (q && ![r.subject, r.courseCode, r.faculty].filter(Boolean).some((v) => v.toLowerCase().includes(q)))
                return false;
            return true;
        });
    }, [history, courseId, subject, show, search]);

    const requestable = filtered.filter((r) => r.canRequest).length;

    const filters = (
        <div className={home.historyTools}>
            {!courseId && (courses || []).length > 1 && (
                <select
                    className={styles.select}
                    value={subject}
                    onChange={(e) => setParam("subject", e.target.value, "all")}
                    aria-label="Subject"
                >
                    <option value="all">All subjects</option>
                    {courses.map((c) => (
                        <option key={c.courseId} value={String(c.courseId)}>
                            {c.courseCode} · {c.courseName}
                        </option>
                    ))}
                </select>
            )}
            {!courseId && (
                <label className={home.searchBox}>
                    <i className="bx bx-search" aria-hidden="true" />
                    <input
                        type="search"
                        placeholder="Search classes"
                        aria-label="Search classes"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </label>
            )}
            <div className={home.filterGroup} role="group" aria-label="Show">
                {[
                    { value: "all", label: "All" },
                    { value: "present", label: "Attended" },
                    { value: "absent", label: "Missed" },
                ].map((f) => (
                    <button
                        key={f.value}
                        type="button"
                        className={show === f.value ? home.filterActive : ""}
                        aria-pressed={show === f.value}
                        onClick={() => setParam("show", f.value, "all")}
                    >
                        {f.label}
                    </button>
                ))}
            </div>
        </div>
    );

    // ---------------------------------------------------------------- states
    if (loadError && !courses) {
        return (
            <StudentShell active="attendance" userName={name}>
                <div className={home.empty} role="alert">
                    <span className={home.emptyIcon}>
                        <i className="bx bx-wifi-off" aria-hidden="true" />
                    </span>
                    <h3>Attendance unavailable</h3>
                    <p>{loadError}</p>
                    <button type="button" className={home.emptyAction} onClick={() => void load()}>
                        Try again
                    </button>
                </div>
            </StudentShell>
        );
    }

    if (!courses) {
        return (
            <StudentShell active="attendance" userName={name}>
                <div className={styles.grid} aria-busy="true" aria-label="Loading attendance">
                    {[0, 1, 2].map((i) => (
                        <div key={i} className={styles.skeleton} />
                    ))}
                </div>
            </StudentShell>
        );
    }

    // ---------------------------------------------------------- one subject
    if (courseId) {
        if (!course) {
            return (
                <StudentShell active="attendance" userName={name}>
                    <Link to="/student/attendance" className={styles.backLink}>
                        <i className="bx bx-chevron-left" aria-hidden="true" />
                        Attendance
                    </Link>
                    <div className={home.empty}>
                        <h3>Subject not found</h3>
                        <p>You're not enrolled in this course, or it was removed.</p>
                    </div>
                </StudentShell>
            );
        }

        const held = course.sessionsHeld || 0;
        const attended = course.present || 0;
        const pct = course.percentage;
        const low = pct !== null && pct < threshold;
        const advice = attendanceAdvice({ attended, held, threshold });

        return (
            <StudentShell active="attendance" userName={name}>
                <StudentToasts toasts={toasts} onRemove={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
                <Link to="/student/attendance" className={styles.backLink}>
                    <i className="bx bx-chevron-left" aria-hidden="true" />
                    Attendance
                </Link>

                <header className={styles.pageHead}>
                    <div>
                        <span className={styles.code}>{course.courseCode}</span>
                        <h1 className={styles.title} style={{ marginTop: 10 }}>
                            {course.courseName}
                        </h1>
                        <p className={styles.subtitle}>
                            {[course.facultyName, course.section && `Section ${course.section}`].filter(Boolean).join(" · ")}
                        </p>
                    </div>
                </header>

                <div className={styles.tiles}>
                    <div className={`${styles.tile} ${low ? styles.low : ""}`}>
                        <strong>{pct === null ? "–" : `${pct}%`}</strong>
                        <span>Attendance</span>
                    </div>
                    <div className={styles.tile}>
                        <strong>{attended}</strong>
                        <span>Attended</span>
                    </div>
                    <div className={styles.tile}>
                        <strong>{held - attended}</strong>
                        <span>Missed</span>
                    </div>
                    <div className={styles.tile}>
                        <strong>
                            {held}
                            {course.plannedClasses ? <small> / {course.plannedClasses}</small> : null}
                        </strong>
                        <span>Classes held</span>
                    </div>
                </div>

                <div className={styles.adviceBox}>
                    <p className={`${styles.advice} ${styles[advice.tone] || ""}`}>
                        <i
                            className={`bx ${advice.tone === "bad" ? "bx-error" : advice.tone === "good" ? "bx-check-circle" : "bx-info-circle"}`}
                            aria-hidden="true"
                        />
                        {advice.text}
                    </p>
                </div>

                <section className={home.section} aria-labelledby="classes-title">
                    <div className={home.sectionHeader}>
                        <div>
                            <span className={home.sectionLabel}>Class by class</span>
                            <h2 id="classes-title">Classes</h2>
                        </div>
                    </div>
                    {filters}
                    <HistoryList
                        records={filtered}
                        onRequest={setRequestFor}
                        showSubject={false}
                        emptyText={show === "absent" ? "You haven't missed a class. Nice." : undefined}
                    />
                    {requestable > 0 && (
                        <p className={styles.subtitle}>
                            Missed a class you were in? Tap “I was in class” within a few days and your faculty can mark you present.
                        </p>
                    )}
                </section>

                {requestFor && <RequestSheet record={requestFor} onClose={() => setRequestFor(null)} onSent={onSent} />}
            </StudentShell>
        );
    }

    // ---------------------------------------------------------- all subjects
    const overallLow = totals.pct !== null && totals.pct < threshold;

    return (
        <StudentShell active="attendance" userName={name}>
            <StudentToasts toasts={toasts} onRemove={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />

            <header className={styles.pageHead}>
                <div>
                    <span className={styles.eyebrow}>Your record</span>
                    <h1 className={styles.title}>Attendance</h1>
                    <p className={styles.subtitle}>Minimum {threshold}% in every subject.</p>
                </div>
            </header>

            {courses.length === 0 ? (
                <div className={home.empty}>
                    <span className={home.emptyIcon}>
                        <i className="bx bx-book-open" aria-hidden="true" />
                    </span>
                    <h3>No subjects yet</h3>
                    <p>Join your courses first. Your attendance for each one shows up here.</p>
                    <Link to="/student/courses?tab=find" className={home.emptyAction} style={{ textDecoration: "none" }}>
                        Find your courses
                    </Link>
                </div>
            ) : (
                <>
                    <div className={styles.overall}>
                        <span className={`${styles.overallPct} ${overallLow ? styles.low : ""}`}>
                            {totals.pct === null ? "–" : `${totals.pct}%`}
                        </span>
                        <div className={styles.overallText}>
                            <span>
                                {totals.held
                                    ? `Overall: ${totals.attended} of ${totals.held} classes across ${courses.length} subject${courses.length === 1 ? "" : "s"}`
                                    : "Your attendance appears after your first class."}
                            </span>
                            {totals.held > 0 && (
                                <span className={`${styles.meter} ${overallLow ? styles.low : ""}`} aria-hidden="true">
                                    <span style={{ width: `${totals.pct}%` }} />
                                    <i style={{ left: `${threshold}%` }} />
                                </span>
                            )}
                        </div>
                    </div>

                    <ul className={styles.grid}>
                        {courses.map((c) => {
                            const held = c.sessionsHeld || 0;
                            const low = c.percentage !== null && c.percentage < threshold;
                            const advice = attendanceAdvice({ attended: c.present || 0, held, threshold });
                            return (
                                <li key={c.courseId}>
                                    <Link to={`/student/attendance/${c.courseId}`} className={styles.card}>
                                        <span className={styles.cardTop}>
                                            <span className={styles.code}>{c.courseCode}</span>
                                            <span className={`${styles.cardPct} ${low ? styles.low : ""}`}>
                                                {c.percentage === null ? "–" : `${c.percentage}%`}
                                            </span>
                                        </span>
                                        <h3 className={styles.cardName}>{c.courseName}</h3>
                                        <p className={styles.cardSub}>
                                            {held ? `${c.present}/${held} classes` : "No classes yet"}
                                            {c.facultyName ? ` · ${c.facultyName}` : ""}
                                        </p>
                                        {held > 0 && (
                                            <span className={`${styles.meter} ${low ? styles.low : ""}`} aria-hidden="true">
                                                <span style={{ width: `${c.percentage}%` }} />
                                                <i style={{ left: `${threshold}%` }} />
                                            </span>
                                        )}
                                        <p className={`${styles.advice} ${styles[advice.tone] || ""}`}>{advice.text}</p>
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>

                    <section className={home.section} aria-labelledby="all-classes-title">
                        <div className={home.sectionHeader}>
                            <div>
                                <span className={home.sectionLabel}>Records</span>
                                <h2 id="all-classes-title">All classes</h2>
                            </div>
                        </div>
                        {filters}
                        <HistoryList
                            records={filtered}
                            onRequest={setRequestFor}
                            emptyText={show === "absent" ? "No missed classes." : "No classes match."}
                        />
                    </section>
                </>
            )}

            {requestFor && <RequestSheet record={requestFor} onClose={() => setRequestFor(null)} onSent={onSent} />}
        </StudentShell>
    );
};

export default StudentAttendance;