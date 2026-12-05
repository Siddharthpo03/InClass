import React, { useEffect, useState } from "react";

import apiClient from "../../utils/apiClient";
import home from "./InClassStudentModern.module.css";

// Pieces shared by the student Home and Attendance pages.

/** How many more classes you can miss and stay at the threshold, or how many
 *  in a row you need to get back to it. */
export function attendanceAdvice({ attended = 0, held = 0, threshold = 75 }) {
    if (!held) return { tone: "neutral", text: "No classes yet" };
    const t = threshold / 100;
    const pct = attended / held;
    if (pct >= t) {
        const canMiss = Math.floor(attended / t - held + 1e-9);
        return canMiss > 0
            ? { tone: "good", text: `You can miss ${canMiss} more class${canMiss === 1 ? "" : "es"} and stay at ${threshold}%` }
            : { tone: "good", text: `On track. Don't miss the next class to stay at ${threshold}%` };
    }
    const need = Math.ceil((t * held - attended) / (1 - t) - 1e-9);
    return {
        tone: "bad",
        text: `Attend the next ${need} class${need === 1 ? "" : "es"} in a row to reach ${threshold}%`,
    };
}

export const STATUS_CLASS = {
    present: home.statusPresent,
    absent: home.statusAbsent,
    late: home.statusLate,
    excused: home.statusLate,
};

const requestNote = (status) =>
    status === "pending"
        ? "Request sent"
        : status === "approved"
            ? "Approved by faculty"
            : status === "rejected"
                ? "Request declined"
                : null;

/** Class-by-class rows with the "I was in class" button. */
export const HistoryList = ({ records, onRequest, showSubject = true, emptyText }) => {
    if (!records.length) {
        return (
            <div className={home.historyCard}>
                <div className={home.empty}>
                    <span className={home.emptyIcon}>
                        <i className="bx bx-calendar-x" aria-hidden="true" />
                    </span>
                    <h3>No classes here</h3>
                    <p>{emptyText || "Classes appear here after your faculty takes attendance."}</p>
                </div>
            </div>
        );
    }

    return (
        <div className={home.historyCard}>
            <ul className={home.historyList}>
                <li className={home.historyHead} aria-hidden="true">
                    <span>Date</span>
                    <span>Subject</span>
                    <span>Faculty</span>
                    <span>Status</span>
                </li>
                {records.map((record, index) => {
                    const status = record.status?.toLowerCase() || "";
                    const note = requestNote(record.requestStatus);
                    return (
                        <li key={record.id || `${record.date}-${index}`} className={home.historyRow}>
                            <span className={home.rowDate}>
                                {new Date(record.date).toLocaleString(undefined, {
                                    weekday: showSubject ? undefined : "short",
                                    month: "short",
                                    day: "numeric",
                                    hour: "numeric",
                                    minute: "2-digit",
                                })}
                            </span>
                            <strong className={home.rowSubject}>{record.subject}</strong>
                            <span className={home.rowFaculty}>{record.faculty}</span>
                            <span className={`${home.statusBadge} ${STATUS_CLASS[status] || home.statusLate}`}>
                                <span />
                                {status ? status.charAt(0).toUpperCase() + status.slice(1) : "—"}
                            </span>
                            {(record.canRequest || note) && (
                                <span className={home.rowRequest}>
                                    {record.canRequest ? (
                                        <button type="button" className={home.requestLink} onClick={() => onRequest(record)}>
                                            <i className="bx bx-message-square-dots" aria-hidden="true" />
                                            I was in class
                                        </button>
                                    ) : (
                                        <span
                                            className={`${home.requestNote} ${record.requestStatus === "rejected" ? home.requestNoteBad : ""}`}
                                            title={record.requestResponse || undefined}
                                        >
                                            {note}
                                        </span>
                                    )}
                                </span>
                            )}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
};

/** Bottom sheet: "Ask to be marked present". onSent(record) after success. */
export const RequestSheet = ({ record, onClose, onSent }) => {
    const [reason, setReason] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        const onKey = (event) => {
            if (event.key === "Escape" && !sending) onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose, sending]);

    const submit = async (event) => {
        event.preventDefault();
        const text = reason.trim();
        if (text.length < 5) {
            setError("Tell your faculty briefly what happened.");
            return;
        }
        setSending(true);
        setError("");
        try {
            const { data } = await apiClient.post("/reports/expired-code", {
                session_id: record.sessionId,
                reason: text,
            });
            onSent(record, data?.message);
        } catch (err) {
            setError(
                err.response?.data?.error?.message || err.response?.data?.message || "Couldn't send the request. Try again.",
            );
            setSending(false);
        }
    };

    return (
        <div className={home.sheetOverlay} role="presentation" onClick={() => !sending && onClose()}>
            <form
                className={home.sheet}
                role="dialog"
                aria-modal="true"
                aria-labelledby="request-title"
                onClick={(event) => event.stopPropagation()}
                onSubmit={submit}
            >
                <span className={home.sheetGrab} aria-hidden="true" />
                <h3 id="request-title">Ask to be marked present</h3>
                <p>
                    {record.subject} ·{" "}
                    {new Date(record.date).toLocaleString(undefined, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        hour: "numeric",
                        minute: "2-digit",
                    })}
                    . Your faculty will see your message and decide.
                </p>
                <label htmlFor="request-reason">What happened?</label>
                <textarea
                    id="request-reason"
                    rows={3}
                    maxLength={500}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="e.g. My phone died during class. I was in the second row."
                    disabled={sending}
                    autoFocus
                />
                {error && (
                    <p className={home.requestError} role="alert">
                        {error}
                    </p>
                )}
                <div className={home.sheetActions}>
                    <button type="button" className={home.sheetCancel} onClick={onClose} disabled={sending}>
                        Cancel
                    </button>
                    <button type="submit" className={home.sheetSubmit} disabled={sending}>
                        {sending ? "Sending…" : "Send request"}
                    </button>
                </div>
            </form>
        </div>
    );
};