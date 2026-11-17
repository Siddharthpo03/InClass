import React from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useTheme } from "../../contexts/ThemeContext";
import fav from "../../assets/favicon.jpg";

import styles from "./PendingApproval.module.css";

/**
 * Shown to faculty whose account is waiting for (or was refused) approval.
 * Route: /pending-approval  (public, no token needed)
 */
const PendingApproval = () => {
    const { isDarkMode, toggleTheme } = useTheme();
    const [params] = useSearchParams();
    const rejected = params.get("status") === "rejected";

    return (
        <main className={`${styles.page} ${isDarkMode ? styles.dark : ""}`}>
            <button
                type="button"
                className={styles.themeToggle}
                onClick={toggleTheme}
                aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
            >
                <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} aria-hidden="true" />
            </button>

            <section className={styles.card}>
                <img src={fav} alt="" className={styles.logo} />

                <span className={`${styles.icon} ${rejected ? styles.iconBad : ""}`}>
                    <i className={`bx ${rejected ? "bx-x-circle" : "bx-time-five"}`} aria-hidden="true" />
                </span>

                <h1>{rejected ? "Account not approved" : "Waiting for approval"}</h1>

                <p>
                    {rejected
                        ? "Your institute did not approve this faculty account. If you think this is a mistake, contact your department administrator."
                        : "Your face is enrolled and your account is created. An administrator at your institute needs to approve it before you can sign in. This usually takes a short while."}
                </p>

                {!rejected && (
                    <ol className={styles.steps}>
                        <li className={styles.done}>
                            <i className="bx bx-check" aria-hidden="true" /> Account created
                        </li>
                        <li className={styles.done}>
                            <i className="bx bx-check" aria-hidden="true" /> Face enrolled
                        </li>
                        <li className={styles.current}>
                            <i className="bx bx-time-five" aria-hidden="true" /> Institute approval
                        </li>
                    </ol>
                )}

                <Link to="/login" className={styles.button}>
                    Back to sign in
                </Link>
            </section>
        </main>
    );
};

export default PendingApproval;