import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import AdminShell from "../../components/admin/AdminShell";
import { downloadCsv } from "../Faculty/facultyKit";
import { ACTION_FILTERS, adminApi, apiMessage, activitySentence, actionText, whenLabel } from "./adminKit";

import dash from "../Faculty/InClassFaculty.module.css";
import ui from "../Faculty/FacultyPages.module.css";
import styles from "./AdminPages.module.css";

// Who did what, when: approvals, account changes, attendance edits.
const AdminActivity = () => {
    const [params, setParams] = useSearchParams();
    const action = params.get("action") || "";
    const from = params.get("from") || "";
    const to = params.get("to") || "";
    const page = Number(params.get("page")) || 1;
    const q = params.get("q") || "";

    const [query, setQuery] = useState(q);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [exporting, setExporting] = useState(false);

    const setParam = (key, value) => {
        const next = new URLSearchParams(params);
        if (!value || (key === "page" && value === "1")) next.delete(key);
        else next.set(key, value);
        if (key !== "page") next.delete("page");
        setParams(next, { replace: true });
    };

    const filters = { action: action || undefined, from: from || undefined, to: to || undefined, q: q || undefined };

    const load = useCallback(async () => {
        setError("");
        try {
            const { data: d } = await adminApi.get("/inclass/admin/audit", { params: { ...filters, page, limit: 50 } });
            setData(d);
        } catch (err) {
            setError(apiMessage(err, "We couldn't load the activity log."));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [action, from, to, q, page]);

    useEffect(() => {
        void load();
    }, [load]);

    useEffect(() => {
        const id = setTimeout(() => {
            if (query.trim() !== q) setParam("q", query.trim());
        }, 350);
        return () => clearTimeout(id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [query]);

    const exportCsv = async () => {
        setExporting(true);
        try {
            const { data: d } = await adminApi.get("/inclass/admin/audit", { params: { ...filters, page: 1, limit: 5000 } });
            downloadCsv(`activity-${new Date().toISOString().slice(0, 10)}.csv`, [
                ["When", "Who", "Who (email)", "Did", "To", "To (email)", "Details", "Network"],
                ...d.logs.map((l) => [
                    new Date(l.created_at).toLocaleString("en-IN"),
                    l.actor_name || "System",
                    l.actor_email || "",
                    actionText(l.action),
                    l.target_name || l.metadata?.name || "",
                    l.target_email || l.metadata?.email || "",
                    l.metadata?.reason || "",
                    l.ip_address || "",
                ]),
            ]);
        } catch {
            /* the button stays usable */
        } finally {
            setExporting(false);
        }
    };

    const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

    return (
        <AdminShell active="activity">
            <header className={ui.pageHead}>
                <div>
                    <p className={ui.eyebrow}>Audit</p>
                    <h1 className={ui.title}>Activity log</h1>
                    <p className={ui.subtitle}>Every approval, account change and attendance edit, with who did it.</p>
                </div>
            </header>

            <div className={ui.toolbar}>
                <label className={ui.search}>
                    <i className="bx bx-search" aria-hidden="true" />
                    <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Person's name or email"
                        aria-label="Search by person"
                    />
                </label>
                <select className={ui.select} value={action} onChange={(e) => setParam("action", e.target.value)} aria-label="Type">
                    {ACTION_FILTERS.map((f) => (
                        <option key={f.value} value={f.value}>
                            {f.label}
                        </option>
                    ))}
                </select>
                <input
                    type="date"
                    className={ui.select}
                    value={from}
                    max={to || undefined}
                    onChange={(e) => setParam("from", e.target.value)}
                    aria-label="From date"
                    style={{ paddingRight: 14, backgroundImage: "none" }}
                />
                <input
                    type="date"
                    className={ui.select}
                    value={to}
                    min={from || undefined}
                    onChange={(e) => setParam("to", e.target.value)}
                    aria-label="To date"
                    style={{ paddingRight: 14, backgroundImage: "none" }}
                />
                <button type="button" className={dash.ghostBtn} onClick={exportCsv} disabled={!data?.total || exporting}>
                    <i className="bx bx-download" aria-hidden="true" />
                    {exporting ? "Exporting…" : "CSV"}
                </button>
            </div>

            {error && !data ? (
                <div className={dash.errorCard} role="alert">
                    <i className="bx bx-wifi-off" aria-hidden="true" />
                    <h2>Activity unavailable</h2>
                    <p>{error}</p>
                    <button type="button" className={dash.primaryBtn} onClick={() => void load()}>
                        Try again
                    </button>
                </div>
            ) : !data ? (
                <div className={ui.skeleton} style={{ height: 320 }} aria-busy="true" aria-label="Loading activity" />
            ) : data.logs.length === 0 ? (
                <div className={dash.empty}>
                    <i className="bx bx-list-ul" aria-hidden="true" />
                    <strong>Nothing matches</strong>
                </div>
            ) : (
                <>
                    <ul className={dash.list}>
                        {data.logs.map((log) => (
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
                                    <span>
                                        {whenLabel(log.created_at)}
                                        {log.metadata?.reason ? ` · “${log.metadata.reason}”` : ""}
                                        {log.ip_address ? ` · ${log.ip_address}` : ""}
                                    </span>
                                </span>
                            </li>
                        ))}
                    </ul>
                    {pages > 1 && (
                        <div className={styles.pager}>
                            <span>
                                Page {page} of {pages} · {data.total} entries
                            </span>
                            <span style={{ display: "flex", gap: 8 }}>
                                <button type="button" className={dash.ghostBtn} disabled={page <= 1} onClick={() => setParam("page", String(page - 1))}>
                                    Newer
                                </button>
                                <button type="button" className={dash.ghostBtn} disabled={page >= pages} onClick={() => setParam("page", String(page + 1))}>
                                    Older
                                </button>
                            </span>
                        </div>
                    )}
                </>
            )}
        </AdminShell>
    );
};

export default AdminActivity;