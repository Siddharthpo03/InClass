import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { useTheme } from "../../contexts/ThemeContext";
import apiClient from "../../utils/apiClient";
import useDarkMode from "../../hooks/useDarkMode";
import fav from "../../assets/favicon.jpg";

// Same look as the sign-in page
import styles from "../Login/InClassLoginModern.module.css";

const NAMES = {
    low_attendance: "low attendance warnings",
    weekly_summary: "Monday summaries",
};

/**
 * Opened from the "Stop these emails" link at the bottom of a notification.
 * The link carries a signed token, so it works without signing in.
 */
const EmailSettings = () => {
    useDarkMode();
    const { isDarkMode, toggleTheme } = useTheme();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const token = params.get("token") || "";

    const [state, setState] = useState(token ? "working" : "missing"); // working | done | failed | missing
    const [result, setResult] = useState(null);
    const sent = useRef(false);

    useEffect(() => {
        if (!token || sent.current) return;
        sent.current = true; // once, even when React runs effects twice in development
        apiClient
            .post("/auth/email-settings/unsubscribe", { token })
            .then(({ data }) => {
                setResult(data);
                setState("done");
            })
            .catch(() => setState("failed"));
    }, [token]);

    const what = NAMES[result?.kind] || "these emails";

    const content = {
        working: ["One moment…", "Updating your email settings."],
        done: [
            "You're unsubscribed",
            `${result?.name ? `${result.name.split(" ")[0]}, you` : "You"} won't get ${what} any more.`,
        ],
        failed: [
            "This link didn't work",
            "It may be old or copied incompletely. You can change your emails from your profile after signing in.",
        ],
        missing: ["Email settings", "Sign in and open your profile to choose which emails you get."],
    }[state];

    return (
        <div className={`${styles.loginPage} ${isDarkMode ? styles.dark : ""}`}>
            <button
                type="button"
                className={styles.themeToggleFloating}
                onClick={toggleTheme}
                aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
            >
                <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} aria-hidden="true" />
            </button>

            <header className={styles.hero}>
                <button type="button" className={styles.heroBrand} onClick={() => navigate("/")} aria-label="InClass Home">
                    <img src={fav} alt="" className={styles.heroLogo} />
                    <span>InClass</span>
                </button>
                <p className={styles.heroTitle}>
                    Fewer emails.
                    <br />
                    <span>Your choice.</span>
                </p>
            </header>

            <div className={styles.loginWrapper}>
                <div className={styles.authCard}>
                    <div className={styles.brandHeader}>
                        <button type="button" className={styles.brandLogoBtn} onClick={() => navigate("/")} aria-label="InClass Home">
                            <span className={styles.brandWordmark}>
                                InClass<span className={styles.brandDot}>.</span>
                            </span>
                        </button>
                        <h1 className={styles.cardTitle}>{content[0]}</h1>
                        <p className={styles.cardSubtitle} role={state === "working" ? undefined : "status"}>
                            {content[1]}
                        </p>
                    </div>

                    {state === "working" ? (
                        <div style={{ display: "grid", placeItems: "center", padding: 24 }} aria-busy="true">
                            <span className={styles.spinner} />
                        </div>
                    ) : (
                        <div className={styles.form}>
                            {state === "done" && (
                                <div className={styles.successAlert}>
                                    <i className="bx bx-check-circle" aria-hidden="true" />
                                    <span>Changed your mind? Switch it back on in your profile, under Email.</span>
                                </div>
                            )}
                            <Link to="/login" className={styles.submitButton} style={{ textDecoration: "none" }}>
                                <span>Sign in to InClass</span>
                                <i className="bx bx-right-arrow-alt" aria-hidden="true" />
                            </Link>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default EmailSettings;