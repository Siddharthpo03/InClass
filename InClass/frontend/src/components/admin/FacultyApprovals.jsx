import React, { useCallback, useEffect, useMemo, useState } from "react";
import { adminApi, BASE_URL } from "../../config/api";
import styles from "./FacultyApprovals.module.css";

const FILTERS = [
    { key: "pending", label: "Pending", icon: "bx-time-five" },
    { key: "approved", label: "Approved", icon: "bx-check-circle" },
    { key: "rejected", label: "Rejected", icon: "bx-x-circle" },
];

const initials = (name = "") =>
    name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join("") || "?";

function timeAgo(value) {
    if (!value) return "";
    const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
    if (seconds < 60) return "just now";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
    return new Date(value).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

const errorMessage = (error, fallback) =>
    error?.response?.data?.error?.message ||
    error?.response?.data?.message ||
    fallback;

/**
 * Faculty approval queue for admins.
 * Props:
 *   onChanged(): called after an approve/reject so the parent can refresh counts
 *   showToast(message, type)
 */
const FacultyApprovals = ({ onChanged, showToast }) => {
    const [filter, setFilter] = useState("pending");
    const [users, setUsers] = useState([]);
    const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0 });
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [query, setQuery] = useState("");
    const [busyId, setBusyId] = useState(null);
    const [rejectingId, setRejectingId] = useState(null);
    const [rejectReason, setRejectReason] = useState("");

    const toast = useCallback(
        (message, type) => (showToast ? showToast(message, type) : undefined),
        [showToast],
    );

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError("");
        try {
            const res = await adminApi.get("/inclass/admin/approvals", {
                params: { status: filter },
            });
            setUsers(res.data?.users || []);
            if (res.data?.counts) setCounts(res.data.counts);
        } catch (error) {
            setUsers([]);
            setLoadError(errorMessage(error, "Could not load faculty accounts."));
        } finally {
            setLoading(false);
        }
    }, [filter]);

    useEffect(() => {
        load();
        setRejectingId(null);
    }, [load]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return users;
        return users.filter((u) =>
            [u.name, u.email, u.college, u.department, u.employee_id]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(q)),
        );
    }, [users, query]);

    const decide = async (user, status, reason) => {
        setBusyId(user.id);
        try {
            await adminApi.patch(`/inclass/admin/users/${user.id}/approval`, {
                status,
                reason: reason || undefined,
            });
            setUsers((prev) => prev.filter((u) => u.id !== user.id));
            setCounts((prev) => ({
                ...prev,
                [filter]: Math.max(0, (prev[filter] || 0) - 1),
                [status]: (prev[status] || 0) + 1,
            }));
            setRejectingId(null);
            setRejectReason("");
            toast(
                status === "approved"
                    ? `${user.name} can now sign in.`
                    : `${user.name}'s account was rejected.`,
                status === "approved" ? "success" : "info",
            );
            onChanged?.();
        } catch (error) {
            toast(errorMessage(error, "Could not update this account."), "error");
        } finally {
            setBusyId(null);
        }
    };

    return (
        <section className={styles.panel} aria-labelledby="faculty-approvals-title">
            <header className={styles.head}>
                <div>
                    <h2 id="faculty-approvals-title" className={styles.title}>
                        Faculty approvals
                    </h2>
                    <p className={styles.subtitle}>
                        New faculty can't sign in until you approve them. Check that each
                        person really teaches at the institute.
                    </p>
                </div>
                <button
                    type="button"
                    className={styles.iconBtn}
                    onClick={load}
                    disabled={loading}
                    aria-label="Refresh"
                    title="Refresh"
                >
                    <i className={`bx bx-refresh ${loading ? styles.spin : ""}`} />
                </button>
            </header>

            <div className={styles.toolbar}>
                <div className={styles.segments} role="tablist" aria-label="Filter by status">
                    {FILTERS.map((f) => (
                        <button
                            key={f.key}
                            type="button"
                            role="tab"
                            aria-selected={filter === f.key}
                            className={`${styles.segment} ${filter === f.key ? styles.segmentActive : ""}`}
                            onClick={() => setFilter(f.key)}
                        >
                            <i className={`bx ${f.icon}`} />
                            {f.label}
                            <span
                                className={`${styles.count} ${f.key === "pending" && counts.pending > 0 ? styles.countHot : ""
                                    }`}
                            >
                                {counts[f.key] ?? 0}
                            </span>
                        </button>
                    ))}
                </div>

                <label className={styles.search}>
                    <i className="bx bx-search" aria-hidden="true" />
                    <input
                        type="search"
                        placeholder="Search name, email, college"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        aria-label="Search faculty"
                    />
                </label>
            </div>

            {loadError && (
                <div className={styles.errorBox} role="alert">
                    <i className="bx bx-error-circle" />
                    <span>{loadError}</span>
                    <button type="button" onClick={load}>
                        Try again
                    </button>
                </div>
            )}

            {!loadError && loading && users.length === 0 && (
                <ul className={styles.list} aria-busy="true">
                    {[0, 1, 2].map((i) => (
                        <li key={i} className={`${styles.card} ${styles.skeleton}`} />
                    ))}
                </ul>
            )}

            {!loadError && !loading && visible.length === 0 && (
                <div className={styles.empty}>
                    <i
                        className={`bx ${filter === "pending" ? "bx-check-double" : "bx-user"
                            }`}
                    />
                    <p className={styles.emptyTitle}>
                        {query
                            ? "No matches"
                            : filter === "pending"
                                ? "You're all caught up"
                                : `No ${filter} faculty yet`}
                    </p>
                    <p className={styles.emptyText}>
                        {query
                            ? "Try a different name or email."
                            : filter === "pending"
                                ? "New faculty sign-ups will appear here."
                                : ""}
                    </p>
                </div>
            )}

            {!loadError && visible.length > 0 && (
                <ul className={styles.list}>
                    {visible.map((user) => {
                        const busy = busyId === user.id;
                        const rejecting = rejectingId === user.id;
                        return (
                            <li key={user.id} className={styles.card}>
                                <div className={styles.person}>
                                    {user.passport_photo_url ? (
                                        <img
                                            className={styles.avatar}
                                            src={`${BASE_URL}${user.passport_photo_url}`}
                                            alt=""
                                            loading="lazy"
                                        />
                                    ) : (
                                        <span className={styles.avatar} aria-hidden="true">
                                            {initials(user.name)}
                                        </span>
                                    )}

                                    <div className={styles.info}>
                                        <p className={styles.name}>
                                            {user.name}
                                            {user.designation && (
                                                <span className={styles.designation}>{user.designation}</span>
                                            )}
                                        </p>
                                        <p className={styles.meta}>
                                            <a href={`mailto:${user.email}`}>{user.email}</a>
                                            {user.mobile_number && (
                                                <span>
                                                    {user.country_code || ""} {user.mobile_number}
                                                </span>
                                            )}
                                        </p>
                                        <p className={styles.meta}>
                                            {[user.college, user.department].filter(Boolean).join(" · ") ||
                                                "No college given"}
                                            {user.employee_id && <span>ID {user.employee_id}</span>}
                                        </p>

                                        <div className={styles.chips}>
                                            <span className={styles.chip}>
                                                <i className="bx bx-calendar" /> Signed up {timeAgo(user.created_at)}
                                            </span>
                                            {user.face_enrolled ? (
                                                <span className={`${styles.chip} ${styles.chipOk}`}>
                                                    <i className="bx bx-check" /> Face enrolled
                                                </span>
                                            ) : (
                                                <span
                                                    className={`${styles.chip} ${styles.chipWarn}`}
                                                    title="They will be asked to enroll their face when they first sign in."
                                                >
                                                    <i className="bx bx-error" /> Face not enrolled
                                                </span>
                                            )}
                                            {filter === "approved" && user.approved_at && (
                                                <span className={styles.chip}>
                                                    Approved {timeAgo(user.approved_at)}
                                                    {user.approved_by_name ? ` by ${user.approved_by_name}` : ""}
                                                </span>
                                            )}
                                        </div>

                                        {filter === "rejected" && user.rejection_reason && (
                                            <p className={styles.reason}>Reason: {user.rejection_reason}</p>
                                        )}
                                    </div>
                                </div>

                                {rejecting ? (
                                    <form
                                        className={styles.rejectForm}
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            decide(user, "rejected", rejectReason);
                                        }}
                                    >
                                        <label htmlFor={`reason-${user.id}`}>Reason (optional, kept for your records)</label>
                                        <input
                                            id={`reason-${user.id}`}
                                            type="text"
                                            maxLength={300}
                                            value={rejectReason}
                                            onChange={(e) => setRejectReason(e.target.value)}
                                            placeholder="e.g. Not on the staff list"
                                            autoFocus
                                        />
                                        <div className={styles.actions}>
                                            <button
                                                type="button"
                                                className={styles.ghostBtn}
                                                onClick={() => {
                                                    setRejectingId(null);
                                                    setRejectReason("");
                                                }}
                                                disabled={busy}
                                            >
                                                Cancel
                                            </button>
                                            <button type="submit" className={styles.dangerBtn} disabled={busy}>
                                                {busy ? "Rejecting..." : "Reject account"}
                                            </button>
                                        </div>
                                    </form>
                                ) : (
                                    <div className={styles.actions}>
                                        {filter !== "rejected" && (
                                            <button
                                                type="button"
                                                className={styles.ghostBtn}
                                                onClick={() => {
                                                    setRejectingId(user.id);
                                                    setRejectReason("");
                                                }}
                                                disabled={busy}
                                            >
                                                <i className="bx bx-x" />
                                                {filter === "approved" ? "Revoke" : "Reject"}
                                            </button>
                                        )}
                                        {filter !== "approved" && (
                                            <button
                                                type="button"
                                                className={styles.primaryBtn}
                                                onClick={() => decide(user, "approved")}
                                                disabled={busy}
                                            >
                                                <i className="bx bx-check" />
                                                {busy ? "Approving..." : "Approve"}
                                            </button>
                                        )}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
};

export default FacultyApprovals;