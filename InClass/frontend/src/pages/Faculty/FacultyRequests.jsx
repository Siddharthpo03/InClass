import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import FacultyShell, { refreshFacultyInbox } from "../../components/faculty/FacultyShell";
import { StudentToasts as Toasts } from "../../components/student/StudentShell";
import { Avatar, ConfirmDialog, apiMessage, dayLabel, timeLabel, useToasts } from "./facultyKit";

import dash from "./InClassFaculty.module.css";
import ui from "./FacultyPages.module.css";

// One inbox for everything students ask of a faculty member:
//   Attendance   "I was in class but couldn't mark"  -> Mark present / Decline
//   Course joins "Please add me to CS401"             -> Approve / Decline
const FacultyRequests = () => {
    const [params, setParams] = useSearchParams();
    const { toasts, showToast, removeToast } = useToasts();

    const [profile, setProfile] = useState(null);
    const [attendance, setAttendance] = useState(null); // all statuses
    const [joins, setJoins] = useState(null);
    const [loadError, setLoadError] = useState("");
    const [busyId, setBusyId] = useState(null);
    const [bulk, setBulk] = useState(null); // { kind, items }
    const [bulkBusy, setBulkBusy] = useState(false);

    const courseFilter = params.get("course") || "all";
    const view = params.get("view") || "waiting"; // attendance: waiting | answered

    const load = useCallback(async () => {
        setLoadError("");
        try {
            const [attRes, joinRes] = await Promise.all([
                apiClient.get("/reports/expired-codes", { params: { status: "all" } }),
                apiClient.get("/faculty/pending-students"),
            ]);
            setAttendance(attRes.data?.reports || []);
            setJoins(joinRes.data?.pendingStudents || []);
            refreshFacultyInbox();
        } catch (error) {
            setLoadError(apiMessage(error, "We couldn't load your requests."));
        }
    }, []);

    useEffect(() => {
        void load();
        apiClient
            .get("/auth/profile")
            .then(({ data }) => setProfile(data))
            .catch(() => { });
    }, [load]);

    const pendingAttendance = useMemo(() => (attendance || []).filter((r) => r.status === "pending"), [attendance]);
    const answeredAttendance = useMemo(
        () => (attendance || []).filter((r) => r.status !== "pending").slice(0, 50),
        [attendance],
    );

    // default tab: whichever has something waiting
    const tab =
        params.get("tab") || (pendingAttendance.length === 0 && (joins || []).length > 0 ? "joins" : "attendance");

    const setParam = (key, value, fallback) => {
        const next = new URLSearchParams(params);
        if (value === fallback) next.delete(key);
        else next.set(key, value);
        setParams(next, { replace: true });
    };

    const courseOptions = useMemo(() => {
        const map = new Map();
        (attendance || []).forEach((r) => map.set(String(r.course_id), r.course_code));
        (joins || []).forEach((j) => map.set(String(j.course?.id), j.course?.courseCode));
        return [...map.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    }, [attendance, joins]);

    const inCourse = (id) => courseFilter === "all" || String(id) === courseFilter;
    const attendanceList = (view === "answered" ? answeredAttendance : pendingAttendance).filter((r) =>
        inCourse(r.course_id),
    );
    const joinList = (joins || []).filter((j) => inCourse(j.course?.id));

    // ---------- actions ----------
    const answerAttendance = async (request, action, { quiet = false } = {}) => {
        setBusyId(`a${request.id}`);
        try {
            await apiClient.post(`/reports/expired-code/${request.id}/${action}`, {});
            setAttendance((prev) =>
                prev.map((r) =>
                    r.id === request.id
                        ? { ...r, status: action === "approve" ? "approved" : "rejected", resolved_at: new Date().toISOString() }
                        : r,
                ),
            );
            if (!quiet) {
                showToast(
                    action === "approve" ? `${request.student_name} marked present.` : "Request declined.",
                    "success",
                );
            }
            return true;
        } catch (error) {
            if (!quiet) showToast(apiMessage(error, "Couldn't answer that request."), "error");
            return false;
        } finally {
            setBusyId(null);
            if (!quiet) refreshFacultyInbox();
        }
    };

    const answerJoin = async (item, action, { quiet = false } = {}) => {
        setBusyId(`j${item.pendingId}`);
        try {
            await apiClient.post(`/faculty/pending-students/${item.pendingId}/${action}`, { notes: "" });
            setJoins((prev) => prev.filter((j) => j.pendingId !== item.pendingId));
            if (!quiet) {
                showToast(
                    action === "approve" ? `${item.student?.name} added to ${item.course?.courseCode}.` : "Request declined.",
                    "success",
                );
            }
            return true;
        } catch (error) {
            if (!quiet) showToast(apiMessage(error, "Couldn't update the request."), "error");
            return false;
        } finally {
            setBusyId(null);
            if (!quiet) refreshFacultyInbox();
        }
    };

    const runBulk = async () => {
        setBulkBusy(true);
        let ok = 0;
        for (const item of bulk.items) {
            // one at a time keeps the server and the audit log simple
            const done =
                bulk.kind === "attendance"
                    ? await answerAttendance(item, "approve", { quiet: true })
                    : await answerJoin(item, "approve", { quiet: true });
            if (done) ok += 1;
        }
        setBulkBusy(false);
        setBulk(null);
        refreshFacultyInbox();
        const failed = bulk.items.length - ok;
        showToast(
            failed ? `${ok} approved, ${failed} couldn't be updated.` : `${ok} request${ok === 1 ? "" : "s"} approved.`,
            failed ? "warning" : "success",
        );
        if (failed) void load();
    };

    // ---------- render ----------
    const loading = attendance === null || joins === null;
    const TABS = [
        { key: "attendance", label: "Attendance", n: pendingAttendance.length },
        { key: "joins", label: "Course joins", n: (joins || []).length },
    ];

    return (
        <FacultyShell active="requests" userName={profile?.name}>
            <header className={ui.pageHead}>
                <div>
                    <p className={ui.eyebrow}>Inbox</p>
                    <h1 className={ui.title}>Requests</h1>
                    <p className={ui.subtitle}>
                        {loading
                            ? "Loading…"
                            : pendingAttendance.length + (joins || []).length === 0
                                ? "You're all caught up."
                                : `${pendingAttendance.length + joins.length} waiting for you`}
                    </p>
                </div>
            </header>

            {loadError && !attendance ? (
                <div className={dash.errorCard} role="alert">
                    <i className="bx bx-wifi-off" aria-hidden="true" />
                    <h2>Requests unavailable</h2>
                    <p>{loadError}</p>
                    <button type="button" className={dash.primaryBtn} onClick={() => void load()}>
                        Try again
                    </button>
                </div>
            ) : loading ? (
                <div className={ui.skeletonStack} aria-busy="true" aria-label="Loading requests">
                    {[0, 1, 2].map((i) => (
                        <div key={i} className={ui.skeleton} style={{ height: 76 }} />
                    ))}
                </div>
            ) : (
                <>
                    <div className={ui.tabs} role="tablist" aria-label="Request type">
                        {TABS.map((t) => (
                            <button
                                key={t.key}
                                type="button"
                                role="tab"
                                aria-selected={tab === t.key}
                                className={`${ui.tab} ${tab === t.key ? ui.tabOn : ""}`}
                                onClick={() => setParam("tab", t.key, "")}
                            >
                                {t.label}
                                {t.n > 0 && <span className={ui.tabBadge}>{t.n}</span>}
                            </button>
                        ))}
                    </div>

                    <div className={ui.toolbar}>
                        {courseOptions.length > 1 && (
                            <select
                                className={ui.select}
                                value={courseFilter}
                                onChange={(e) => setParam("course", e.target.value, "all")}
                                aria-label="Course"
                            >
                                <option value="all">All courses</option>
                                {courseOptions.map(([id, code]) => (
                                    <option key={id} value={id}>
                                        {code}
                                    </option>
                                ))}
                            </select>
                        )}
                        {tab === "attendance" && (
                            <div className={ui.segments} role="tablist" aria-label="Show">
                                {[
                                    { key: "waiting", label: "Waiting", n: pendingAttendance.filter((r) => inCourse(r.course_id)).length },
                                    { key: "answered", label: "Answered" },
                                ].map((s) => (
                                    <button
                                        key={s.key}
                                        type="button"
                                        role="tab"
                                        aria-selected={view === s.key}
                                        className={`${ui.segment} ${view === s.key ? ui.segmentOn : ""}`}
                                        onClick={() => setParam("view", s.key, "waiting")}
                                    >
                                        {s.label}
                                        {s.n !== undefined && <span className={ui.segmentCount}>{s.n}</span>}
                                    </button>
                                ))}
                            </div>
                        )}
                        {tab === "attendance" && view === "waiting" && attendanceList.length > 1 && (
                            <button
                                type="button"
                                className={dash.ghostBtn}
                                onClick={() => setBulk({ kind: "attendance", items: attendanceList })}
                            >
                                <i className="bx bx-check-double" aria-hidden="true" />
                                Mark all present
                            </button>
                        )}
                        {tab === "joins" && joinList.length > 1 && (
                            <button type="button" className={dash.ghostBtn} onClick={() => setBulk({ kind: "joins", items: joinList })}>
                                <i className="bx bx-check-double" aria-hidden="true" />
                                Approve all
                            </button>
                        )}
                    </div>

                    {/* ===== Attendance requests ===== */}
                    {tab === "attendance" &&
                        (attendanceList.length === 0 ? (
                            <div className={dash.empty}>
                                <i className="bx bx-check-circle" aria-hidden="true" />
                                <strong>{view === "answered" ? "Nothing answered yet" : "No attendance requests"}</strong>
                                <p>
                                    When a student who was marked absent says they were in class, it shows up here with their message.
                                </p>
                            </div>
                        ) : (
                            <ul className={dash.list}>
                                {attendanceList.map((r) => {
                                    const busy = busyId === `a${r.id}`;
                                    return (
                                        <li key={r.id} className={dash.requestRow}>
                                            <Avatar className={ui.avatar} name={r.student_name} photo={r.student_photo_url} />
                                            <div className={dash.rowText}>
                                                <strong>{r.student_name}</strong>
                                                <span>
                                                    {[r.student_roll_no, r.course_code].filter(Boolean).join(" · ")} ·{" "}
                                                    <Link to={`/faculty/sessions/${r.session_id}`} className={ui.inlineLink}>
                                                        class of {dayLabel(r.session_started_at).toLowerCase()}, {timeLabel(r.session_started_at)}
                                                    </Link>
                                                </span>
                                                <span className={ui.reason}>“{r.reason}”</span>
                                            </div>
                                            {r.status === "pending" ? (
                                                <div className={dash.rowActions}>
                                                    <button
                                                        type="button"
                                                        className={dash.ghostBtn}
                                                        disabled={busy}
                                                        onClick={() => answerAttendance(r, "reject")}
                                                    >
                                                        Decline
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={dash.smallPrimary}
                                                        disabled={busy}
                                                        onClick={() => answerAttendance(r, "approve")}
                                                    >
                                                        Mark present
                                                    </button>
                                                </div>
                                            ) : (
                                                <span className={`${ui.chip} ${r.status === "approved" ? ui.chipAccent : ui.chipDanger}`}>
                                                    {r.status === "approved" ? "Marked present" : "Declined"}
                                                </span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        ))}

                    {/* ===== Course join requests ===== */}
                    {tab === "joins" &&
                        (joinList.length === 0 ? (
                            <div className={dash.empty}>
                                <i className="bx bx-check-circle" aria-hidden="true" />
                                <strong>No one waiting to join</strong>
                                <p>Students find your courses in their catalog and ask to join. You approve them here.</p>
                            </div>
                        ) : (
                            <ul className={dash.list}>
                                {joinList.map((p) => {
                                    const busy = busyId === `j${p.pendingId}`;
                                    return (
                                        <li key={p.pendingId} className={dash.requestRow}>
                                            <Avatar className={ui.avatar} name={p.student?.name} photo={p.student?.passportPhotoUrl} />
                                            <div className={dash.rowText}>
                                                <strong>{p.student?.name}</strong>
                                                <span>
                                                    {[p.student?.rollNo, `wants to join ${p.course?.courseCode}`].filter(Boolean).join(" · ")}
                                                </span>
                                                {p.createdAt && <span>Asked {dayLabel(p.createdAt).toLowerCase()}</span>}
                                            </div>
                                            <div className={dash.rowActions}>
                                                <button
                                                    type="button"
                                                    className={dash.ghostBtn}
                                                    disabled={busy}
                                                    onClick={() => answerJoin(p, "reject")}
                                                >
                                                    Decline
                                                </button>
                                                <button
                                                    type="button"
                                                    className={dash.smallPrimary}
                                                    disabled={busy}
                                                    onClick={() => answerJoin(p, "approve")}
                                                >
                                                    Approve
                                                </button>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        ))}
                </>
            )}

            {bulk && (
                <ConfirmDialog
                    title={bulk.kind === "attendance" ? `Mark ${bulk.items.length} students present?` : `Approve ${bulk.items.length} students?`}
                    confirmLabel={bulk.kind === "attendance" ? "Mark all present" : "Approve all"}
                    danger={false}
                    busy={bulkBusy}
                    onConfirm={runBulk}
                    onClose={() => setBulk(null)}
                >
                    <p>
                        {bulk.kind === "attendance"
                            ? "Every request in this list is accepted and those students count as present for that class."
                            : "Every student in this list joins the course they asked for."}
                    </p>
                </ConfirmDialog>
            )}

            <Toasts toasts={toasts} onRemove={removeToast} />
        </FacultyShell>
    );
};

export default FacultyRequests;