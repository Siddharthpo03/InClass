import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import AdminShell from "../../components/admin/AdminShell";
import { StudentToasts as Toasts } from "../../components/student/StudentShell";
import { Avatar, ConfirmDialog, useToasts } from "../Faculty/facultyKit";
import { adminApi, apiMessage, actionText, whenLabel } from "./adminKit";

import dash from "../Faculty/InClassFaculty.module.css";
import ui from "../Faculty/FacultyPages.module.css";
import styles from "./AdminPages.module.css";

const ACTIONS = {
    disable: {
        title: (n) => `Disable ${n}?`,
        body: "They're signed out at once and can't sign in until you enable the account again. Nothing is deleted.",
        confirm: "Disable account",
        danger: true,
    },
    enable: {
        title: (n) => `Enable ${n}?`,
        body: "They can sign in again with their password.",
        confirm: "Enable account",
        danger: false,
    },
    signout: {
        title: (n) => `Sign ${n} out everywhere?`,
        body: "Every phone and computer they're signed in on is signed out. Use this if a device was lost or shared.",
        confirm: "Sign out everywhere",
        danger: false,
    },
    face: {
        title: (n) => `Reset ${n}'s face?`,
        body: "Their stored face is deleted and they're signed out. Next time they sign in they take new photos, like at signup. Use this when someone's appearance changed a lot, or the wrong face was saved.",
        confirm: "Reset face",
        danger: true,
    },
};

// One person: details, courses, recent sign-ins, history, admin actions.
const AdminPerson = () => {
    const { userId } = useParams();
    const { toasts, showToast, removeToast } = useToasts();
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [confirm, setConfirm] = useState(null);
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        setError("");
        try {
            const { data: d } = await adminApi.get(`/inclass/admin/users/${userId}`);
            setData(d);
        } catch (err) {
            setError(
                err.response?.status === 404
                    ? "This person doesn't exist or isn't in your institution."
                    : apiMessage(err, "We couldn't load this person."),
            );
        }
    }, [userId]);

    useEffect(() => {
        void load();
    }, [load]);

    const run = async () => {
        setBusy(true);
        try {
            const path = {
                disable: ["status", { active: false, reason }],
                enable: ["status", { active: true }],
                signout: ["sign-out", {}],
                face: ["reset-face", { reason }],
            }[confirm];
            const { data: d } = await adminApi.post(`/inclass/admin/users/${userId}/${path[0]}`, path[1]);
            showToast(d.message || "Done.", "success");
            setConfirm(null);
            setReason("");
            await load();
        } catch (err) {
            showToast(apiMessage(err, "That didn't work. Try again."), "error");
        } finally {
            setBusy(false);
        }
    };

    if (error && !data) {
        return (
            <AdminShell active="people">
                <Link to="/admin/people" className={ui.backLink}>
                    <i className="bx bx-chevron-left" aria-hidden="true" />
                    People
                </Link>
                <div className={dash.errorCard} role="alert">
                    <i className="bx bx-error-circle" aria-hidden="true" />
                    <h2>Person unavailable</h2>
                    <p>{error}</p>
                </div>
            </AdminShell>
        );
    }

    if (!data) {
        return (
            <AdminShell active="people">
                <div className={ui.skeletonStack} aria-busy="true" aria-label="Loading">
                    <div className={ui.skeleton} style={{ height: 110 }} />
                    <div className={ui.skeleton} style={{ height: 260 }} />
                </div>
            </AdminShell>
        );
    }

    const u = data.user;
    const roleLabel = { student: "Student", faculty: "Faculty", admin: "Admin" }[u.role];
    const action = confirm ? ACTIONS[confirm] : null;

    return (
        <AdminShell active="people">
            <Link to={`/admin/people?role=${u.role}`} className={ui.backLink}>
                <i className="bx bx-chevron-left" aria-hidden="true" />
                People
            </Link>

            <header className={ui.pageHead}>
                <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
                    <Avatar className={`${ui.avatar} ${styles.big}`} name={u.name} photo={u.passport_photo_url} />
                    <div>
                        <div className={ui.chips} style={{ marginBottom: 6 }}>
                            <span className={`${ui.chip} ${ui.chipAccent}`}>{roleLabel}</span>
                            {!u.is_active && <span className={`${ui.chip} ${ui.chipDanger}`}>Disabled</span>}
                            {u.role !== "admin" && !u.face_enrolled && <span className={`${ui.chip} ${ui.chipWarn}`}>No face set up</span>}
                            {u.role === "faculty" && u.approval_status !== "approved" && (
                                <span className={`${ui.chip} ${ui.chipWarn}`}>
                                    {u.approval_status === "pending" ? "Waiting for approval" : "Rejected"}
                                </span>
                            )}
                        </div>
                        <h1 className={ui.title}>{u.name}</h1>
                        <p className={ui.subtitle}>{u.email}</p>
                    </div>
                </div>
            </header>

            <div className={styles.detailGrid}>
                <div style={{ display: "grid", gap: 18 }}>
                    <section className={styles.card} aria-labelledby="details-title">
                        <h2 id="details-title">Details</h2>
                        <dl className={styles.facts}>
                            {u.role === "student" && (
                                <>
                                    <dt>Roll no</dt>
                                    <dd>{u.roll_no || "–"}</dd>
                                    <dt>Section / semester</dt>
                                    <dd>{[u.section && `Section ${u.section}`, u.semester && `Semester ${u.semester}`].filter(Boolean).join(" · ") || "–"}</dd>
                                </>
                            )}
                            {u.role === "faculty" && (
                                <>
                                    <dt>Employee ID</dt>
                                    <dd>{u.employee_id || "–"}</dd>
                                    <dt>Designation</dt>
                                    <dd>{u.designation || "–"}</dd>
                                </>
                            )}
                            <dt>Institution</dt>
                            <dd>{u.college || (u.role === "admin" ? "Every institution" : "–")}</dd>
                            {u.role !== "admin" && (
                                <>
                                    <dt>Department</dt>
                                    <dd>{u.department || "–"}</dd>
                                </>
                            )}
                            <dt>Phone</dt>
                            <dd>{u.mobile_number ? `${u.country_code || ""} ${u.mobile_number}` : "–"}</dd>
                            <dt>Joined</dt>
                            <dd>{new Date(u.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</dd>
                            <dt>Password changed</dt>
                            <dd>{u.password_changed_at ? whenLabel(u.password_changed_at) : "Never"}</dd>
                        </dl>
                    </section>

                    <section className={styles.card} aria-labelledby="actions-title">
                        <h2 id="actions-title">Account</h2>
                        <div className={styles.actions}>
                            {u.is_active ? (
                                <button type="button" className={dash.ghostBtn} onClick={() => setConfirm("disable")}>
                                    <i className="bx bx-block" aria-hidden="true" />
                                    Disable
                                </button>
                            ) : (
                                <button type="button" className={dash.primaryBtn} onClick={() => setConfirm("enable")}>
                                    <i className="bx bx-check-circle" aria-hidden="true" />
                                    Enable
                                </button>
                            )}
                            <button type="button" className={dash.ghostBtn} onClick={() => setConfirm("signout")} disabled={!u.is_active}>
                                <i className="bx bx-log-out" aria-hidden="true" />
                                Sign out everywhere
                            </button>
                            {u.role !== "admin" && (
                                <button type="button" className={dash.ghostBtn} onClick={() => setConfirm("face")} disabled={!u.face_enrolled}>
                                    <i className="bx bx-face" aria-hidden="true" />
                                    Reset face
                                </button>
                            )}
                        </div>
                        <p className={styles.actionNote}>
                            Forgot their password? They can reset it themselves with “Forgot password” on the sign-in page.
                        </p>
                    </section>
                </div>

                <div style={{ display: "grid", gap: 18 }}>
                    {u.role !== "admin" && (
                        <section className={styles.card} aria-labelledby="courses-title">
                            <h2 id="courses-title">{u.role === "student" ? "Courses" : "Teaching"}</h2>
                            {data.courses.length === 0 ? (
                                <p className={styles.actionNote} style={{ margin: 0 }}>
                                    {u.role === "student" ? "Not in any course yet." : "No courses yet."}
                                </p>
                            ) : (
                                <ul className={styles.miniList}>
                                    {data.courses.map((c) => (
                                        <li key={c.id}>
                                            <span>
                                                <strong>{c.code}</strong> {c.title}
                                                <small>
                                                    {u.role === "student"
                                                        ? c.status === "approved"
                                                            ? `${c.attended}/${c.held} classes`
                                                            : c.status === "pending"
                                                                ? "Waiting for approval"
                                                                : "Declined / removed"
                                                        : `${c.students} students · ${c.held} classes${c.is_active ? "" : " · archived"}`}
                                                </small>
                                            </span>
                                            {u.role === "student" && c.status === "approved" && (
                                                <strong style={{ color: c.percentage !== null && c.percentage < 75 ? "var(--warn)" : undefined }}>
                                                    {c.percentage === null ? "–" : `${c.percentage}%`}
                                                </strong>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    )}

                    <section className={styles.card} aria-labelledby="signins-title">
                        <h2 id="signins-title">Recent sign-ins</h2>
                        {data.signIns.length === 0 ? (
                            <p className={styles.actionNote} style={{ margin: 0 }}>
                                No sign-ins recorded yet.
                            </p>
                        ) : (
                            <ul className={styles.miniList}>
                                {data.signIns.map((s, i) => (
                                    <li key={i}>
                                        <span>
                                            <strong>{s.device}</strong>
                                            <small>
                                                {s.ip_address}
                                                {s.new_device ? " · new device" : ""}
                                                {s.method === "device_code" ? " · confirmed by email code" : ""}
                                            </small>
                                        </span>
                                        <small>{whenLabel(s.created_at)}</small>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    <section className={styles.card} aria-labelledby="history-title">
                        <h2 id="history-title">History</h2>
                        {data.history.length === 0 ? (
                            <p className={styles.actionNote} style={{ margin: 0 }}>
                                Nothing yet.
                            </p>
                        ) : (
                            <ul className={styles.miniList}>
                                {data.history.map((h, i) => (
                                    <li key={i}>
                                        <span>
                                            <strong>
                                                {h.actor_name && h.actor_name !== u.name ? `${h.actor_name} ` : ""}
                                                {actionText(h.action)}
                                            </strong>
                                            {h.metadata?.reason && <small>“{h.metadata.reason}”</small>}
                                        </span>
                                        <small>{whenLabel(h.created_at)}</small>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            </div>

            {action && (
                <ConfirmDialog
                    title={action.title(u.name)}
                    confirmLabel={action.confirm}
                    danger={action.danger}
                    busy={busy}
                    onConfirm={run}
                    onClose={() => {
                        setConfirm(null);
                        setReason("");
                    }}
                >
                    <p>{action.body}</p>
                    {(confirm === "disable" || confirm === "face") && (
                        <label className={ui.field}>
                            <span>Reason (saved in the activity log)</span>
                            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Optional" />
                        </label>
                    )}
                </ConfirmDialog>
            )}

            <Toasts toasts={toasts} onRemove={removeToast} />
        </AdminShell>
    );
};

export default AdminPerson;