import React, { useCallback, useEffect, useState } from "react";

import apiClient from "../../utils/apiClient";
import { BASE_URL } from "../../config/api";
import dash from "./InClassFaculty.module.css";
import ui from "./FacultyPages.module.css";

// Small pieces shared by the faculty pages.

export const LOW_ATTENDANCE = 75;

export const apiMessage = (error, fallback) =>
    error?.response?.data?.error?.message ||
    error?.response?.data?.message ||
    (typeof error?.response?.data?.error === "string" ? error.response.data.error : null) ||
    fallback;

export const initials = (name = "") =>
    name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join("") || "?";

/** Photos come back as "/uploads/x.jpg?exp=…&sig=…" from the API server.
 *  The site runs on another domain, so the API's address goes in front. */
export const mediaSrc = (url) => {
    if (!url) return null;
    if (/^(https?:|data:|blob:)/.test(url)) return url;
    return `${BASE_URL}${url.startsWith("/") ? "" : "/"}${url}`;
};

/** Student photo, or their initials when there is none / it fails to load. */
export const Avatar = ({ name, photo, className }) => {
    const [failed, setFailed] = useState(false);
    const src = mediaSrc(photo);
    return (
        <span className={className} aria-hidden="true">
            {src && !failed ? (
                <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
            ) : (
                initials(name)
            )}
        </span>
    );
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Today" / "Yesterday" / "Mon, 3 Nov" */
export function dayLabel(value) {
    const d = new Date(value);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return "Today";
    if (new Date(today.getTime() - DAY_MS).toDateString() === d.toDateString()) return "Yesterday";
    return d.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: d.getFullYear() === today.getFullYear() ? undefined : "numeric",
    });
}

export const timeLabel = (value) =>
    new Date(value).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

export function useToasts() {
    const [toasts, setToasts] = useState([]);
    const showToast = useCallback((message, type = "info") => {
        const id = Date.now() + Math.random();
        setToasts((prev) => [...prev, { id, message, type }]);
        setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
    }, []);
    const removeToast = useCallback((id) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);
    return { toasts, showToast, removeToast };
}

/** rows: array of arrays. Opens a download of a UTF-8 CSV (Excel-friendly). */
export function downloadCsv(filename, rows) {
    const esc = (v) => {
        let s = v === null || v === undefined ? "" : String(v);
        // a name like "=HYPERLINK(...)" must stay text in Excel, never run as a formula
        if (/^[=+@\t\r]/.test(s) || /^-[^\d]/.test(s)) s = `'${s}`;
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = rows.map((row) => row.map(esc).join(",")).join("\r\n");
    // BOM so Excel opens names with accents correctly
    const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Report period. Dates are the faculty's local calendar days (YYYY-MM-DD).
export const ymd = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const PERIODS = [
    { key: "all", label: "All classes" },
    { key: "30", label: "Last 30 days" },
    { key: "month", label: "This month" },
    { key: "lastMonth", label: "Last month" },
    { key: "custom", label: "Choose dates…" },
];
export function periodRange(key) {
    const now = new Date();
    if (key === "30") return { from: ymd(new Date(now.getTime() - 29 * 86400000)), to: ymd(now) };
    if (key === "month") return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) };
    if (key === "lastMonth") {
        return {
            from: ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
            to: ymd(new Date(now.getFullYear(), now.getMonth(), 0)),
        };
    }
    return { from: "", to: "" };
}
export const prettyDate = (v) =>
    new Date(`${v}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/**
 * Printable report (the browser's print dialog also saves it as a PDF).
 * sections: [{ heading, note?, head: [..], rows: [[cell | { text, tone: 'bad' | 'good' }]] }]
 * Printed from a hidden frame so pop-up blockers don't get in the way.
 */
export function printReport({ title, subtitle, sections }) {
    const esc = (v) =>
        String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    const cell = (c, tag) => {
        const text = c && typeof c === "object" ? c.text : c;
        const tone = c && typeof c === "object" && c.tone ? ` class="${c.tone}"` : "";
        return `<${tag}${tone}>${esc(text)}</${tag}>`;
    };
    const body = sections
        .map(
            (s) => `<section><h2>${esc(s.heading)}</h2>${s.note ? `<p class="note">${esc(s.note)}</p>` : ""}${s.rows.length
                ? `<table><thead><tr>${s.head.map((h) => cell(h, "th")).join("")}</tr></thead><tbody>${s.rows
                    .map((r) => `<tr>${r.map((c) => cell(c, "td")).join("")}</tr>`)
                    .join("")}</tbody></table>`
                : `<p class="note">Nothing to show.</p>`
                }</section>`,
        )
        .join("");
    const printed = new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page { margin: 14mm; }
    body { font: 11pt/1.45 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #111; margin: 0; }
    header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 14px; }
    h1 { font-size: 17pt; margin: 0; } header p { margin: 2px 0 0; color: #555; }
    .brand { font-weight: 700; font-size: 12pt; text-align: right; } .brand small { display: block; font-weight: 400; color: #777; font-size: 8.5pt; }
    h2 { font-size: 12.5pt; margin: 18px 0 6px; } .note { color: #666; margin: 0 0 6px; font-size: 9.5pt; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5pt; page-break-inside: auto; }
    th, td { text-align: left; padding: 5px 7px; border-bottom: 1px solid #ddd; vertical-align: top; }
    th { background: #f2f2f2; font-weight: 600; } tr { page-break-inside: avoid; } thead { display: table-header-group; }
    .bad { color: #b42318; font-weight: 600; } .good { color: #067647; }
  </style></head><body><header><div><h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ""}</div>
  <div class="brand">InClass<small>Printed ${esc(printed)}</small></div></header>${body}</body></html>`;

    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
        const win = frame.contentWindow;
        const cleanUp = () => frame.isConnected && frame.remove();
        win.addEventListener("afterprint", () => setTimeout(cleanUp, 100));
        setTimeout(cleanUp, 120000); // some browsers never fire afterprint
        win.focus();
        win.print();
    }, 250);
}

/** Closes on Escape; locks page scroll while open. */
function useDialog(onClose, disabled) {
    useEffect(() => {
        const onKey = (event) => {
            if (event.key === "Escape" && !disabled) onClose();
        };
        const previous = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", onKey);
        return () => {
            document.body.style.overflow = previous;
            window.removeEventListener("keydown", onKey);
        };
    }, [onClose, disabled]);
}

export const ConfirmDialog = ({ title, children, confirmLabel, busy, danger = true, onConfirm, onClose }) => {
    useDialog(onClose, busy);
    return (
        <div className={ui.backdrop} role="presentation" onClick={() => !busy && onClose()}>
            <div
                className={ui.modal}
                role="dialog"
                aria-modal="true"
                aria-labelledby="confirm-title"
                onClick={(event) => event.stopPropagation()}
            >
                <h2 id="confirm-title">{title}</h2>
                {children}
                <div className={ui.modalActions}>
                    <button type="button" className={dash.ghostBtn} onClick={onClose} disabled={busy}>
                        Cancel
                    </button>
                    <button
                        type="button"
                        className={danger ? ui.dangerBtn : dash.primaryBtn}
                        onClick={onConfirm}
                        disabled={busy}
                        autoFocus
                    >
                        {busy ? "Working…" : confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
};

const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Create (course = null) or edit a course. onSaved(course) gets the server copy. */
export const CourseFormModal = ({ course = null, onSaved, onClose }) => {
    const editing = Boolean(course);
    const [form, setForm] = useState({
        code: course?.course_code || "",
        title: course?.title || "",
        section: course?.section || "",
        semester: course?.semester ? String(course.semester) : "",
        planned: course?.planned_classes ? String(course.planned_classes) : "",
    });
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    useDialog(onClose, saving);

    const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.value }));

    const submit = async (event) => {
        event.preventDefault();
        setError("");
        const code = form.code.trim().toUpperCase();
        const title = form.title.trim();
        if (!/^[A-Z0-9][A-Z0-9 -]{1,19}$/.test(code)) {
            setError("Course code should be 2-20 letters or numbers, like CS401.");
            return;
        }
        if (title.length < 3) {
            setError("Give the course a title (at least 3 characters).");
            return;
        }
        if (form.planned && !(Number(form.planned) >= 1 && Number(form.planned) <= 500)) {
            setError("Planned classes should be between 1 and 500.");
            return;
        }

        const body = {
            course_code: code,
            title,
            section: form.section.trim() || null,
            semester: form.semester ? Number(form.semester) : null,
            planned_classes: form.planned ? Number(form.planned) : null,
        };

        setSaving(true);
        try {
            const { data } = editing
                ? await apiClient.patch(`/faculty/courses/${course.id}`, body)
                : await apiClient.post("/faculty/courses", body);
            onSaved(data?.course);
        } catch (err) {
            setError(apiMessage(err, "Couldn't save the course. Try again."));
            setSaving(false);
        }
    };

    return (
        <div className={ui.backdrop} role="presentation" onClick={() => !saving && onClose()}>
            <form
                className={ui.modal}
                role="dialog"
                aria-modal="true"
                aria-labelledby="course-form-title"
                onClick={(event) => event.stopPropagation()}
                onSubmit={submit}
                noValidate
            >
                <h2 id="course-form-title">{editing ? "Edit course" : "New course"}</h2>
                {!editing && <p>Students in your college can then find it and ask to join.</p>}
                {error && (
                    <p className={ui.error} role="alert">
                        {error}
                    </p>
                )}

                <div className={ui.modalGrid}>
                    <label className={ui.field}>
                        <span>Course code</span>
                        <input
                            value={form.code}
                            onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                            placeholder="CS401"
                            autoComplete="off"
                            maxLength={20}
                            autoFocus={!editing}
                        />
                    </label>
                    <label className={ui.field}>
                        <span>Planned classes</span>
                        <input
                            type="number"
                            inputMode="numeric"
                            min="1"
                            max="500"
                            value={form.planned}
                            onChange={set("planned")}
                            placeholder="40"
                        />
                    </label>
                    <label className={`${ui.field} ${ui.wide}`}>
                        <span>Course title</span>
                        <input value={form.title} onChange={set("title")} placeholder="Database Systems" maxLength={255} />
                    </label>
                    <label className={ui.field}>
                        <span>Section (optional)</span>
                        <input
                            value={form.section}
                            onChange={(e) => setForm((f) => ({ ...f, section: e.target.value.toUpperCase() }))}
                            placeholder="A"
                            maxLength={3}
                        />
                    </label>
                    <label className={ui.field}>
                        <span>Semester (optional)</span>
                        <select value={form.semester} onChange={set("semester")}>
                            <option value="">Not set</option>
                            {SEMESTERS.map((n) => (
                                <option key={n} value={n}>
                                    Semester {n}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                <div className={ui.modalActions}>
                    <button type="button" className={dash.ghostBtn} onClick={onClose} disabled={saving}>
                        Cancel
                    </button>
                    <button type="submit" className={dash.primaryBtn} disabled={saving}>
                        {saving ? "Saving…" : editing ? "Save changes" : "Create course"}
                    </button>
                </div>
            </form>
        </div>
    );
};

/** "12 of 40 classes" bar (or just "12 classes held" without a plan). */
export const ClassProgress = ({ held = 0, planned = null }) => (
    <div className={ui.progress}>
        <span className={ui.progressText}>
            <span>{planned ? `${held} of ${planned} classes` : `${held} class${held === 1 ? "" : "es"} held`}</span>
            {planned ? <span>{Math.min(100, Math.round((held / planned) * 100))}%</span> : null}
        </span>
        {planned ? (
            <span className={ui.progressBar} aria-hidden="true">
                <span style={{ width: `${Math.min(100, (held / planned) * 100)}%` }} />
            </span>
        ) : null}
    </div>
);