import React from "react";
import { Link, useNavigate } from "react-router-dom";

import { useTheme } from "../../contexts/ThemeContext";
import { useAuth } from "../../contexts/AuthContext";
import fav from "../../assets/favicon.jpg";

import styles from "./StudentShell.module.css";

export const STUDENT_NAV = [
    { id: "dashboard", label: "Home", long: "Home", icon: "bx-home-alt-2", to: "/student/dashboard" },
    { id: "attendance", label: "Attendance", long: "Attendance", icon: "bx-bar-chart-alt-2", to: "/student/attendance" },
    { id: "courses", label: "Courses", long: "Courses", icon: "bx-book", to: "/student/courses" },
    { id: "profile", label: "Profile", long: "Profile", icon: "bx-user", to: "/student/profile" },
];

const SESSION_KEYS = [
    "inclass_token",
    "inclass_user",
    "inclass_role",
    "user_role",
    "user_id",
    "pendingUserId",
    "userId",
];

export const clearStudentSession = () => {
    SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
    sessionStorage.clear();
};

/** Toasts shared by every student page. Render inside <StudentShell>. */
export const StudentToasts = ({ toasts = [], onRemove }) => (
    <div className={styles.toasts} aria-live="polite">
        {toasts.map((toast) => {
            const type = toast.type || "info";
            const icon =
                type === "success"
                    ? "bx-check"
                    : type === "error"
                        ? "bx-error"
                        : type === "warning"
                            ? "bx-error-circle"
                            : "bx-info-circle";

            return (
                <div
                    key={toast.id}
                    className={`${styles.toast} ${styles[`toast_${type}`] || ""}`}
                    role={type === "error" ? "alert" : "status"}
                >
                    <span className={styles.toastIcon}>
                        <i className={`bx ${icon}`} aria-hidden="true" />
                    </span>
                    <span className={styles.toastText}>{toast.message}</span>
                    {onRemove && (
                        <button
                            type="button"
                            className={styles.toastClose}
                            onClick={() => onRemove(toast.id)}
                            aria-label="Dismiss notification"
                        >
                            <i className="bx bx-x" aria-hidden="true" />
                        </button>
                    )}
                </div>
            );
        })}
    </div>
);

const StudentShell = ({ active, userName, children }) => {
    const navigate = useNavigate();
    const { isDarkMode, toggleTheme } = useTheme();

    // pages pass the name when they have it; otherwise use the signed-in profile
    const { user } = useAuth() || {};
    const displayName = userName || user?.name || "Student";
    const initial = displayName.trim().charAt(0).toUpperCase() || "S";

    const handleLogout = () => {
        clearStudentSession();
        navigate("/login");
    };

    const themeLabel = isDarkMode ? "Switch to light mode" : "Switch to dark mode";

    return (
        <div className={`${styles.shell} ${isDarkMode ? styles.dark : ""}`}>
            <aside className={styles.sidebar}>
                <Link to="/student/dashboard" className={styles.brand}>
                    <img src={fav} alt="" className={styles.brandLogo} />
                    <span>
                        <strong>InClass</strong>
                        <small>Student portal</small>
                    </span>
                </Link>

                <nav className={styles.sideNav} aria-label="Student navigation">
                    {STUDENT_NAV.map((item) => (
                        <Link
                            key={item.id}
                            to={item.to}
                            className={`${styles.sideLink} ${active === item.id ? styles.sideLinkActive : ""}`}
                            aria-current={active === item.id ? "page" : undefined}
                        >
                            <i className={`bx ${item.icon}`} aria-hidden="true" />
                            <span>{item.long}</span>
                        </Link>
                    ))}
                </nav>

                <div className={styles.sideFooter}>
                    <div className={styles.userChip}>
                        <span className={styles.avatar}>{initial}</span>
                        <span className={styles.userText}>
                            <strong>{displayName}</strong>
                            <small>Student</small>
                        </span>
                    </div>

                    <div className={styles.sideActions}>
                        <button type="button" className={styles.sideAction} onClick={toggleTheme}>
                            <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} aria-hidden="true" />
                            <span>{isDarkMode ? "Light mode" : "Dark mode"}</span>
                        </button>

                        <button type="button" className={`${styles.sideAction} ${styles.sideSignOut}`} onClick={handleLogout}>
                            <i className="bx bx-log-out" aria-hidden="true" />
                            <span>Sign out</span>
                        </button>
                    </div>
                </div>
            </aside>

            <div className={styles.main}>
                <header className={styles.mobileBar}>
                    <Link to="/student/dashboard" className={styles.mobileBrand}>
                        <img src={fav} alt="" className={styles.brandLogo} />
                        <strong>InClass</strong>
                    </Link>

                    <button
                        type="button"
                        className={styles.iconButton}
                        onClick={toggleTheme}
                        aria-label={themeLabel}
                        title={themeLabel}
                    >
                        <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} aria-hidden="true" />
                    </button>
                </header>

                <main className={styles.content}>{children}</main>
            </div>

            <nav
                className={styles.tabBar}
                aria-label="Student navigation"
                style={{ gridTemplateColumns: `repeat(${STUDENT_NAV.length}, 1fr)` }}
            >
                {STUDENT_NAV.map((item) => (
                    <Link
                        key={item.id}
                        to={item.to}
                        className={`${styles.tab} ${active === item.id ? styles.tabActive : ""}`}
                        aria-current={active === item.id ? "page" : undefined}
                    >
                        <span className={styles.tabIcon}>
                            <i className={`bx ${item.icon}`} aria-hidden="true" />
                        </span>
                        <span>{item.label}</span>
                    </Link>
                ))}
            </nav>
        </div>
    );
};

export default StudentShell;