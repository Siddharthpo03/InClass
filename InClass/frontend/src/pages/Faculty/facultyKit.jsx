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
        const s = v === null || v === undefined ? "" : String(v);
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