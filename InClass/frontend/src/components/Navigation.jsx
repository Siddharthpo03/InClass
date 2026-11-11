import React, { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { useTheme } from "../contexts/ThemeContext";
import { useAuth } from "../hooks/useAuth";
import fav from "../assets/favicon.jpg";
import styles from "./Navigation.module.css";

// On phones, students and faculty get a bottom tab bar (easy to reach with a thumb).
// Set to false to turn it off and use only the menu drawer.
const SHOW_TAB_BAR = true;

const PUBLIC_LINKS = [
  { to: "/", label: "Home", icon: "bx-home" },
  { to: "/features", label: "Features", icon: "bx-check-shield" },
  { to: "/about", label: "About", icon: "bx-info-circle" },
  { to: "/contact", label: "Contact", icon: "bx-envelope" },
];

const Navigation = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);
  const wasOpenRef = useRef(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { isDarkMode, toggleTheme } = useTheme();
  const { user, role, isAuthenticated, logout } = useAuth();

  // Hide on standalone full auth pages
  const normalizedPath = location.pathname.replace(/\/+$/, "").toLowerCase();
  const isAuthPage =
    normalizedPath === "/login" ||
    normalizedPath === "/register" ||
    normalizedPath === "/inclass/admin/login";

  const hasTabBar =
    SHOW_TAB_BAR &&
    !isAuthPage &&
    isAuthenticated &&
    (role === "student" || role === "faculty");

  // Close the drawer whenever the page changes
  useEffect(() => {
    setIsMenuOpen(false);
  }, [location.pathname]);

  // Drawer open: Escape closes it and the page behind stops scrolling
  useEffect(() => {
    if (!isMenuOpen) return undefined;

    const onKeyDown = (e) => {
      if (e.key === "Escape") setIsMenuOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isMenuOpen]);

  // Move focus into the drawer when it opens, and back to the menu button when it closes
  useEffect(() => {
    if (isMenuOpen) {
      wasOpenRef.current = true;
      closeButtonRef.current?.focus();
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      menuButtonRef.current?.focus();
    }
  }, [isMenuOpen]);

  // Tell the page when the bottom tab bar is present so content can leave room for it
  useEffect(() => {
    if (hasTabBar) document.body.dataset.tabbar = "true";
    else delete document.body.dataset.tabbar;
    return () => {
      delete document.body.dataset.tabbar;
    };
  }, [hasTabBar]);

  if (isAuthPage) {
    return null;
  }

  const closeMenu = () => setIsMenuOpen(false);

  const handleLogout = () => {
    logout();
    navigate("/login");
    setIsMenuOpen(false);
  };

  const getDashboardPath = () => {
    if (role === "faculty") return "/faculty/dashboard";
    if (role === "admin") return "/admin/dashboard";
    return "/student/dashboard";
  };

  const getProfilePath = () => {
    if (role === "faculty") return "/faculty/profile";
    return "/student/profile";
  };

  const getUserInitials = () => {
    if (!user?.name) return "U";
    const parts = user.name.trim().split(" ");
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return user.name.slice(0, 2).toUpperCase();
  };

  const path = location.pathname;
  const dashboardPath = getDashboardPath();
  const profilePath = getProfilePath();

  // One list drives the desktop links, the drawer and the tab bar
  const publicLinks = PUBLIC_LINKS.map((l) => ({
    ...l,
    drawerLabel: l.label,
    active: path === l.to,
  }));

  const authLinks = [
    {
      to: dashboardPath,
      label: "Dashboard",
      drawerLabel: "Dashboard",
      icon: "bx-grid-alt",
      active: path === dashboardPath,
    },
    ...(role === "student"
      ? [
        {
          to: "/student/register-courses",
          label: "Courses",
          drawerLabel: "Register Courses",
          icon: "bx-book-add",
          active: path === "/student/register-courses",
        },
      ]
      : []),
    ...(role === "faculty"
      ? [
        {
          to: "/faculty/courses",
          label: "Courses",
          drawerLabel: "My Courses",
          icon: "bx-book",
          active: path.startsWith("/faculty/courses"),
        },
        {
          to: "/faculty/sessions",
          label: "Sessions",
          drawerLabel: "Attendance Sessions",
          icon: "bx-calendar",
          active: path.startsWith("/faculty/sessions"),
        },
      ]
      : []),
  ];

  const profileLink = {
    to: profilePath,
    label: "Profile",
    drawerLabel: "Profile Settings",
    icon: "bx-user",
    active: path === profilePath,
  };

  const mainLinks = isAuthenticated ? authLinks : publicLinks;
  const drawerLinks = isAuthenticated ? [...authLinks, profileLink] : publicLinks;
  const tabItems = [...authLinks, profileLink];

  const themeLabel = isDarkMode
    ? "Switch to light mode"
    : "Switch to dark mode";

  return (
    <header className={styles.root}>
      <nav className={styles.bar} aria-label="Main Navigation">
        <Link
          to={isAuthenticated ? dashboardPath : "/"}
          className={styles.brand}
          aria-label="InClass Home"
        >
          <img src={fav} alt="" className={styles.brandLogo} />
          <span className={styles.brandName}>InClass</span>
        </Link>

        {/* Desktop links */}
        <ul className={styles.links}>
          {mainLinks.map((l) => (
            <li key={l.to}>
              <Link
                to={l.to}
                className={l.active ? styles.linkActive : undefined}
                aria-current={l.active ? "page" : undefined}
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>

        {/* Desktop actions */}
        <div className={styles.actions}>
          <Link
            to="/report"
            className={styles.report}
            title="Report an Issue"
          >
            <i className="bx bx-flag" aria-hidden="true" />
            <span>Report</span>
          </Link>

          {!isAuthenticated ? (
            <>
              <Link to="/login" className={`${styles.cta} ${styles.ctaGhost}`}>
                Login
              </Link>
              <Link
                to="/register"
                className={`${styles.cta} ${styles.ctaSolid}`}
              >
                Register
              </Link>
            </>
          ) : (
            <>
              <Link
                to={profilePath}
                className={styles.user}
                title="View Profile"
              >
                <span className={styles.avatar}>{getUserInitials()}</span>
                <span className={styles.userText}>
                  <span className={styles.userName}>
                    {user?.name || "Account"}
                  </span>
                  <span className={styles.userRole}>{role || "User"}</span>
                </span>
              </Link>
              <button
                type="button"
                className={styles.logout}
                onClick={handleLogout}
                title="Sign out of InClass"
              >
                <i className="bx bx-log-out" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </>
          )}
        </div>

        {/* Theme toggle + phone controls */}
        <div className={styles.controls}>
          {!isAuthenticated && (
            <Link to="/login" className={styles.phoneLogin}>
              Log in
            </Link>
          )}

          <button
            type="button"
            className={`${styles.iconBtn} ${styles.themeBtn}`}
            onClick={toggleTheme}
            aria-label={themeLabel}
            title={themeLabel}
          >
            <i
              className={isDarkMode ? "bx bx-sun" : "bx bx-moon"}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            ref={menuButtonRef}
            className={`${styles.iconBtn} ${styles.menuBtn}`}
            onClick={() => setIsMenuOpen(true)}
            aria-expanded={isMenuOpen}
            aria-controls="mobileMenu"
            aria-label="Open menu"
          >
            <i className="bx bx-menu" aria-hidden="true" />
          </button>
        </div>
      </nav>

      {/* Drawer backdrop */}
      <div
        className={`${styles.overlay} ${isMenuOpen ? styles.overlayOpen : ""}`}
        onClick={closeMenu}
        aria-hidden="true"
      />

      {/* Phone drawer */}
      <div
        className={`${styles.drawer} ${isMenuOpen ? styles.drawerOpen : ""}`}
        id="mobileMenu"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        aria-hidden={!isMenuOpen}
      >
        <div className={styles.drawerHead}>
          <span className={styles.drawerTitle}>Menu</span>
          <button
            type="button"
            ref={closeButtonRef}
            className={styles.iconBtn}
            onClick={closeMenu}
            aria-label="Close menu"
          >
            <i className="bx bx-x" aria-hidden="true" />
          </button>
        </div>

        {isAuthenticated && user && (
          <Link
            to={profilePath}
            className={styles.drawerUser}
            onClick={closeMenu}
          >
            <span className={`${styles.avatar} ${styles.avatarLarge}`}>
              {getUserInitials()}
            </span>
            <span className={styles.drawerUserText}>
              <span className={styles.drawerUserName}>{user.name}</span>
              <span className={styles.drawerUserEmail}>{user.email}</span>
              <span className={styles.userRole}>{role}</span>
            </span>
          </Link>
        )}

        <ul className={styles.drawerLinks}>
          {drawerLinks.map((l) => (
            <li key={l.to}>
              <Link
                to={l.to}
                onClick={closeMenu}
                className={l.active ? styles.drawerActive : undefined}
                aria-current={l.active ? "page" : undefined}
              >
                <i className={`bx ${l.icon}`} aria-hidden="true" />
                <span>{l.drawerLabel}</span>
              </Link>
            </li>
          ))}
        </ul>

        <div className={styles.drawerSection}>
          <Link
            to="/report"
            className={`${styles.drawerBtn} ${styles.drawerBtnQuiet}`}
            onClick={closeMenu}
          >
            <i className="bx bx-flag" aria-hidden="true" />
            <span>Report Issue</span>
          </Link>

          {!isAuthenticated ? (
            <>
              <Link
                to="/register"
                className={`${styles.drawerBtn} ${styles.drawerBtnSolid}`}
                onClick={closeMenu}
              >
                <i className="bx bx-user-plus" aria-hidden="true" />
                <span>Register</span>
              </Link>
              <Link
                to="/login"
                className={styles.drawerBtn}
                onClick={closeMenu}
              >
                <i className="bx bx-log-in" aria-hidden="true" />
                <span>Login</span>
              </Link>
            </>
          ) : (
            <button
              type="button"
              className={`${styles.drawerBtn} ${styles.drawerBtnDanger}`}
              onClick={handleLogout}
            >
              <i className="bx bx-log-out" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          )}
        </div>

        <div className={styles.drawerSection}>
          <div className={styles.themeRow}>
            <span>Theme</span>
            <button
              type="button"
              className={styles.themeRowBtn}
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
            >
              <i
                className={isDarkMode ? "bx bx-sun" : "bx bx-moon"}
                aria-hidden="true"
              />
              <span>{isDarkMode ? "Light Mode" : "Dark Mode"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Phone tab bar (students and faculty) */}
      {hasTabBar && (
        <nav className={styles.tabBar} aria-label="Quick navigation">
          {tabItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`${styles.tabItem} ${item.active ? styles.tabItemActive : ""
                }`}
              aria-current={item.active ? "page" : undefined}
            >
              <i className={`bx ${item.icon}`} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
};

export default Navigation;