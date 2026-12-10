import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { adminApi } from "../../config/api";
import { useTheme } from "../../contexts/ThemeContext";
import { useAuth } from "../../contexts/AuthContext";
import fav from "../../assets/favicon.jpg";

// Admin portal frame: same look as the student and faculty portals (sidebar on desktop, tab bar on phones),
// so both sides of InClass look and feel like one product.
import styles from "../student/StudentShell.module.css";

export const ADMIN_NAV = [
    { id: "overview", label: "Home", long: "Overview", icon: "bx-home-alt-2", to: "/admin/dashboard" },
    { id: "approvals", label: "Approvals", long: "Faculty approvals", icon: "bx-user-check", to: "/admin/approvals" },
    { id: "people", label: "People", long: "People", icon: "bx-group", to: "/admin/people" },
    { id: "reports", label: "Reports", long: "Reports", icon: "bx-bar-chart-alt-2", to: "/admin/reports" },
    { id: "institution", label: "Institute", long: "Institution", icon: "bx-buildings", to: "/admin/institution" },
    // phones: the tab bar has room for five; these two are reached from the top bar and Home
    { id: "activity", label: "Activity", long: "Activity log", icon: "bx-list-ul", to: "/admin/activity", tab: false },
    // InClass admins only: messages from the public site's forms
    { id: "messages", label: "Messages", long: "Messages", icon: "bx-envelope", to: "/admin/messages", tab: false, superOnly: true },
    { id: "account", label: "Account", long: "Account", icon: "bx-user", to: "/admin/account", tab: false },
];
const TAB_NAV = ADMIN_NAV.filter((item) => item.tab !== false);

// Pages call this after approving/rejecting so the menu badge updates.
const APPROVALS_EVENT = "inclass:admin-approvals";
export const refreshAdminBadge = () => window.dispatchEvent(new Event(APPROVALS_EVENT));

/** Faculty accounts waiting for approval (menu badge) + who is signed in. */
function useAdminContext() {
    const [pending, setPending] = useState(0);
    const [me, setMe] = useState(null);
    useEffect(() => {
        let alive = true;
        const load = () =>
            adminApi
                .get("/inclass/admin/approvals", { params: { status: "pending" } })
                .then(({ data }) => alive && setPending(Number(data?.counts?.pending) || 0))
                .catch(() => { });
        load();
        adminApi
            .get("/inclass/admin/me")
            .then(({ data }) => alive && setMe(data?.admin || null))
            .catch(() => { });
        const id = setInterval(load, 60000);
        window.addEventListener(APPROVALS_EVENT, load);
        return () => {
            alive = false;
            clearInterval(id);
            window.removeEventListener(APPROVALS_EVENT, load);
        };
    }, []);
    return { pending, me };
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

export const clearAdminSession = () => {
    SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
    sessionStorage.clear();
};

const AdminShell = ({ active, userName, children }) => {
    const navigate = useNavigate();
    const { isDarkMode, toggleTheme } = useTheme();

    const { pending, me } = useAdminContext();
    const badgeFor = (id) => (id === "approvals" && pending > 0 ? (pending > 99 ? "99+" : String(pending)) : null);

    // pages pass the name when they have it; otherwise use the signed-in profile
    const { user } = useAuth() || {};
    const displayName = userName || me?.name || user?.name || "Admin";
    const scopeLabel = me ? (me.superAdmin ? "InClass admin" : me.college?.name || "Institution admin") : "Admin";
    const initial = displayName.trim().charAt(0).toUpperCase() || "F";
    const themeLabel = isDarkMode ? "Switch to light mode" : "Switch to dark mode";

    const handleLogout = () => {
        // Signing out never ends a running session: the server closes it on time.
        clearAdminSession();
        navigate("/inclass/admin/login");
    };

    return (
        <div className={`${styles.shell} ${isDarkMode ? styles.dark : ""}`}>
            <aside className={styles.sidebar}>
                <Link to="/admin/dashboard" className={styles.brand}>
                    <img src={fav} alt="" className={styles.brandLogo} />
                    <span>
                        <strong>InClass</strong>
                        <small>Admin portal</small>
                    </span>
                </Link>

                <nav className={styles.sideNav} aria-label="Admin navigation">
                    {ADMIN_NAV.filter((item) => !item.superOnly || me?.superAdmin).map((item) => (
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
                            <small title={scopeLabel}>{scopeLabel}</small>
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
                    <Link to="/admin/dashboard" className={styles.mobileBrand}>
                        <img src={fav} alt="" className={styles.brandLogo} />
                        <strong>InClass</strong>
                    </Link>

                    <span style={{ display: "flex", gap: 8 }}>
                        <Link
                            to="/admin/account"
                            className={styles.iconButton}
                            aria-label="Account"
                            title="Account"
                            aria-current={active === "account" ? "page" : undefined}
                        >
                            <i className="bx bx-user" aria-hidden="true" />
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
                style={{ gridTemplateColumns: `repeat(${TAB_NAV.length}, 1fr)` }}
                aria-label="Admin navigation"
            >
                {TAB_NAV.map((item) => (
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

export default AdminShell;