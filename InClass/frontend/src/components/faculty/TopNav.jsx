import React from "react";
import { useNavigate } from "react-router-dom";
import { useTheme } from "../../contexts/ThemeContext";
import fav from "../../assets/favicon.jpg";
import styles from "./TopNav.module.css";

/**
 * TopNav - Faculty dashboard top navigation bar
 * @param {Object} props
 * @param {Object} props.profile - Faculty profile object
 * @param {Function} props.onLogout - Logout handler
 */
const TopNav = ({ profile, onLogout }) => {
  const navigate = useNavigate();
  const { isDarkMode, toggleTheme } = useTheme();

  return (
    <nav
      className={styles.topNav}
      role="navigation"
      aria-label="Main navigation"
    >
      <div className={styles.navContent}>
        <div className={styles.logoSection}>
          <button
            className={styles.logoButton}
            onClick={() => navigate("/faculty/dashboard")}
            aria-label="Go to dashboard"
          >
            <img
              src={fav}
              alt="InClass Logo"
              className={styles.logoImage}
            />
            <span className={styles.logoText}>InClass</span>
          </button>
        </div>

        <div className={styles.navActions}>
          <button
            type="button"
            className={styles.themeToggle}
            onClick={toggleTheme}
            aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
            title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
          >
            <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} aria-hidden="true" />
          </button>
          {profile && (
            <div className={styles.profileSection}>
              <div className={styles.profileInfo}>
                <span className={styles.profileName}>{profile.name}</span>
                <span className={styles.profileRole}>{profile.role}</span>
              </div>
            </div>
          )}
          <button
            className={styles.logoutButton}
            onClick={() => onLogout?.()}
            aria-label="Logout"
            type="button"
          >
            <i className="bx bx-log-out" aria-hidden="true"></i>
            <span>Logout</span>
          </button>
        </div>
      </div>
    </nav>
  );
};

export default React.memo(TopNav);
