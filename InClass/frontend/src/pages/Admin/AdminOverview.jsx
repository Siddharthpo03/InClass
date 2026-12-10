import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import AdminShell from "../../components/admin/AdminShell";
import { adminApi, apiMessage, activitySentence, whenLabel } from "./adminKit";

import dash from "../Faculty/InClassFaculty.module.css";
import ui from "../Faculty/FacultyPages.module.css";
import styles from "./AdminPages.module.css";

const LOW = 75;

// Admin home: what needs attention, how attendance is going, what changed.
const AdminOverview = () => {
    const [me, setMe] = useState(null);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        setError("");
        try {
            const [dashRes, meRes] = await Promise.all([
                adminApi.get("/inclass/admin/dashboard"),
                adminApi.get("/inclass/admin/me").catch(() => ({ data: null })),
            ]);
            setData(dashRes.data);
            setMe(meRes.data?.admin || null);
        } catch (err) {
            setError(apiMessage(err, "We couldn't load the overview."));
        }
    }, []);

    useEffect(() => {
        void load();
        const id = setInterval(load, 60000);
        return () => clearInterval(id);
    }, [load]);

    const s = data?.stats;
    const trend = data?.trend || [];
    const maxSessions = Math.max(1, ...trend.map((d) => d.sessions));
    const withTurnout = trend.filter((d) => d.turnout !== null);
    const avgTurnout = withTurnout.length
        ? Math.round(withTurnout.reduce((n, d) => n + d.present, 0) / Math.max(1, withTurnout.reduce((n, d) => n + d.marked, 0)) * 100)
        : null;

    return (
        <AdminShell active="overview" userName={me?.name}>
            <header className={ui.pageHead}>
                <div>
                    <p className={ui.eyebrow}>{me ? (me.superAdmin ? "All institutions" : me.college?.name) : "Admin"}</p>
                    <h1 className={ui.title}>Overview</h1>
                    <p className={ui.subtitle}>
                        {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
                    </p>
                </div>
                {me?.superAdmin && (
                    <div className={ui.headActions}>
                        <Link to="/admin/messages" className={dash.ghostBtn} style={{ textDecoration: "none" }}>
                            <i className="bx bx-envelope" aria-hidden="true" />
                            Messages
                        </Link>
                    </div>
                )}
            </header>

            {error && !data ? (
                <div className={dash.errorCard} role="alert">
                    <i className="bx bx-wifi-off" aria-hidden="true" />
                    <h2>Overview unavailable</h2>
                    <p>{error}</p>
                    <button type="button" className={dash.primaryBtn} onClick={() => void load()}>
                        Try again
                    </button>
                </div>
            ) : !data ? (
                <div className={ui.skeletonStack} aria-busy="true" aria-label="Loading overview">
                    <div className={ui.skeleton} style={{ height: 96 }} />
                    <div className={ui.skeleton} style={{ height: 220 }} />
                </div>
            ) : (
                <>
                    <div className={ui.tiles}>
                        <div className={ui.tile}>
                            <strong>{s.students}</strong>
                            <span>Students</span>
                        </div>
                        <div className={ui.tile}>
                            <strong>{s.faculty}</strong>
                            <span>Faculty</span>
                        </div>
                        <div className={ui.tile}>
                            <strong>{s.courses}</strong>
                            <span>Active courses</span>
                        </div>
                        <div className={ui.tile}>
                            <strong>
                                {s.sessions_today}
                                {s.live_sessions > 0 && <small> · {s.live_sessions} live</small>}
                            </strong>
                            <span>Classes today</span>
                        </div>
                    </div>

                    {(s.pending_faculty > 0 || s.disabled > 0) && (
                        <ul className={dash.list} style={{ marginBottom: 22 }}>
                            {s.pending_faculty > 0 && (
                                <li>
                                    <Link to="/admin/approvals" className={ui.inboxRow}>
                                        <span className={ui.inboxIcon}>
                                            <i className="bx bx-user-check" aria-hidden="true" />
                                        </span>
                                        <span className={dash.rowText}>
                                            <strong>
                                                {s.pending_faculty} faculty account{s.pending_faculty === 1 ? "" : "s"} waiting for approval
                                            </strong>
                                            <small>They can't sign in until you approve them.</small>
                                        </span>
                                        <i className={`bx bx-chevron-right ${dash.chevron}`} aria-hidden="true" />
                                    </Link>
                                </li>
                            )}
                            {s.disabled > 0 && (
                                <li>
                                    <Link to="/admin/people?status=disabled" className={ui.inboxRow}>
                                        <span className={ui.inboxIcon}>
                                            <i className="bx bx-block" aria-hidden="true" />
                                        </span>
                                        <span className={dash.rowText}>
                                            <strong>
                                                {s.disabled} disabled account{s.disabled === 1 ? "" : "s"}
                                            </strong>
                                            <small>Can't sign in until enabled again.</small>
                                        </span>
                                        <i className={`bx bx-chevron-right ${dash.chevron}`} aria-hidden="true" />
                                    </Link>
                                </li>
                            )}
                        </ul>
                    )}

                    <div className={styles.columns}>
                        <section className={styles.chartCard} aria-labelledby="trend-title">
                            <div className={styles.chartHead}>
                                <h2 id="trend-title">Last 14 days</h2>
                                <span>
                                    {avgTurnout === null
                                        ? "No classes yet"
                                        : `${trend.reduce((n, d) => n + d.sessions, 0)} classes · ${avgTurnout}% average attendance`}
                                </span>
                            </div>
                            <div className={styles.bars} role="img" aria-label="Classes held per day, coloured by attendance">
                                {trend.map((d) => (
                                    <div
                                        key={d.day}
                                        className={`${styles.bar} ${!d.sessions ? styles.empty : d.turnout !== null && d.turnout < LOW ? styles.low : ""}`}
                                        title={`${new Date(d.day).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}: ${d.sessions} class${d.sessions === 1 ? "" : "es"}${d.turnout !== null ? `, ${d.turnout}% attendance` : ""}`}
                                    >
                                        <span style={{ height: `${d.sessions ? Math.max(8, (d.sessions / maxSessions) * 100) : 3}%` }} />
                                    </div>
                                ))}
                            </div>
                            <div className={styles.barLabels} aria-hidden="true">
                                {trend.map((d) => (
                                    <span key={d.day}>{new Date(d.day).getDate()}</span>
                                ))}
                            </div>
                            <div className={styles.legend}>
                                <span>
                                    <i style={{ background: "var(--accent)" }} />
                                    Classes held (attendance {LOW}%+)
                                </span>
                                <span>
                                    <i style={{ background: "var(--warn)" }} />
                                    Attendance below {LOW}%
                                </span>
                            </div>
                        </section>

                        <section aria-labelledby="activity-title">
                            <div className={styles.blockHead}>
                                <h2 id="activity-title">Recent activity</h2>
                                <Link to="/admin/activity">See all</Link>
                            </div>
                            {data.activity.length === 0 ? (
                                <div className={dash.empty}>
                                    <p>Approvals, account changes and attendance edits show up here.</p>
                                </div>
                            ) : (
                                <ul className={dash.list}>
                                    {data.activity.map((log) => (
                                        <li key={log.id} className={styles.activityRow}>
                                            <span
                                                className={`${styles.activityDot} ${/disable|reject|reset_face/.test(log.action)
                                                    ? styles.danger
                                                    : /override|sign_out/.test(log.action)
                                                        ? styles.warn
                                                        : ""
                                                    }`}
                                                aria-hidden="true"
                                            />
                                            <span className={styles.activityText}>
                                                <strong>{activitySentence(log)}</strong>
                                                <span>{whenLabel(log.created_at)}</span>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    </div>
                </>
            )}
        </AdminShell>
    );
};

export default AdminOverview;