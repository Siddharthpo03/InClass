import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import AdminShell from "../../components/admin/AdminShell";
import { Avatar, downloadCsv } from "../Faculty/facultyKit";
import { adminApi, apiMessage, whenLabel } from "./adminKit";

import dash from "../Faculty/InClassFaculty.module.css";
import ui from "../Faculty/FacultyPages.module.css";
import styles from "./AdminPages.module.css";

const ROLE_TABS = [
    { key: "student", label: "Students" },
    { key: "faculty", label: "Faculty" },
    { key: "admin", label: "Admins" },
];

// Everyone in the admin's scope: search, filter, open a person.
const AdminPeople = () => {
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const role = params.get("role") || "student";
    const status = params.get("status") || "all";
    const college = params.get("college") || "";
    const page = Number(params.get("page")) || 1;

    const [me, setMe] = useState(null);
    const [colleges, setColleges] = useState([]);
    const [query, setQuery] = useState(params.get("q") || "");
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [exporting, setExporting] = useState(false);

    const setParam = (key, value, fallback = "") => {
        const next = new URLSearchParams(params);
        if (value === fallback || value === "" || value === null) next.delete(key);
        else next.set(key, value);
        if (key !== "page") next.delete("page");
        setParams(next, { replace: true });
    };

    useEffect(() => {
        adminApi.get("/inclass/admin/me").then(({ data: d }) => setMe(d.admin)).catch(() => { });
        adminApi
            .get("/inclass/admin/colleges")
            .then(({ data: d }) => setColleges(d.colleges || []))
            .catch(() => { });
    }, []);

    const q = params.get("q") || "";
    const load = useCallback(async () => {
        setError("");
        try {
            const { data: d } = await adminApi.get("/inclass/admin/users", {
                params: { role, status, college: college || undefined, q: q || undefined, page },
            });
            setData(d);
        } catch (err) {
            setError(apiMessage(err, "We couldn't load people."));
        }
    }, [role, status, college, q, page]);

    useEffect(() => {
        void load();
    }, [load]);

    // search as you type (short pause)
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
            const rows = [];
            for (let p = 1; p <= 40; p += 1) {
                const { data: d } = await adminApi.get("/inclass/admin/users", {
                    params: { role, status, college: college || undefined, q: q || undefined, page: p },
                });
                rows.push(...d.users);
                if (p * d.pageSize >= d.total) break;
            }
            downloadCsv(`${role}s-${new Date().toISOString().slice(0, 10)}.csv`, [
                ["Name", "Email", role === "student" ? "Roll no" : "Employee ID", "Institution", "Department", "Status", "Face set up", "Last sign-in"],
                ...rows.map((u) => [
                    u.name,
                    u.email,
                    role === "student" ? u.roll_no : u.employee_id,
                    u.college || "",
                    u.department || "",
                    u.is_active ? "Active" : "Disabled",
                    u.face_enrolled ? "Yes" : "No",
                    u.last_sign_in ? new Date(u.last_sign_in).toLocaleString("en-IN") : "",
                ]),
            ]);
        } finally {
            setExporting(false);
        }
    };

    const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

    return (
        <AdminShell active="people" userName={me?.name}>
            <header className={ui.pageHead}>
                <div>
                    <p className={ui.eyebrow}>{me ? (me.superAdmin ? "All institutions" : me.college?.name) : "People"}</p>
                    <h1 className={ui.title}>People</h1>
                    <p className={ui.subtitle}>Open a person to disable their account, sign them out or reset their face.</p>
                </div>
            </header>

            <div className={ui.tabs} role="tablist" aria-label="Role">
                {ROLE_TABS.map((t) => (
                    <button
                        key={t.key}
                        type="button"
                        role="tab"
                        aria-selected={role === t.key}
                        className={`${ui.tab} ${role === t.key ? ui.tabOn : ""}`}
                        onClick={() => setParam("role", t.key, "student")}
                    >
                        {t.label}
                        {role === t.key && data && <span className={ui.segmentCount}>{data.total}</span>}
                    </button>
                ))}
            </div>

            <div className={ui.toolbar}>
                <label className={ui.search}>
                    <i className="bx bx-search" aria-hidden="true" />
                    <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={role === "student" ? "Name, email or roll no" : "Name, email or employee ID"}
                        aria-label="Search people"
                    />
                </label>
                {me?.superAdmin && colleges.length > 1 && (
                    <select
                        className={ui.select}
                        value={college}
                        onChange={(e) => setParam("college", e.target.value)}
                        aria-label="Institution"
                    >
                        <option value="">All institutions</option>
                        {colleges.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                            </option>
                        ))}
                    </select>
                )}
                <div className={ui.segments} role="tablist" aria-label="Status">
                    {[
                        { key: "all", label: "All" },
                        { key: "active", label: "Active" },
                        { key: "disabled", label: "Disabled" },
                    ].map((s) => (
                        <button
                            key={s.key}
                            type="button"
                            role="tab"
                            aria-selected={status === s.key}
                            className={`${ui.segment} ${status === s.key ? ui.segmentOn : ""}`}
                            onClick={() => setParam("status", s.key, "all")}
                        >
                            {s.label}
                        </button>
                    ))}
                </div>
                <button type="button" className={dash.ghostBtn} onClick={exportCsv} disabled={!data?.total || exporting}>
                    <i className="bx bx-download" aria-hidden="true" />
                    {exporting ? "Exporting…" : "CSV"}
                </button>
            </div>

            {error && !data ? (
                <div className={dash.errorCard} role="alert">
                    <i className="bx bx-wifi-off" aria-hidden="true" />
                    <h2>People unavailable</h2>
                    <p>{error}</p>
                    <button type="button" className={dash.primaryBtn} onClick={() => void load()}>
                        Try again
                    </button>
                </div>
            ) : !data ? (
                <div className={ui.skeleton} style={{ height: 320 }} aria-busy="true" aria-label="Loading people" />
            ) : data.users.length === 0 ? (
                <div className={dash.empty}>
                    <i className="bx bx-search-alt" aria-hidden="true" />
                    <strong>{q ? `No one matches “${q}”` : "No one here yet"}</strong>
                </div>
            ) : (
                <>
                    <table className={styles.table}>
                        <thead>
                            <tr>
                                <th scope="col">Name</th>
                                <th scope="col" className={styles.hideSm}>
                                    {role === "student" ? "Roll no" : role === "faculty" ? "Department" : "Institution"}
                                </th>
                                <th scope="col" className={styles.hideSm}>
                                    Last sign-in
                                </th>
                                <th scope="col">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {data.users.map((u) => (
                                <tr key={u.id} onClick={() => navigate(`/admin/people/${u.id}`)}>
                                    <td>
                                        <Link to={`/admin/people/${u.id}`} className={`${styles.personCell} ${styles.personLink}`}>
                                            <Avatar className={ui.avatar} name={u.name} photo={u.passport_photo_url} />
                                            <span>
                                                <strong>{u.name}</strong>
                                                <small>{u.email}</small>
                                            </span>
                                        </Link>
                                    </td>
                                    <td className={styles.hideSm}>
                                        {role === "student"
                                            ? u.roll_no || "–"
                                            : role === "faculty"
                                                ? u.department || "–"
                                                : u.college || "Every institution"}
                                    </td>
                                    <td className={styles.hideSm}>{u.last_sign_in ? whenLabel(u.last_sign_in) : "Never"}</td>
                                    <td>
                                        {!u.is_active ? (
                                            <span className={`${styles.status} ${styles.statusOff}`}>Disabled</span>
                                        ) : role !== "admin" && !u.face_enrolled ? (
                                            <span className={`${styles.status} ${styles.statusWarn}`}>No face</span>
                                        ) : u.role === "faculty" && u.approval_status !== "approved" ? (
                                            <span className={`${styles.status} ${styles.statusWarn}`}>
                                                {u.approval_status === "pending" ? "Waiting" : "Rejected"}
                                            </span>
                                        ) : (
                                            <span className={styles.status}>Active</span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    {pages > 1 && (
                        <div className={styles.pager}>
                            <span>
                                Page {page} of {pages} · {data.total} people
                            </span>
                            <span style={{ display: "flex", gap: 8 }}>
                                <button
                                    type="button"
                                    className={dash.ghostBtn}
                                    disabled={page <= 1}
                                    onClick={() => setParam("page", String(page - 1), "1")}
                                >
                                    Previous
                                </button>
                                <button
                                    type="button"
                                    className={dash.ghostBtn}
                                    disabled={page >= pages}
                                    onClick={() => setParam("page", String(page + 1), "1")}
                                >
                                    Next
                                </button>
                            </span>
                        </div>
                    )}
                </>
            )}
        </AdminShell>
    );
};

export default AdminPeople;