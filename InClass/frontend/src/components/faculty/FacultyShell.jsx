import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import { useTheme } from "../../contexts/ThemeContext";
import { useAuth } from "../../contexts/AuthContext";
import fav from "../../assets/favicon.jpg";

// Same frame as the student portal (sidebar on desktop, tab bar on phones),
// so both sides of InClass look and feel like one product.
import styles from "../student/StudentShell.module.css";

export const FACULTY_NAV = [
    { id: "dashboard", label: "Home", long: "Home", icon: "bx-home-alt-2", to: "/faculty/dashboard" },
    { id: "courses", label: "Courses", long: "Courses", icon: "bx-book", to: "/faculty/courses" },
    { id: "sessions", label: "Sessions", long: "Sessions", icon: "bx-calendar-check", to: "/faculty/sessions" },
    { id: "requests", label: "Requests", long: "Requests", icon: "bx-bell", to: "/faculty/requests" },
    { id: "profile", label: "Profile", long: "Profile", icon: "bx-user", to: "/faculty/profile" },
];

// Pages call this after approving/declining so the menu badge updates.
const INBOX_EVENT = "inclass:faculty-inbox";
export const refreshFacultyInbox = () => window.dispatchEvent(new Event(INBOX_EVENT));

/** Join + attendance requests waiting (menu badge). Refreshes every minute. */
function useInboxCount() {
    const [count, setCount] = useState(0);
    useEffect(() => {
        let alive = true;
        const load = () =>
            apiClient
                .get("/faculty/inbox-count")
                .then(({ data }) => alive && setCount(Number(data?.total) || 0))
                .catch(() => { });
        load();
        const id = setInterval(load, 60000);
        window.addEventListener(INBOX_EVENT, load);
        return () => {
            alive = false;
            clearInterval(id);
            window.removeEventListener(INBOX_EVENT, load);
        };
    }, []);
    return count;
}

const SESSION_KEYS = [
    "inclass_token",
    "inclass_user",
    "inclass_role",
    "user_role",
    "user_id",
    "activeSession",
    "sessionTimer",
    "sessionStartTime",
];

export const clearFacultySession = () => {
    SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
    sessionStorage.clear();
};

const FacultyShell = ({ active, userName, children }) => {
    const navigate = useNavigate();
    const { isDarkMode, toggleTheme } = useTheme();

    const inbox = useInboxCount();
    const badgeFor = (id) => (id === "requests" && inbox > 0 ? (inbox > 99 ? "99+" : String(inbox)) : null);

    // pages pass the name when they have it; otherwise use the signed-in profile
    const { user } = useAuth() || {};
    const displayName = userName || user?.name || "Faculty";
    const initial = displayName.trim().charAt(0).toUpperCase() || "F";
    const themeLabel = isDarkMode ? "Switch to light mode" : "Switch to dark mode";

    const handleLogout = () => {
        // Signing out never ends a running session: the server closes it on time.
        clearFacultySession();
        navigate("/login");
    };

    return (
        <div className={`${styles.shell} ${isDarkMode ? styles.dark : ""}`}>
            <aside className={styles.sidebar}>
                <Link to="/faculty/dashboard" className={styles.brand}>
                    <img src={fav} alt="" className={styles.brandLogo} />
                    <span>
                        <strong>InClass</strong>
                        <small>Faculty portal</small>
                    </span>
                </Link>

                <nav className={styles.sideNav} aria-label="Faculty navigation">
                    {FACULTY_NAV.map((item) => (
                        <Link
                            key={item.id}
                            to={item.to}
                            className={`${styles.sideLink} ${active === item.id ? styles.sideLinkActive : ""}`}
                            aria-current={active === item.id ? "page" : undefined}
                        >
                            <i className={`bx ${item.icon}`} aria-hidden="true" />
                            <span>{item.long}</span>
                            {badgeFor(item.id) && (
                                <span className={styles.navBadge} aria-label={`${badgeFor(item.id)} waiting`}>
                                    {badgeFor(item.id)}
                                </span>
                            )}
                        </Link>
                    ))}
                </nav>

                <div className={styles.sideFooter}>
                    <div className={styles.userChip}>
                        <span className={styles.avatar}>{initial}</span>
                        <span className={styles.userText}>
                            <strong>{displayName}</strong>
                            <small>Faculty</small>
                        </span>
                    </div>

                    <div className={styles.sideActions}>
                        <button type="button" className={styles.sideAction} onClick={toggleTheme}>
                            <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} aria-hidden="true" />
                            <span>{isDarkMode ? "Light mode" : "Dark mode"}</span>
                        </button>

                        <button
                            type="button"
                            className={`${styles.sideAction} ${styles.sideSignOut}`}
                            onClick={handleLogout}
                        >
                            <i className="bx bx-log-out" aria-hidden="true" />
                            <span>Sign out</span>
                        </button>
                    </div>
                </div>
            </aside>

            <div className={styles.main}>
                <header className={styles.mobileBar}>
                    <Link to="/faculty/dashboard" className={styles.mobileBrand}>
                        <img src={fav} alt="" className={styles.brandLogo} />
                        <strong>InClass</strong>
                    </Link>

                    <span style={{ display: "flex", gap: 8 }}>
                        <button
                            type="button"
                            className={styles.iconButton}
                            onClick={toggleTheme}
                            aria-label={themeLabel}
                            title={themeLabel}
                        >
                            <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            className={styles.iconButton}
                            onClick={handleLogout}
                            aria-label="Sign out"
                            title="Sign out"
                        >
                            <i className="bx bx-log-out" aria-hidden="true" />
                        </button>
                    </span>
                </header>

                <main className={styles.content}>{children}</main>
            </div>

            <nav
                className={styles.tabBar}
                style={{ gridTemplateColumns: `repeat(${FACULTY_NAV.length}, 1fr)` }}
                aria-label="Faculty navigation"
            >
                {FACULTY_NAV.map((item) => (
                    <Link
                        key={item.id}
                        to={item.to}
                        className={`${styles.tab} ${active === item.id ? styles.tabActive : ""}`}
                        aria-current={active === item.id ? "page" : undefined}
                    >
                        <span className={styles.tabIcon}>
                            <i className={`bx ${item.icon}`} aria-hidden="true" />
                            {badgeFor(item.id) && (
                                <span className={styles.tabBadge} aria-label={`${badgeFor(item.id)} waiting`}>
                                    {badgeFor(item.id)}
                                </span>
                            )}
                        </span>
                        <span>{item.label}</span>
                    </Link>
                ))}
            </nav>
        </div>
    );
};

export default FacultyShell;