import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import AdminShell from "../../components/admin/AdminShell";
import { PERIODS, downloadCsv, periodRange, prettyDate, printReport } from "../Faculty/facultyKit";
import { adminApi, apiMessage } from "./adminKit";

import dash from "../Faculty/InClassFaculty.module.css";
import ui from "../Faculty/FacultyPages.module.css";
import styles from "./AdminPages.module.css";

const LOW_PAGE = 100;

const Meter = ({ pct, threshold }) =>
    pct === null || pct === undefined ? (
        <span className={styles.reportPct}>–</span>
    ) : (
        <span className={styles.reportPctWrap}>
            <span className={`${dash.meter} ${pct < threshold ? dash.meterLow : ""}`} aria-hidden="true">
                <span style={{ width: `${Math.min(100, pct)}%` }} />
            </span>
            <span className={`${styles.reportPct} ${pct < threshold ? styles.reportLow : ""}`}>{pct}%</span>
        </span>
    );

// Attendance across the institution: by department, by course, and every
// student below the minimum. Printable and exportable for the office.
const AdminReports = () => {
    const [params, setParams] = useSearchParams();
    const period = params.get("period") || "30";
    const college = params.get("college") || "";
    const [custom, setCustom] = useState({ from: params.get("from") || "", to: params.get("to") || "" });

    const [me, setMe] = useState(null);
    const [colleges, setColleges] = useState([]);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [lowQuery, setLowQuery] = useState("");
    const [lowShown, setLowShown] = useState(LOW_PAGE);
    const [attempt, setAttempt] = useState(0);

    const range = useMemo(() => (period === "custom" ? custom : periodRange(period)), [period, custom]);

    const setParam = (key, value) => {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true });
    };

    useEffect(() => {
        adminApi
            .get("/inclass/admin/me")
            .then(({ data: d }) => {
                setMe(d.admin);
                if (d.admin?.superAdmin) {
                    adminApi
                        .get("/inclass/admin/colleges")
                        .then(({ data: c }) => setColleges(c.colleges || []))
                        .catch(() => { });
                }
            })
            .catch(() => { });
    }, []);

    useEffect(() => {
        let alive = true;
        setLoading(true);
        setError("");
        adminApi
            .get("/inclass/admin/reports", {
                params: { from: range.from || undefined, to: range.to || undefined, college: college || undefined },
            })
            .then(({ data: d }) => {
                if (!alive) return;
                setData(d);
                setLowShown(LOW_PAGE);
            })
            .catch((err) => alive && setError(apiMessage(err, "We couldn't build the report.")))
            .finally(() => alive && setLoading(false));
        return () => {
            alive = false;
        };
    }, [range.from, range.to, college, attempt]);

    const threshold = data?.threshold || 75;
    const summary = useMemo(() => {
        if (!data) return null;
        const held = data.departments.reduce((n, d) => n + (d.marks || 0), 0);
        const attended = data.departments.reduce((n, d) => n + (d.attended || 0), 0);
        return {
            classes: data.courses.reduce((n, c) => n + (c.classes || 0), 0),
            students: data.departments.reduce((n, d) => n + (d.students || 0), 0),
            low: data.departments.reduce((n, d) => n + (d.low_students || 0), 0),
            pct: held ? Math.round((attended / held) * 100) : null,
        };
    }, [data]);

    const lowRows = useMemo(() => {
        const q = lowQuery.trim().toLowerCase();
        if (!data) return [];
        if (!q) return data.low;
        return data.low.filter((r) =>
            [r.name, r.roll_no, r.email, r.code, r.title, r.department].filter(Boolean).some((v) => String(v).toLowerCase().includes(q)),
        );
    }, [data, lowQuery]);

    const collegeName = me?.superAdmin
        ? colleges.find((c) => String(c.id) === college)?.name || "All institutions"
        : me?.college?.name || "Your institution";
    const periodText =
        range.from || range.to
            ? `${range.from ? prettyDate(range.from) : "First class"} – ${range.to ? prettyDate(range.to) : "today"}`
            : "All classes";
    const fileStamp = `${range.from || "start"}-to-${range.to || "today"}`;

    const exportLow = () =>
        downloadCsv(`below-${threshold}-${fileStamp}.csv`, [
            [`${collegeName} · students below ${threshold}% · ${periodText}`],
            [],
            ["Roll no", "Name", "Email", "Department", "Course code", "Course", "Attended", "Classes", "Attendance %"],
            ...data.low.map((r) => [r.roll_no || "", r.name, r.email || "", r.department || "", r.code || "", r.title, r.attended, r.held, r.pct]),
        ]);

    const exportSummary = () =>
        downloadCsv(`attendance-summary-${fileStamp}.csv`, [
            [`${collegeName} · attendance · ${periodText}`],
            [],
            ["By department"],
            ["Department", "Students", "Attendance %", `Below ${threshold}%`],
            ...data.departments.map((d) => [d.name, d.students, d.pct ?? "", d.low_students]),
            [],
            ["By course"],
            ["Code", "Course", "Faculty", "Classes", "Students", "Attendance %", `Below ${threshold}%`],
            ...data.courses.map((c) => [c.code || "", c.title, c.faculty || "", c.classes, c.students, c.pct ?? "", c.low_students]),
        ]);

    const print = () => {
        const tone = (pct) => (pct === null ? "–" : { text: `${pct}%`, tone: pct < threshold ? "bad" : "" });
        printReport({
            title: `Attendance report · ${collegeName}`,
            subtitle: `${periodText} · ${summary.classes} classes · ${summary.students} students${summary.pct === null ? "" : ` · average ${summary.pct}%`}`,
            sections: [
                {
                    heading: "By department",
                    head: ["Department", "Students", "Attendance", `Below ${threshold}%`],
                    rows: data.departments.map((d) => [d.name, String(d.students), tone(d.pct), String(d.low_students)]),
                },
                {
                    heading: "By course",
                    head: ["Course", "Faculty", "Classes", "Students", "Attendance", `Below ${threshold}%`],
                    rows: data.courses.map((c) => [
                        `${c.code ? `${c.code} ` : ""}${c.title}`,
                        c.faculty || "",
                        String(c.classes),
                        String(c.students),
                        tone(c.pct),
                        String(c.low_students),
                    ]),
                },
                {
                    heading: `Students below ${threshold}% (${data.low.length})`,
                    note: "One line per student and course. Present, late and excused count as attended.",
                    head: ["Roll no", "Name", "Department", "Course", "Attended", "Attendance"],
                    rows: data.low.map((r) => [
                        r.roll_no || "–",
                        r.name,
                        r.department || "",
                        r.code || r.title,
                        `${r.attended} of ${r.held}`,
                        { text: `${r.pct}%`, tone: "bad" },
                    ]),
                },
            ],
        });
    };

    const empty = data && data.courses.length === 0;

    return (
        <AdminShell active="reports" userName={me?.name}>
            <header className={ui.pageHead}>
                <div>
                    <p className={ui.eyebrow}>{collegeName}</p>
                    <h1 className={ui.title}>Attendance report</h1>
                    <p className={ui.subtitle}>
                        How each department and course is doing, and who is below {threshold}%. Present, late and excused count as attended.
                    </p>
                </div>
                <div className={ui.headActions}>
                    <Link to="/admin/activity" className={dash.ghostBtn} style={{ textDecoration: "none" }}>
                        <i className="bx bx-list-ul" aria-hidden="true" />
                        Activity log
                    </Link>
                </div>
            </header>

            <div className={ui.toolbar}>
                <select className={ui.select} value={period} onChange={(e) => setParam("period", e.target.value)} aria-label="Period">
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
                            value={custom.from}
                            max={custom.to || undefined}
                            onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))}
                            aria-label="From date"
                            style={{ paddingRight: 14, backgroundImage: "none" }}
                        />
                        <input
                            type="date"
                            className={ui.select}
                            value={custom.to}
                            min={custom.from || undefined}
                            onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))}
                            aria-label="To date"
                            style={{ paddingRight: 14, backgroundImage: "none" }}
                        />
                    </>
                )}
                {me?.superAdmin && colleges.length > 0 && (
                    <select className={ui.select} value={college} onChange={(e) => setParam("college", e.target.value)} aria-label="Institution">
                        <option value="">All institutions</option>
                        {colleges.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                            </option>
                        ))}
                    </select>
                )}
                {loading && data && (
                    <span className={ui.note} style={{ margin: 0, alignSelf: "center" }} role="status">
                        Updating…
                    </span>
                )}
                <span style={{ flex: 1 }} />
                <button type="button" className={dash.ghostBtn} onClick={exportSummary} disabled={!data || empty}>
                    <i className="bx bx-download" aria-hidden="true" />
                    Summary CSV
                </button>
                <button type="button" className={dash.ghostBtn} onClick={print} disabled={!data || empty}>
                    <i className="bx bx-printer" aria-hidden="true" />
                    Print / PDF
                </button>
            </div>

            {error && !data ? (
                <div className={dash.errorCard} role="alert">
                    <i className="bx bx-wifi-off" aria-hidden="true" />
                    <h2>Report unavailable</h2>
                    <p>{error}</p>
                    <button type="button" className={dash.primaryBtn} onClick={() => setAttempt((n) => n + 1)}>
                        Try again
                    </button>
                </div>
            ) : !data ? (
                <div className={ui.skeleton} style={{ height: 360 }} aria-busy="true" aria-label="Building the report" />
            ) : empty ? (
                <div className={dash.empty}>
                    <i className="bx bx-bar-chart-alt-2" aria-hidden="true" />
                    <strong>No classes in this period</strong>
                    <p>Pick a longer period, or check back once faculty have taken attendance.</p>
                </div>
            ) : (
                <div style={loading ? { opacity: 0.6 } : undefined}>
                    <div className={ui.tiles}>
                        <div className={ui.tile}>
                            <strong>{summary.classes}</strong>
                            <span>Classes held</span>
                        </div>
                        <div className={ui.tile}>
                            <strong>{summary.students}</strong>
                            <span>Students</span>
                        </div>
                        <div className={`${ui.tile} ${summary.pct !== null && summary.pct < threshold ? ui.tileWarn : ""}`}>
                            <strong>{summary.pct === null ? "–" : `${summary.pct}%`}</strong>
                            <span>Average attendance</span>
                        </div>
                        <div className={`${ui.tile} ${summary.low ? ui.tileWarn : ""}`}>
                            <strong>{summary.low}</strong>
                            <span>Students below {threshold}%</span>
                        </div>
                    </div>

                    <div className={styles.columns} style={{ marginTop: 26 }}>
                        <section aria-labelledby="dept-title">
                            <div className={styles.blockHead}>
                                <h2 id="dept-title">By department</h2>
                            </div>
                            <ul className={dash.list}>
                                {data.departments.map((d) => (
                                    <li key={d.name} className={styles.reportRow}>
                                        <span className={dash.rowText}>
                                            <strong>{d.name}</strong>
                                            <span>
                                                {d.students} student{d.students === 1 ? "" : "s"}
                                                {d.low_students ? ` · ${d.low_students} below ${threshold}%` : ""}
                                            </span>
                                        </span>
                                        <Meter pct={d.pct} threshold={threshold} />
                                    </li>
                                ))}
                            </ul>
                        </section>

                        <section aria-labelledby="course-title">
                            <div className={styles.blockHead}>
                                <h2 id="course-title">By course ({data.courses.length})</h2>
                            </div>
                            <ul className={dash.list}>
                                {data.courses.map((c) => (
                                    <li key={c.id} className={styles.reportRow}>
                                        <span className={dash.rowText}>
                                            <strong>
                                                {c.code && <span className={ui.chip}>{c.code}</span>} {c.title}
                                            </strong>
                                            <span>
                                                {[c.faculty, `${c.classes} class${c.classes === 1 ? "" : "es"}`, `${c.students} students`]
                                                    .filter(Boolean)
                                                    .join(" · ")}
                                                {c.low_students ? ` · ${c.low_students} below` : ""}
                                            </span>
                                        </span>
                                        <Meter pct={c.pct} threshold={threshold} />
                                    </li>
                                ))}
                            </ul>
                        </section>
                    </div>

                    <section aria-labelledby="low-title" className={styles.block} style={{ marginTop: 30 }}>
                        <div className={styles.blockHead}>
                            <h2 id="low-title">
                                Below {threshold}% ({data.low.length})
                            </h2>
                        </div>
                        {data.low.length === 0 ? (
                            <div className={dash.empty}>
                                <i className="bx bx-check-circle" aria-hidden="true" />
                                <strong>Everyone is at {threshold}% or above</strong>
                            </div>
                        ) : (
                            <>
                                <div className={ui.toolbar}>
                                    <label className={ui.search}>
                                        <i className="bx bx-search" aria-hidden="true" />
                                        <input
                                            type="search"
                                            value={lowQuery}
                                            onChange={(e) => {
                                                setLowQuery(e.target.value);
                                                setLowShown(LOW_PAGE);
                                            }}
                                            placeholder="Name, roll no, course or department"
                                            aria-label="Search students below the minimum"
                                        />
                                    </label>
                                    <button type="button" className={dash.ghostBtn} onClick={exportLow}>
                                        <i className="bx bx-download" aria-hidden="true" />
                                        This list (CSV)
                                    </button>
                                </div>
                                {lowRows.length === 0 ? (
                                    <div className={dash.empty}>
                                        <p>No students match.</p>
                                    </div>
                                ) : (
                                    <ul className={dash.list}>
                                        {lowRows.slice(0, lowShown).map((r) => (
                                            <li key={`${r.student_id}-${r.code}-${r.title}`}>
                                                <Link
                                                    to={`/admin/people/${r.student_id}`}
                                                    className={styles.reportRow}
                                                    style={{ color: "inherit", textDecoration: "none" }}
                                                >
                                                    <span className={dash.rowText}>
                                                        <strong>
                                                            {r.name}
                                                            {r.roll_no ? <span className={styles.reportMuted}> · {r.roll_no}</span> : null}
                                                        </strong>
                                                        <span>
                                                            {[r.code || r.title, r.department, `${r.attended} of ${r.held} classes`].filter(Boolean).join(" · ")}
                                                        </span>
                                                    </span>
                                                    <Meter pct={r.pct} threshold={threshold} />
                                                </Link>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                {lowRows.length > lowShown && (
                                    <div className={ui.moreRow}>
                                        <button type="button" className={dash.ghostBtn} onClick={() => setLowShown((n) => n + LOW_PAGE)}>
                                            Show {Math.min(LOW_PAGE, lowRows.length - lowShown)} more
                                        </button>
                                    </div>
                                )}
                                {data.low.length >= 2000 && (
                                    <p className={ui.note}>
                                        <i className="bx bx-info-circle" aria-hidden="true" />
                                        Showing the first 2,000. Pick a shorter period or one institution to see the rest.
                                    </p>
                                )}
                            </>
                        )}
                    </section>
                </div>
            )}
        </AdminShell>
    );
};

export default AdminReports;