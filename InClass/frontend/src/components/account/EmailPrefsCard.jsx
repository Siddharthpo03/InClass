import React, { useEffect, useState } from "react";

import apiClient from "../../utils/apiClient";
import styles from "../../pages/Student/InClassProfile.module.css";

// Which emails each role can get, in the words people see.
const KINDS = {
    student: [
        {
            key: "low_attendance",
            title: "Low attendance warning",
            text: "An email when a course drops below the minimum attendance, so you can catch up in time.",
        },
    ],
    faculty: [
        {
            key: "weekly_summary",
            title: "Monday summary",
            text: "Each Monday morning: last week's classes, attendance per course, and anything waiting for you.",
        },
    ],
};

/**
 * Email notifications on the profile. Security emails (sign-in codes,
 * new-device alerts, password resets) always go out and aren't listed here.
 */
const EmailPrefsCard = ({ role, onToast }) => {
    const kinds = KINDS[role] || [];
    const [settings, setSettings] = useState(null);
    const [saving, setSaving] = useState("");

    useEffect(() => {
        if (!kinds.length) return;
        apiClient
            .get("/auth/email-settings")
            .then(({ data }) => setSettings(data?.settings || {}))
            .catch(() => setSettings({}));
    }, [kinds.length]);

    if (!kinds.length) return null;

    const toggle = async (key) => {
        const value = !(settings?.[key] !== false);
        setSaving(key);
        setSettings((s) => ({ ...s, [key]: value })); // feels instant; undone below if it fails
        try {
            const { data } = await apiClient.put("/auth/email-settings", { [key]: value });
            setSettings(data?.settings || {});
            onToast?.(value ? "Turned on." : "Turned off. You can switch it back any time.", "success");
        } catch {
            setSettings((s) => ({ ...s, [key]: !value }));
            onToast?.("Couldn't save that. Try again.", "error");
        } finally {
            setSaving("");
        }
    };

    return (
        <section className={styles.card}>
            <div className={styles.cardHead}>
                <div>
                    <span className={styles.sectionLabel}>Notifications</span>
                    <h2>Email</h2>
                </div>
            </div>

            <ul className={styles.prefList}>
                {kinds.map((k) => {
                    const on = settings ? settings[k.key] !== false : true;
                    return (
                        <li key={k.key} className={styles.prefRow}>
                            <span>
                                <strong id={`pref-${k.key}`}>{k.title}</strong>
                                <small>{k.text}</small>
                            </span>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={on}
                                aria-labelledby={`pref-${k.key}`}
                                className={`${styles.switch} ${on ? styles.switchOn : ""}`}
                                onClick={() => void toggle(k.key)}
                                disabled={!settings || saving === k.key}
                            >
                                <span />
                            </button>
                        </li>
                    );
                })}
            </ul>
            <p className={styles.fieldNote}>
                <i className="bx bx-shield" aria-hidden="true" />
                Sign-in codes and security alerts are always sent.
            </p>
        </section>
    );
};

export default EmailPrefsCard;