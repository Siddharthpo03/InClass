import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import AdminShell from "../../components/admin/AdminShell";
import { StudentToasts as Toasts } from "../../components/student/StudentShell";
import { useToasts } from "../Faculty/facultyKit";
import { adminApi, apiMessage } from "./adminKit";

import dash from "../Faculty/InClassFaculty.module.css";
import ui from "../Faculty/FacultyPages.module.css";
import styles from "./AdminPages.module.css";

/** Small form dialog used for institutions, departments and admins. */
const FormDialog = ({ title, intro, fields, initial, submitLabel, onSubmit, onClose }) => {
    const [values, setValues] = useState(initial);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        const onKey = (e) => e.key === "Escape" && !saving && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose, saving]);

    const submit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        try {
            await onSubmit(values);
        } catch (err) {
            setError(apiMessage(err, "Couldn't save. Try again."));
            setSaving(false);
        }
    };

    return (
        <div className={ui.backdrop} role="presentation" onClick={() => !saving && onClose()}>
            <form
                className={ui.modal}
                role="dialog"
                aria-modal="true"
                aria-labelledby="form-dialog-title"
                onClick={(e) => e.stopPropagation()}
                onSubmit={submit}
                noValidate
            >
                <h2 id="form-dialog-title">{title}</h2>
                {intro && <p>{intro}</p>}
                {error && (
                    <p className={ui.error} role="alert">
                        {error}
                    </p>
                )}
                <div className={ui.modalGrid}>
                    {fields.map((f, index) => (
                        <label key={f.key} className={`${ui.field} ${f.wide ? ui.wide : ""}`}>
                            <span>{f.label}</span>
                            {f.options ? (
                                <select value={values[f.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}>
                                    {f.options.map((o) => (
                                        <option key={o.value} value={o.value}>
                                            {o.label}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <input
                                    type={f.type || "text"}
                                    value={values[f.key] ?? ""}
                                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                                    placeholder={f.placeholder}
                                    maxLength={f.max || 255}
                                    autoFocus={index === 0}
                                />
                            )}
                            {f.hint && <small>{f.hint}</small>}
                        </label>
                    ))}
                </div>
                <div className={ui.modalActions}>
                    <button type="button" className={dash.ghostBtn} onClick={onClose} disabled={saving}>
                        Cancel
                    </button>
                    <button type="submit" className={dash.primaryBtn} disabled={saving}>
                        {saving ? "Saving…" : submitLabel}
                    </button>
                </div>
            </form>
        </div>
    );
};

// Institutions, departments and admins. InClass admins can change them;
// institution admins see their own institution.
const AdminInstitution = () => {
    const { toasts, showToast, removeToast } = useToasts();
    const [me, setMe] = useState(null);
    const [colleges, setColleges] = useState(null);
    const [departments, setDepartments] = useState([]);
    const [admins, setAdmins] = useState([]);
    const [error, setError] = useState("");
    const [dialog, setDialog] = useState(null);
    const [collegeQuery, setCollegeQuery] = useState("");

    const load = useCallback(async () => {
        setError("");
        try {
            const [meRes, colRes, depRes, admRes] = await Promise.all([
                adminApi.get("/inclass/admin/me"),
                adminApi.get("/inclass/admin/colleges"),
                adminApi.get("/inclass/admin/departments"),
                adminApi.get("/inclass/admin/users", { params: { role: "admin" } }),
            ]);
            setMe(meRes.data.admin);
            setColleges(colRes.data.colleges || []);
            setDepartments(depRes.data.departments || []);
            setAdmins(admRes.data.users || []);
        } catch (err) {
            setError(apiMessage(err, "We couldn't load your institution."));
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const superAdmin = Boolean(me?.superAdmin);
    const done = async (message) => {
        setDialog(null);
        showToast(message, "success");
        await load();
    };

    const collegeDialog = (college) =>
        setDialog({
            title: college ? "Edit institution" : "Add institution",
            intro: college ? null : "Students and faculty choose it when they sign up.",
            submitLabel: college ? "Save" : "Add institution",
            initial: {
                name: college?.name || "",
                city: college?.city || "",
                state: college?.state || "",
                type: college?.type || "University",
            },
            fields: [
                { key: "name", label: "Full name", wide: true, placeholder: "National Institute of Technology, Warangal" },
                { key: "city", label: "City", max: 100 },
                { key: "state", label: "State", max: 100 },
                {
                    key: "type",
                    label: "Type",
                    options: ["University", "College", "School", "Coaching institute", "Other"].map((t) => ({ value: t, label: t })),
                },
            ],
            onSubmit: async (v) => {
                if (college) await adminApi.patch(`/inclass/admin/colleges/${college.id}`, v);
                else await adminApi.post("/inclass/admin/colleges", v);
                await done(college ? "Institution updated." : `${v.name} added.`);
            },
        });

    const departmentDialog = (dept) =>
        setDialog({
            title: dept ? "Edit department" : "Add department",
            submitLabel: dept ? "Save" : "Add department",
            initial: { name: dept?.name || "", code: dept?.code || "" },
            fields: [
                { key: "name", label: "Name", wide: true, placeholder: "Electronics and Communication Engineering" },
                { key: "code", label: "Short code", max: 20, placeholder: "ECE" },
            ],
            onSubmit: async (v) => {
                if (dept) await adminApi.patch(`/inclass/admin/departments/${dept.id}`, v);
                else await adminApi.post("/inclass/admin/departments", v);
                await done(dept ? "Department updated." : `${v.name} added.`);
            },
        });

    const adminDialog = () =>
        setDialog({
            title: "Add admin",
            intro: "They get an email explaining how to set their password. An institution admin only sees that institution.",
            submitLabel: "Add admin",
            initial: { name: "", email: "", college_id: "" },
            fields: [
                { key: "name", label: "Name", wide: true },
                { key: "email", label: "Email", type: "email", wide: true },
                {
                    key: "college_id",
                    label: "Can manage",
                    wide: true,
                    options: [
                        { value: "", label: "Every institution (InClass admin)" },
                        ...(colleges || []).filter((c) => c.is_active).map((c) => ({ value: String(c.id), label: c.name })),
                    ],
                },
            ],
            onSubmit: async (v) => {
                const { data } = await adminApi.post("/inclass/admin/admins", {
                    name: v.name,
                    email: v.email,
                    college_id: v.college_id ? Number(v.college_id) : null,
                });
                await done(data.message || "Admin added.");
            },
        });

    const toggleCollege = async (college) => {
        try {
            await adminApi.patch(`/inclass/admin/colleges/${college.id}`, { is_active: !college.is_active });
            await done(college.is_active ? `${college.name} hidden from signup.` : `${college.name} is open for signup again.`);
        } catch (err) {
            showToast(apiMessage(err, "Couldn't update."), "error");
        }
    };

    // Low-attendance warning emails to this institution's students (on unless switched off)
    const toggleAlerts = async (college) => {
        const next = college.student_alerts === false;
        try {
            await adminApi.patch(`/inclass/admin/colleges/${college.id}/settings`, { student_alerts: next });
            await done(
                next
                    ? `Students at ${college.name} will get low-attendance emails.`
                    : `Low-attendance emails to ${college.name} students are off.`,
            );
        } catch (err) {
            showToast(apiMessage(err, "Couldn't update."), "error");
        }
    };

    const toggleDepartment = async (dept) => {
        try {
            await adminApi.patch(`/inclass/admin/departments/${dept.id}`, { is_active: !dept.is_active });
            await done(dept.is_active ? `${dept.name} hidden from signup.` : `${dept.name} shown again.`);
        } catch (err) {
            showToast(apiMessage(err, "Couldn't update."), "error");
        }
    };

    return (
        <AdminShell active="institution" userName={me?.name}>
            <header className={ui.pageHead}>
                <div>
                    <p className={ui.eyebrow}>Setup</p>
                    <h1 className={ui.title}>{superAdmin ? "Institutions" : me?.college?.name || "Institution"}</h1>
                    <p className={ui.subtitle}>
                        {superAdmin
                            ? "Institutions and departments people choose at signup, and who can administer them."
                            : "Your institution, its departments and its admins."}
                    </p>
                </div>
            </header>

            {error && !colleges ? (
                <div className={dash.errorCard} role="alert">
                    <i className="bx bx-wifi-off" aria-hidden="true" />
                    <h2>Unavailable</h2>
                    <p>{error}</p>
                    <button type="button" className={dash.primaryBtn} onClick={() => void load()}>
                        Try again
                    </button>
                </div>
            ) : !colleges ? (
                <div className={ui.skeleton} style={{ height: 300 }} aria-busy="true" aria-label="Loading" />
            ) : (
                <>
                    {/* ===== Institutions ===== */}
                    <section aria-labelledby="inst-title">
                        <div className={styles.blockHead}>
                            <h2 id="inst-title">{superAdmin ? `Institutions (${colleges.length})` : "Institution"}</h2>
                            {superAdmin && (
                                <button type="button" className={dash.ghostBtn} onClick={() => collegeDialog(null)}>
                                    <i className="bx bx-plus" aria-hidden="true" />
                                    Add institution
                                </button>
                            )}
                        </div>
                        {colleges.length > 8 && (
                            <div className={ui.toolbar}>
                                <label className={ui.search}>
                                    <i className="bx bx-search" aria-hidden="true" />
                                    <input
                                        type="search"
                                        value={collegeQuery}
                                        onChange={(e) => setCollegeQuery(e.target.value)}
                                        placeholder="Find an institution"
                                        aria-label="Find an institution"
                                    />
                                </label>
                            </div>
                        )}
                        <ul className={dash.list}>
                            {colleges
                                .filter((c) =>
                                    !collegeQuery.trim() ||
                                    [c.name, c.city, c.state].filter(Boolean).some((v) => v.toLowerCase().includes(collegeQuery.trim().toLowerCase())),
                                )
                                .slice(0, collegeQuery.trim() ? 100 : 25)
                                .map((c) => (
                                    <li key={c.id} className={`${styles.rowLine} ${c.is_active ? "" : styles.inactive}`}>
                                        <span className={ui.avatar} aria-hidden="true">
                                            <i className="bx bx-buildings" />
                                        </span>
                                        <span className={dash.rowText}>
                                            <strong>{c.name}</strong>
                                            <span className={styles.rowMeta}>
                                                {[c.city, c.state].filter(Boolean).join(", ") && <span>{[c.city, c.state].filter(Boolean).join(", ")}</span>}
                                                <Link to={`/admin/people?role=student&college=${c.id}`} className={ui.inlineLink}>
                                                    {c.students} students
                                                </Link>
                                                <Link to={`/admin/people?role=faculty&college=${c.id}`} className={ui.inlineLink}>
                                                    {c.faculty} faculty
                                                </Link>
                                                <span>{c.admins} admin{c.admins === 1 ? "" : "s"}</span>
                                                {!c.is_active && <span>Hidden from signup</span>}
                                                {c.student_alerts === false && <span>Attendance emails off</span>}
                                            </span>
                                        </span>
                                        <span className={dash.rowActions}>
                                            <button
                                                type="button"
                                                className={dash.ghostBtn}
                                                onClick={() => toggleAlerts(c)}
                                                aria-pressed={c.student_alerts !== false}
                                                title={
                                                    c.student_alerts === false
                                                        ? "Students here don't get low-attendance warning emails"
                                                        : "Students here get an email when a course drops below the minimum"
                                                }
                                            >
                                                <i className={`bx ${c.student_alerts === false ? "bx-bell-off" : "bx-bell"}`} aria-hidden="true" />
                                                {c.student_alerts === false ? "Emails off" : "Emails on"}
                                            </button>
                                            {superAdmin && (
                                                <>
                                                    <button type="button" className={dash.ghostBtn} onClick={() => toggleCollege(c)}>
                                                        {c.is_active ? "Hide" : "Show"}
                                                    </button>
                                                    <button type="button" className={dash.ghostBtn} onClick={() => collegeDialog(c)}>
                                                        Edit
                                                    </button>
                                                </>
                                            )}
                                        </span>
                                    </li>
                                ))}
                        </ul>
                    </section>

                    <div className={styles.columns} style={{ marginTop: 28 }}>
                        {/* ===== Departments ===== */}
                        <section aria-labelledby="dept-title">
                            <div className={styles.blockHead}>
                                <h2 id="dept-title">Departments ({departments.length})</h2>
                                {superAdmin && (
                                    <button type="button" className={dash.ghostBtn} onClick={() => departmentDialog(null)}>
                                        <i className="bx bx-plus" aria-hidden="true" />
                                        Add
                                    </button>
                                )}
                            </div>
                            <ul className={dash.list}>
                                {departments.map((d) => (
                                    <li key={d.id} className={`${styles.rowLine} ${d.is_active ? "" : styles.inactive}`}>
                                        <span className={dash.rowText}>
                                            <strong>
                                                {d.name} {d.code && <span className={ui.chip}>{d.code}</span>}
                                            </strong>
                                            <span>
                                                {d.people} {superAdmin ? "people" : "people here"}
                                                {!d.is_active && " · hidden from signup"}
                                            </span>
                                        </span>
                                        {superAdmin && (
                                            <span className={dash.rowActions}>
                                                <button type="button" className={dash.ghostBtn} onClick={() => toggleDepartment(d)}>
                                                    {d.is_active ? "Hide" : "Show"}
                                                </button>
                                                <button type="button" className={dash.ghostBtn} onClick={() => departmentDialog(d)}>
                                                    Edit
                                                </button>
                                            </span>
                                        )}
                                    </li>
                                ))}
                            </ul>
                            {!superAdmin && (
                                <p className={ui.note}>
                                    <i className="bx bx-info-circle" aria-hidden="true" />
                                    Departments are shared by every institution. Ask InClass to add one.
                                </p>
                            )}
                        </section>

                        {/* ===== Admins ===== */}
                        <section aria-labelledby="admins-title">
                            <div className={styles.blockHead}>
                                <h2 id="admins-title">Admins ({admins.length})</h2>
                                {superAdmin && (
                                    <button type="button" className={dash.ghostBtn} onClick={adminDialog}>
                                        <i className="bx bx-user-plus" aria-hidden="true" />
                                        Add admin
                                    </button>
                                )}
                            </div>
                            <ul className={dash.list}>
                                {admins.map((a) => (
                                    <li key={a.id}>
                                        <Link to={`/admin/people/${a.id}`} className={`${styles.rowLine} ${a.is_active ? "" : styles.inactive}`} style={{ color: "inherit", textDecoration: "none" }}>
                                            <span className={ui.avatar} aria-hidden="true">
                                                {(a.name || "?").charAt(0).toUpperCase()}
                                            </span>
                                            <span className={dash.rowText}>
                                                <strong>{a.name}</strong>
                                                <span>
                                                    {a.email} · {a.college || "every institution"}
                                                    {!a.is_active && " · disabled"}
                                                </span>
                                            </span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    </div>
                </>
            )}

            {dialog && <FormDialog {...dialog} onClose={() => setDialog(null)} />}
            <Toasts toasts={toasts} onRemove={removeToast} />
        </AdminShell>
    );
};

export default AdminInstitution;