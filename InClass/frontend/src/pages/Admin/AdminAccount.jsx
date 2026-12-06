import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import AdminShell, { clearAdminSession } from "../../components/admin/AdminShell";
import SecurityCard from "../../components/account/SecurityCard";
import { StudentToasts as Toasts } from "../../components/student/StudentShell";
import { useToasts } from "../Faculty/facultyKit";
import { adminApi } from "./adminKit";

import ui from "../Faculty/FacultyPages.module.css";
import styles from "./AdminPages.module.css";

// The signed-in admin's own account: who they are, what they can manage,
// password and recent sign-ins.
const AdminAccount = () => {
    const navigate = useNavigate();
    const { toasts, showToast, removeToast } = useToasts();
    const [me, setMe] = useState(null);

    useEffect(() => {
        adminApi
            .get("/inclass/admin/me")
            .then(({ data }) => setMe(data.admin))
            .catch(() => { });
    }, []);

    return (
        <AdminShell active="account" userName={me?.name}>
            <header className={ui.pageHead}>
                <div>
                    <p className={ui.eyebrow}>You</p>
                    <h1 className={ui.title}>Account</h1>
                </div>
            </header>

            <div className={styles.detailGrid}>
                <section className={styles.card} aria-labelledby="me-title">
                    <h2 id="me-title">Admin details</h2>
                    {me ? (
                        <dl className={styles.facts}>
                            <dt>Name</dt>
                            <dd>{me.name}</dd>
                            <dt>Email</dt>
                            <dd>{me.email}</dd>
                            <dt>Can manage</dt>
                            <dd>{me.superAdmin ? "Every institution (InClass admin)" : me.college?.name}</dd>
                        </dl>
                    ) : (
                        <div className={ui.skeleton} style={{ height: 90 }} />
                    )}
                    <p className={styles.actionNote}>
                        Signing in on a new computer or phone asks for a code sent to your email. Admin sign-ins last 12 hours.
                    </p>
                </section>

                {me && (
                    <SecurityCard
                        email={me.email}
                        onToast={showToast}
                        onSignedOutEverywhere={() => {
                            clearAdminSession();
                            navigate("/inclass/admin/login", { replace: true });
                        }}
                    />
                )}
            </div>

            <Toasts toasts={toasts} onRemove={removeToast} />
        </AdminShell>
    );
};

export default AdminAccount;