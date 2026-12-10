import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import AdminShell from "../../components/admin/AdminShell";
import { StudentToasts as Toasts } from "../../components/student/StudentShell";
import { downloadCsv, useToasts } from "../Faculty/facultyKit";
import { adminApi, apiMessage, whenLabel } from "./adminKit";

import dash from "../Faculty/InClassFaculty.module.css";
import ui from "../Faculty/FacultyPages.module.css";
import styles from "./AdminPages.module.css";

const KINDS = {
    contact: "Contact",
    report: "Issue report",
    support: "Support",
    job: "Job application",
    newsletter: "Newsletter",
};
const STATUSES = [
    { key: "new", label: "New" },
    { key: "read", label: "Read" },
    { key: "done", label: "Done" },
    { key: "all", label: "All" },
];

// Messages people sent from the public site (contact, report an issue,
// support, careers) and newsletter sign-ups.
const AdminMessages = () => {
    const [params, setParams] = useSearchParams();
    const status = params.get("status") || "new";
    const kind = params.get("kind") || "";
    const [query, setQuery] = useState(params.get("q") || "");
    const q = params.get("q") || "";

    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [open, setOpen] = useState(null);
    const [busy, setBusy] = useState(null);
    const { toasts, showToast, removeToast } = useToasts();

    const setParam = (key, value, fallback = "") => {
        const next = new URLSearchParams(params);
        if (!value || value === fallback) next.delete(key);
        else next.set(key, value);
        setParams(next, { replace: true });
    };

    const load = useCallback(async () => {
        setError("");
        try {
            const { data: d } = await adminApi.get("/inclass/admin/messages", {
                params: { status: status === "all" ? undefined : status, kind: kind || undefined, q: q || undefined },
            });
            setData(d);
        } catch (err) {
            setError(apiMessage(err, "We couldn't load the messages."));
        }
    }, [status, kind, q]);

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

    const setStatus = async (message, next) => {
        setBusy(message.id);
        try {
            await adminApi.patch(`/inclass/admin/messages/${message.id}`, { status: next });
            showToast(next === "done" ? "Marked as done." : next === "new" ? "Marked as new." : "Marked as read.", "success");
            await load();
        } catch (err) {
            showToast(apiMessage(err, "Couldn't update."), "error");
        } finally {
            setBusy(null);
        }
    };

    const toggle = (message) => {
        const opening = open !== message.id;
        setOpen(opening ? message.id : null);
        if (opening && message.status === "new" && message.kind !== "newsletter") void setStatus(message, "read");
    };

    const exportSubscribers = async () => {
        try {
            const { data: d } = await adminApi.get("/inclass/admin/messages", { params: { kind: "newsletter" } });
            downloadCsv("newsletter-subscribers.csv", [
                ["Email", "Name", "Signed up"],
                ...d.messages.map((m) => [m.email, m.name || "", new Date(m.created_at).toLocaleString("en-IN")]),
            ]);
        } catch (err) {
            showToast(apiMessage(err, "Couldn't export."), "error");
        }
    };

    const messages = data?.messages || [];

    return (
        <AdminShell active="messages">
            <header className={ui.pageHead}>
                <div>
                    <p className={ui.eyebrow}>Public site</p>
                    <h1 className={ui.title}>Messages</h1>
                    <p className={ui.subtitle}>
                        What people sent from the Contact, Report an issue, Support and Careers pages.
                        {data?.counts ? ` ${data.counts.subscribers} newsletter sign-ups.` : ""}
                    </p>
                </div>
                <div className={ui.headActions}>
                    <button type="button" className={dash.ghostBtn} onClick={exportSubscribers}>
                        <i className="bx bx-download" aria-hidden="true" />
                        Subscribers (CSV)
                    </button>
                </div>
            </header>

            <div className={ui.toolbar}>
                <label className={ui.search}>
                    <i className="bx bx-search" aria-hidden="true" />
                    <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Name, email or words in the message"
                        aria-label="Search messages"
                    />
                </label>
                <select className={ui.select} value={kind} onChange={(e) => setParam("kind", e.target.value)} aria-label="Form">
                    <option value="">Every form</option>
                    {Object.entries(KINDS).map(([key, label]) => (
                        <option key={key} value={key}>
                            {label}
                        </option>
                    ))}
                </select>
                <div className={ui.segments} role="tablist" aria-label="Status">
                    {STATUSES.map((s) => (
                        <button
                            key={s.key}
                            type="button"
                            role="tab"
                            aria-selected={status === s.key}
                            className={`${ui.segment} ${status === s.key ? ui.segmentOn : ""}`}
                            onClick={() => setParam("status", s.key, "new")}
                        >
                            {s.label}
                            {s.key === "new" && data?.counts?.new ? <span className={ui.segmentCount}>{data.counts.new}</span> : null}
                        </button>
                    ))}
                </div>
            </div>

            {error && !data ? (
                <div className={dash.errorCard} role="alert">
                    <i className="bx bx-wifi-off" aria-hidden="true" />
                    <h2>Messages unavailable</h2>
                    <p>{error}</p>
                    <button type="button" className={dash.primaryBtn} onClick={() => void load()}>
                        Try again
                    </button>
                </div>
            ) : !data ? (
                <div className={ui.skeleton} style={{ height: 300 }} aria-busy="true" aria-label="Loading messages" />
            ) : messages.length === 0 ? (
                <div className={dash.empty}>
                    <i className="bx bx-envelope" aria-hidden="true" />
                    <strong>{status === "new" ? "No new messages" : "Nothing here"}</strong>
                    <p>Messages from the site's forms show up here, and are emailed to you if email is set up.</p>
                </div>
            ) : (
                <ul className={dash.list}>
                    {messages.map((m) => (
                        <li key={m.id}>
                            <button
                                type="button"
                                className={styles.reportRow}
                                style={{ width: "100%", textAlign: "left", background: "none", border: 0, cursor: "pointer", color: "inherit", font: "inherit" }}
                                onClick={() => toggle(m)}
                                aria-expanded={open === m.id}
                            >
                                <span className={dash.rowText}>
                                    <strong style={{ fontWeight: m.status === "new" ? 800 : 600 }}>
                                        {m.status === "new" && <span className={styles.newDot} aria-label="New" />}
                                        {m.subject || (m.kind === "newsletter" ? "Newsletter sign-up" : KINDS[m.kind])}
                                    </strong>
                                    <span>
                                        {[KINDS[m.kind], m.name || m.email, whenLabel(m.created_at)].filter(Boolean).join(" · ")}
                                    </span>
                                </span>
                                <i className={`bx ${open === m.id ? "bx-chevron-up" : "bx-chevron-down"}`} aria-hidden="true" />
                            </button>

                            {open === m.id && (
                                <div className={styles.messageBody}>
                                    <dl>
                                        <dt>From</dt>
                                        <dd>
                                            {m.name ? `${m.name} · ` : ""}
                                            <a href={`mailto:${m.email}`} className={ui.inlineLink}>
                                                {m.email}
                                            </a>
                                        </dd>
                                        {m.phone && (
                                            <>
                                                <dt>Phone</dt>
                                                <dd>
                                                    <a href={`tel:${m.phone}`} className={ui.inlineLink}>
                                                        {m.phone}
                                                    </a>
                                                </dd>
                                            </>
                                        )}
                                        {Object.entries(m.details || {}).map(([k, v]) => (
                                            <React.Fragment key={k}>
                                                <dt>{k.replace(/[_-]/g, " ")}</dt>
                                                <dd>{String(v)}</dd>
                                            </React.Fragment>
                                        ))}
                                        <dt>Sent</dt>
                                        <dd>{new Date(m.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</dd>
                                    </dl>
                                    {m.message && <p className={styles.messageText}>{m.message}</p>}
                                    <div className={dash.rowActions} style={{ justifyContent: "flex-end" }}>
                                        {m.kind !== "newsletter" && (
                                            <a
                                                className={dash.ghostBtn}
                                                style={{ textDecoration: "none" }}
                                                href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject || "your message to InClass"}`)}`}
                                            >
                                                <i className="bx bx-reply" aria-hidden="true" />
                                                Reply
                                            </a>
                                        )}
                                        {m.status !== "new" && (
                                            <button type="button" className={dash.ghostBtn} disabled={busy === m.id} onClick={() => void setStatus(m, "new")}>
                                                Mark as new
                                            </button>
                                        )}
                                        {m.status !== "done" && (
                                            <button type="button" className={dash.primaryBtn} disabled={busy === m.id} onClick={() => void setStatus(m, "done")}>
                                                Done
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            <Toasts toasts={toasts} onRemove={removeToast} />
        </AdminShell>
    );
};

export default AdminMessages;