import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import apiClient from "../../../utils/apiClient";
import useSessionSocket from "../../../hooks/useSessionSocket";
import { useTheme } from "../../../contexts/ThemeContext";
import {
    apiError,
    flagLabel,
    forgetActiveSession,
    formatClock,
    formatDateTime,
    formatDuration,
    formatTime,
    serverOffsetMs,
} from "./attendanceUtils";
import FacultyShell, { refreshFacultyInbox } from "../../../components/faculty/FacultyShell";
import { Avatar } from "../facultyKit";
import styles from "./Attendance.module.css";

const POLL_LIVE_MS = 3000;

const initials = (name = "") =>
    name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join("") || "?";

const STATUS_LABEL = {
    present: "Present",
    late: "Late",
    absent: "Absent",
    excused: "Excused",
    waiting: "Not yet",
};

function toCsv(rows, session) {
    const esc = (v) => {
        const s = v === null || v === undefined ? "" : String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ["Roll no", "Name", "Status", "Needs review", "Flag", "Marked at", "Marked by", "Distance (m)", "Face score", "Note"];
    const lines = rows.map((r) =>
        [
            r.roll_no,
            r.name,
            STATUS_LABEL[r.status] || r.status,
            r.flagged ? "yes" : "",
            r.flagged ? flagLabel(r.flag_reason, r.attendance?.distance_m) : "",
            r.attendance?.marked_at ? new Date(r.attendance.marked_at).toLocaleString("en-IN") : "",
            r.attendance?.marked_by || "",
            r.attendance?.distance_m ?? "",
            r.attendance?.face_score != null ? Number(r.attendance.face_score).toFixed(2) : "",
            r.attendance?.marked_by === "faculty" ? r.attendance?.notes || "" : "",
        ]
            .map(esc)
            .join(","),
    );
    const title = `${session?.course_code || "course"}-${new Date(session?.started_at || Date.now())
        .toISOString()
        .slice(0, 16)
        .replace(/[:T]/g, "-")}`;
    return { csv: [header.join(","), ...lines].join("\n"), filename: `attendance-${title}.csv` };
}

const LiveSession = () => {
    const { sessionId } = useParams();
    const navigate = useNavigate();
    const { isDarkMode } = useTheme();

    const [data, setData] = useState(null); // { session, counts, attendance }
    const [loadError, setLoadError] = useState("");
    const [now, setNow] = useState(Date.now());
    const [offset, setOffset] = useState(0);
    const [showList, setShowList] = useState(true);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [confirmEnd, setConfirmEnd] = useState(false);
    const [ending, setEnding] = useState(false);
    const [endError, setEndError] = useState("");
    const [filter, setFilter] = useState("all");
    const [query, setQuery] = useState("");
    const [busyStudent, setBusyStudent] = useState(null);
    const [rowError, setRowError] = useState("");
    const [lastEventAt, setLastEventAt] = useState(0);

    const stageRef = useRef(null);
    const fetchingRef = useRef(false);

    const load = useCallback(async () => {
        if (fetchingRef.current) return;
        fetchingRef.current = true;
        try {
            const res = await apiClient.get(`/faculty/sessions/${sessionId}/attendance`);
            setData(res.data);
            setOffset(serverOffsetMs(res.data?.session?.server_time));
            setLoadError("");
            if (res.data?.session && !res.data.session.is_active) forgetActiveSession(sessionId);
        } catch (error) {
            const status = error?.response?.status;
            setLoadError(
                status === 404
                    ? "This session doesn't exist or isn't one of yours."
                    : apiError(error, "Couldn't load this session."),
            );
        } finally {
            fetchingRef.current = false;
        }
    }, [sessionId]);

    useEffect(() => {
        load();
    }, [load]);

    const session = data?.session;
    const expiresAt = session?.expires_at ? new Date(session.expires_at).getTime() : null;
    const remaining = expiresAt ? (expiresAt - (now + offset)) / 1000 : 0;
    const serverSaysOpen = Boolean(session?.is_active);
    // live: timer running. closing: timer done, server still finalising. ended: results.
    const phase = !session ? "loading" : serverSaysOpen && remaining > 0 ? "live" : serverSaysOpen ? "closing" : "ended";
    const phaseRef = useRef(phase);
    phaseRef.current = phase;

    // If "finishing" drags on (e.g. the server's timer sweep isn't running),
    // offer a manual close instead of leaving the faculty stuck.
    const closingSinceRef = useRef(null);
    if (phase === "closing" && closingSinceRef.current === null) closingSinceRef.current = Date.now();
    if (phase !== "closing") closingSinceRef.current = null;
    const closingStuck = phase === "closing" && closingSinceRef.current !== null && now - closingSinceRef.current > 20000;

    // Tick the clock while live
    useEffect(() => {
        if (phase !== "live" && phase !== "closing") return undefined;
        const id = setInterval(() => setNow(Date.now()), 250);
        return () => clearInterval(id);
    }, [phase]);

    // Poll while live (backup for sockets, which some networks block)
    useEffect(() => {
        if (phase !== "live" && phase !== "closing") return undefined;
        const id = setInterval(load, phase === "closing" ? 2000 : POLL_LIVE_MS);
        return () => clearInterval(id);
    }, [phase, load]);

    // Instant updates
    const onSocketUpdate = useCallback(() => {
        setLastEventAt(Date.now());
        load();
    }, [load]);
    useSessionSocket(sessionId, onSocketUpdate, onSocketUpdate, phase === "live" || phase === "closing");

    // Keep the projector screen awake while live
    useEffect(() => {
        if (phase !== "live" || !("wakeLock" in navigator)) return undefined;
        let lock = null;
        navigator.wakeLock
            .request("screen")
            .then((l) => {
                lock = l;
            })
            .catch(() => { });
        return () => {
            lock?.release?.().catch(() => { });
        };
    }, [phase]);

    // Fullscreen
    useEffect(() => {
        const onChange = () => {
            const fs = Boolean(document.fullscreenElement);
            setIsFullscreen(fs);
            if (fs) setShowList(false);
        };
        document.addEventListener("fullscreenchange", onChange);
        return () => document.removeEventListener("fullscreenchange", onChange);
    }, []);

    const toggleFullscreen = useCallback(async () => {
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await (stageRef.current || document.documentElement).requestFullscreen();
        } catch {
            /* not supported (e.g. iPhone) — the layout still works */
        }
    }, []);

    useEffect(() => {
        const onKey = (e) => {
            if (phaseRef.current !== "live" || e.target.closest?.("input, textarea")) return;
            if (e.key === "f" || e.key === "F") toggleFullscreen();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [toggleFullscreen]);

    // Leave fullscreen once the session is over
    useEffect(() => {
        if (phase === "ended" && document.fullscreenElement) document.exitFullscreen().catch(() => { });
    }, [phase]);

    useEffect(() => {
        if (!session) return;
        document.title =
            phase === "live" ? `${formatClock(remaining)} · ${session.course_code} · InClass` : `${session.course_title} · Attendance`;
    }, [phase, session, remaining]);

    const endNow = async () => {
        setEnding(true);
        setEndError("");
        try {
            await apiClient.post(`/faculty/sessions/${sessionId}/end`);
            setConfirmEnd(false);
            forgetActiveSession(sessionId);
            await load();
        } catch (error) {
            setEndError(apiError(error, "Couldn't end the session. Try again."));
        } finally {
            setEnding(false);
        }
    };

    const setStatus = async (row, status) => {
        setBusyStudent(row.student_id);
        setRowError("");
        try {
            await apiClient.post("/faculty/manual-attendance", {
                student_id: row.student_id,
                session_id: Number(sessionId),
                status,
                reason:
                    status === "excused"
                        ? "Excused by faculty"
                        : row.flagged && status === "present"
                            ? "Reviewed: confirmed present"
                            : "Changed by faculty",
            });
            await load();
        } catch (error) {
            setRowError(apiError(error, "Couldn't update that student."));
        } finally {
            setBusyStudent(null);
        }
    };

    // Student asked "I was in class but couldn't mark": approve = present
    const answerRequest = async (row, action) => {
        setBusyStudent(row.student_id);
        setRowError("");
        try {
            await apiClient.post(`/reports/expired-code/${row.request.id}/${action}`, {});
            refreshFacultyInbox();
            await load();
        } catch (error) {
            setRowError(apiError(error, "Couldn't answer that request."));
        } finally {
            setBusyStudent(null);
        }
    };

    const rows = useMemo(() => data?.attendance || [], [data]);
    const counts = data?.counts || { total: 0, present: 0, absent: 0, waiting: 0, flagged: 0 };

    const recent = useMemo(
        () =>
            rows
                .filter((r) => r.attendance?.marked_at)
                .sort((a, b) => new Date(b.attendance.marked_at) - new Date(a.attendance.marked_at))
                .slice(0, 30),
        [rows],
    );

    const visibleRows = useMemo(() => {
        const q = query.trim().toLowerCase();
        return rows.filter((r) => {
            if (filter === "present" && !r.present) return false;
            if (filter === "absent" && r.status !== "absent") return false;
            if (filter === "flagged" && !r.flagged) return false;
            if (filter === "requests" && r.request?.status !== "pending") return false;
            if (!q) return true;
            return [r.name, r.roll_no].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
        });
    }, [rows, filter, query]);

    const exportCsv = () => {
        const { csv, filename } = toCsv(rows, session);
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    // ------------------------------------------------------------------ states
    if (loadError && !data) {
        return (
            <FacultyShell active="sessions">
                <div className={`${styles.page} ${styles.embedded} ${isDarkMode ? styles.dark : ""}`}>
                    <div className={styles.centerState}>
                        <i className="bx bx-error-circle" aria-hidden="true" />
                        <p>{loadError}</p>
                        <div className={styles.rowGap}>
                            <button type="button" className={styles.secondaryButton} onClick={load}>
                                Try again
                            </button>
                            <Link to="/faculty/sessions" className={styles.primaryButton}>
                                All sessions
                            </Link>
                        </div>
                    </div>
                </div>
            </FacultyShell>
        );
    }

    if (!session) {
        return (
            <div className={`${styles.page} ${isDarkMode ? styles.dark : ""}`}>
                <div className={styles.centerState} aria-busy="true">
                    <span className={`${styles.spinner} ${styles.spinnerLg}`} aria-hidden="true" />
                    <p>Loading session…</p>
                </div>
            </div>
        );
    }

    // ------------------------------------------------------------- live stage
    if (phase === "live" || phase === "closing") {
        const total = session.duration_seconds || 60;
        const fraction = Math.max(0, Math.min(1, remaining / total));
        const urgent = phase === "live" && remaining <= 10;
        const checkedIn = counts.present;
        const pct = counts.total ? Math.round((checkedIn / counts.total) * 100) : 0;

        return (
            <div ref={stageRef} className={`${styles.stage} ${showList ? styles.stageWithList : ""}`}>
                <header className={styles.stageBar}>
                    <div className={styles.stageTitle}>
                        <span className={styles.liveDot} aria-hidden="true" />
                        <span className={styles.stageCourse}>{session.course_title}</span>
                        <span className={styles.stageCode}>{session.course_code}</span>
                    </div>
                    <div className={styles.stageActions}>
                        <button
                            type="button"
                            className={styles.stageButton}
                            onClick={() => setShowList((v) => !v)}
                            aria-pressed={showList}
                        >
                            <i className={`bx ${showList ? "bx-hide" : "bx-list-ul"}`} aria-hidden="true" />
                            <span>{showList ? "Hide list" : "Show list"}</span>
                        </button>
                        <button type="button" className={styles.stageButton} onClick={toggleFullscreen}>
                            <i className={`bx ${isFullscreen ? "bx-exit-fullscreen" : "bx-fullscreen"}`} aria-hidden="true" />
                            <span>{isFullscreen ? "Exit" : "Projector"}</span>
                        </button>
                        {phase === "live" && (
                            <button
                                type="button"
                                className={`${styles.stageButton} ${styles.stageEnd}`}
                                onClick={() => setConfirmEnd(true)}
                            >
                                <i className="bx bx-stop" aria-hidden="true" />
                                <span>End now</span>
                            </button>
                        )}
                    </div>
                </header>

                <main className={styles.stageMain}>
                    <section className={styles.stageCenter} aria-live="off">
                        <p className={styles.stageHint}>
                            {phase === "live" ? "Open InClass and enter this code" : "Time's up"}
                        </p>

                        <div
                            className={`${styles.codeTiles} ${phase === "closing" ? styles.codeDim : ""}`}
                            aria-label={`Session code ${session.code.split("").join(" ")}`}
                        >
                            {session.code.split("").map((ch, i) => (
                                <span key={i} className={styles.codeTile}>
                                    {ch}
                                </span>
                            ))}
                        </div>

                        <div className={`${styles.countdown} ${urgent ? styles.countdownUrgent : ""}`}>
                            {phase === "live" ? (
                                <>
                                    <span className={styles.countdownNumber} role="timer" aria-label={`${Math.ceil(remaining)} seconds left`}>
                                        {formatClock(remaining)}
                                    </span>
                                    <div className={styles.timeBar} aria-hidden="true">
                                        <span style={{ transform: `scaleX(${fraction})` }} />
                                    </div>
                                </>
                            ) : (
                                <>
                                    <span className={styles.closingText}>
                                        <span className={styles.spinner} aria-hidden="true" /> Finishing up. Students already
                                        verifying still count.
                                    </span>
                                    {closingStuck && (
                                        <button type="button" className={styles.stageButton} onClick={endNow} disabled={ending}>
                                            {ending ? "Closing…" : "Taking long? Close it now"}
                                        </button>
                                    )}
                                </>
                            )}
                        </div>

                        <div className={styles.stageCount}>
                            <span className={styles.stageCountBig} aria-live="polite">
                                {checkedIn}
                            </span>
                            <span className={styles.stageCountOf}>
                                of {counts.total} checked in
                            </span>
                            <div className={styles.countBar} aria-hidden="true">
                                <span style={{ width: `${pct}%` }} />
                            </div>
                        </div>
                    </section>

                    {showList && (
                        <aside className={styles.stagePanel} aria-label="Check-ins">
                            <div className={styles.panelStats}>
                                <div>
                                    <strong>{counts.present}</strong>
                                    <span>in</span>
                                </div>
                                <div>
                                    <strong>{counts.waiting}</strong>
                                    <span>waiting</span>
                                </div>
                                <div className={counts.flagged ? styles.panelFlagged : ""}>
                                    <strong>{counts.flagged}</strong>
                                    <span>to review</span>
                                </div>
                            </div>
                            {recent.length === 0 ? (
                                <p className={styles.panelEmpty}>Check-ins appear here as students verify.</p>
                            ) : (
                                <ol className={styles.feed}>
                                    {recent.map((r) => (
                                        <li
                                            key={r.student_id}
                                            className={`${styles.feedItem} ${lastEventAt && Date.now() - new Date(r.attendance.marked_at).getTime() < 6000
                                                ? styles.feedNew
                                                : ""
                                                }`}
                                        >
                                            <span className={`${styles.feedAvatar} ${r.status === "absent" ? styles.feedAvatarOut : ""}`}>
                                                {initials(r.name)}
                                            </span>
                                            <span className={styles.feedText}>
                                                <span className={styles.feedName}>{r.name}</span>
                                                <span className={styles.feedMeta}>
                                                    {r.roll_no || "No roll no"} · {formatTime(r.attendance.marked_at)}
                                                </span>
                                            </span>
                                            {r.flagged && (
                                                <span className={styles.feedFlag}>{flagLabel(r.flag_reason, r.attendance?.distance_m)}</span>
                                            )}
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </aside>
                    )}
                </main>

                {confirmEnd && (
                    <div className={styles.modalBackdrop} role="presentation" onClick={() => !ending && setConfirmEnd(false)}>
                        <div
                            className={styles.modal}
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="end-title"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <h2 id="end-title">End attendance now?</h2>
                            <p>
                                {counts.waiting > 0
                                    ? `${counts.waiting} student${counts.waiting === 1 ? " who hasn't" : "s who haven't"} checked in will be marked absent. You can still change anyone afterwards.`
                                    : "Everyone has checked in."}
                            </p>
                            {endError && (
                                <p className={styles.inlineError} role="alert">
                                    {endError}
                                </p>
                            )}
                            <div className={styles.modalActions}>
                                <button type="button" className={styles.secondaryButton} onClick={() => setConfirmEnd(false)} disabled={ending}>
                                    Keep running
                                </button>
                                <button type="button" className={styles.dangerButton} onClick={endNow} disabled={ending} autoFocus>
                                    {ending ? "Ending…" : "End now"}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        );
    }

    // ---------------------------------------------------------------- results
    const FILTERS = [
        { key: "all", label: "All", n: counts.total },
        { key: "present", label: "Present", n: counts.present },
        { key: "absent", label: "Absent", n: counts.absent },
        { key: "flagged", label: "To review", n: counts.flagged },
        ...(counts.requests ? [{ key: "requests", label: "Requests", n: counts.requests }] : []),
    ];
    const rate = counts.total ? Math.round((counts.present / counts.total) * 100) : 0;

    // Results live inside the normal faculty frame (menu + back link);
    // only the live code screen above is full-screen.
    return (
        <FacultyShell active="sessions">
            <div className={`${styles.page} ${styles.embedded} ${isDarkMode ? styles.dark : ""}`}>
                <Link to="/faculty/sessions" className={styles.backLink}>
                    <i className="bx bx-chevron-left" aria-hidden="true" />
                    Sessions
                </Link>

                <div className={styles.resultsMain}>
                    <div className={styles.resultsHead}>
                        <div>
                            <p className={styles.eyebrow}>
                                {session.course_code} · {formatDateTime(session.started_at)}
                            </p>
                            <h1 className={styles.resultsTitle}>{session.course_title}</h1>
                            <p className={styles.resultsMeta}>
                                {formatDuration(session.duration_seconds || 0)} window
                                {session.geofence ? ` · room check ${session.geofence.radius_m} m` : " · no room check"}
                            </p>
                        </div>
                        <div className={styles.rowGap}>
                            <button type="button" className={styles.secondaryButton} onClick={exportCsv} disabled={!rows.length}>
                                <i className="bx bx-download" aria-hidden="true" /> CSV
                            </button>
                            <button
                                type="button"
                                className={styles.primaryButton}
                                onClick={() => navigate(`/faculty/attendance/new?course=${session.course_id}`)}
                            >
                                <i className="bx bx-play" aria-hidden="true" /> New session
                            </button>
                        </div>
                    </div>

                    <div className={styles.tiles}>
                        <div className={styles.tile}>
                            <span className={styles.tileValue}>{counts.present}</span>
                            <span className={styles.tileLabel}>Present · {rate}%</span>
                        </div>
                        <div className={styles.tile}>
                            <span className={styles.tileValue}>{counts.absent}</span>
                            <span className={styles.tileLabel}>Absent</span>
                        </div>
                        <div className={`${styles.tile} ${counts.flagged ? styles.tileWarn : ""}`}>
                            <span className={styles.tileValue}>{counts.flagged}</span>
                            <span className={styles.tileLabel}>To review</span>
                        </div>
                        <div className={styles.tile}>
                            <span className={styles.tileValue}>{counts.total}</span>
                            <span className={styles.tileLabel}>Enrolled</span>
                        </div>
                    </div>

                    {counts.requests > 0 && filter !== "requests" && (
                        <button type="button" className={styles.reviewCallout} onClick={() => setFilter("requests")}>
                            <i className="bx bx-message-square-dots" aria-hidden="true" />
                            <span>
                                {counts.requests} student{counts.requests === 1 ? " says they were" : "s say they were"} in
                                class but couldn't mark.
                            </span>
                            <span className={styles.reviewGo}>Review</span>
                        </button>
                    )}

                    {counts.flagged > 0 && filter !== "flagged" && (
                        <button type="button" className={styles.reviewCallout} onClick={() => setFilter("flagged")}>
                            <i className="bx bx-error" aria-hidden="true" />
                            <span>
                                {counts.flagged} check-in{counts.flagged === 1 ? " needs" : "s need"} your review: no
                                location, outside the room, or left the screen.
                            </span>
                            <span className={styles.reviewGo}>Review</span>
                        </button>
                    )}

                    <div className={styles.listToolbar}>
                        <div className={styles.segments} role="tablist" aria-label="Filter">
                            {FILTERS.map((f) => (
                                <button
                                    key={f.key}
                                    type="button"
                                    role="tab"
                                    aria-selected={filter === f.key}
                                    className={`${styles.segment} ${filter === f.key ? styles.segmentOn : ""}`}
                                    onClick={() => setFilter(f.key)}
                                >
                                    {f.label}
                                    <span className={styles.segmentCount}>{f.n}</span>
                                </button>
                            ))}
                        </div>
                        <label className={styles.search}>
                            <i className="bx bx-search" aria-hidden="true" />
                            <input
                                type="search"
                                placeholder="Name or roll no"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                aria-label="Search students"
                            />
                        </label>
                    </div>

                    {rowError && (
                        <p className={styles.inlineError} role="alert">
                            {rowError}
                        </p>
                    )}

                    {visibleRows.length === 0 ? (
                        <div className={styles.emptyBox}>
                            <p>
                                {rows.length === 0
                                    ? "No approved students in this course."
                                    : filter === "flagged"
                                        ? "Nothing left to review."
                                        : filter === "requests"
                                            ? "No open requests."
                                            : "No students match."}
                            </p>
                        </div>
                    ) : (
                        <ul className={styles.roster}>
                            {visibleRows.map((r) => {
                                const busy = busyStudent === r.student_id;
                                const isPresent = r.present;
                                const asked = r.request?.status === "pending";
                                return (
                                    <li key={r.student_id} className={`${styles.rosterRow} ${r.flagged ? styles.rosterFlagged : ""}`}>
                                        <Avatar
                                            className={`${styles.avatar} ${isPresent ? styles.avatarIn : ""}`}
                                            name={r.name}
                                            photo={r.photo_url}
                                        />
                                        <div className={styles.rosterText}>
                                            <p className={styles.rosterName}>{r.name}</p>
                                            <p className={styles.rosterMeta}>
                                                {r.roll_no || "No roll no"}
                                                {r.attendance?.marked_at && r.attendance.marked_by !== "system" && (
                                                    <> · {formatTime(r.attendance.marked_at)}</>
                                                )}
                                                {r.attendance?.marked_by === "faculty" && <> · set by you</>}
                                            </p>
                                            {asked && <p className={styles.requestText}>“{r.request.reason}”</p>}
                                            <div className={styles.rosterChips}>
                                                <span className={`${styles.status} ${styles[`status_${r.status}`] || ""}`}>
                                                    {STATUS_LABEL[r.status] || r.status}
                                                </span>
                                                {r.flagged && (
                                                    <span className={styles.flagChip}>
                                                        <i className="bx bx-error" aria-hidden="true" />
                                                        {flagLabel(r.flag_reason, r.attendance?.distance_m)}
                                                    </span>
                                                )}
                                                {asked && (
                                                    <span className={styles.flagChip}>
                                                        <i className="bx bx-message-square-dots" aria-hidden="true" />
                                                        Asked to be marked
                                                    </span>
                                                )}
                                                {r.request?.status === "rejected" && !isPresent && (
                                                    <span className={styles.status}>Request declined</span>
                                                )}
                                            </div>
                                        </div>
                                        <div className={styles.rosterActions}>
                                            {asked ? (
                                                <>
                                                    <button
                                                        type="button"
                                                        className={styles.smallButton}
                                                        onClick={() => answerRequest(r, "reject")}
                                                        disabled={busy}
                                                    >
                                                        Decline
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={`${styles.smallButton} ${styles.smallPrimary}`}
                                                        onClick={() => answerRequest(r, "approve")}
                                                        disabled={busy}
                                                    >
                                                        Mark present
                                                    </button>
                                                </>
                                            ) : (
                                                <>
                                                    {r.flagged && isPresent && (
                                                        <button
                                                            type="button"
                                                            className={styles.smallButton}
                                                            onClick={() => setStatus(r, "present")}
                                                            disabled={busy}
                                                        >
                                                            Confirm
                                                        </button>
                                                    )}
                                                    {isPresent ? (
                                                        <button
                                                            type="button"
                                                            className={`${styles.smallButton} ${styles.smallDanger}`}
                                                            onClick={() => setStatus(r, "absent")}
                                                            disabled={busy}
                                                        >
                                                            Mark absent
                                                        </button>
                                                    ) : (
                                                        <>
                                                            {r.status !== "excused" && phase === "ended" && (
                                                                <button
                                                                    type="button"
                                                                    className={styles.smallButton}
                                                                    onClick={() => setStatus(r, "excused")}
                                                                    disabled={busy}
                                                                    title="On duty, medical leave… counts as attended"
                                                                >
                                                                    Excused
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                className={`${styles.smallButton} ${styles.smallPrimary}`}
                                                                onClick={() => setStatus(r, "present")}
                                                                disabled={busy}
                                                            >
                                                                Mark present
                                                            </button>
                                                        </>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            </div>
        </FacultyShell>
    );
};

export default LiveSession;