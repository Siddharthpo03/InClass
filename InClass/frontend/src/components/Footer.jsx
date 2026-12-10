import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useLanguage } from "../contexts/LanguageContext";
import fav from "../assets/favicon.jpg";
import styles from "./Footer.module.css";

// Link columns shown to visitors who are not logged in
const COLUMNS = [
  {
    title: "For Students",
    links: [
      ["Student Dashboard", "/student/dashboard"],
      ["How to Mark Attendance", "/help"],
      ["Student Guide", "/docs"],
      ["Get Help", "/support"],
      ["Features", "/features"],
    ],
  },
  {
    title: "For Faculty",
    links: [
      ["Faculty Dashboard", "/faculty/dashboard"],
      ["Faculty Guide", "/docs"],
      ["How to Take Attendance", "/help"],
      ["Support", "/support"],
      ["System Features", "/features"],
    ],
  },
  {
    title: "For Administrators",
    links: [
      ["Admin Dashboard", "/admin/dashboard"],
      ["Admin Guide", "/docs"],
      ["Integrations", "/developers"],
      ["Technical Support", "/support"],
      ["Report Issue", "/report"],
    ],
  },
  {
    title: "Resources",
    links: [
      ["Help Center", "/help"],
      ["Documentation", "/docs"],
      ["Updates", "/blog"],
      ["For developers", "/developers"],
      ["Newsletter", "/newsletter"],
    ],
  },
  {
    title: "Legal",
    links: [
      ["Terms of Use", "/terms"],
      ["Privacy Policy", "/privacy"],
      ["Cookie Policy", "/cookies"],
      ["Accessibility", "/accessibility"],
      ["Community Guidelines", "/guidelines"],
    ],
  },
  {
    title: "Company",
    links: [
      ["About Us", "/about"],
      ["Contact", "/contact"],
      ["Careers", "/careers"],
      ["Social Media", "/social"],
      ["Home", "/"],
    ],
  },
];

function useIsPhone() {
  const query = "(max-width: 768px)";
  const [isPhone, setIsPhone] = useState(
    () => typeof window !== "undefined" && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = (e) => setIsPhone(e.matches);
    setIsPhone(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return isPhone;
}

const Footer = () => {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [dropdownStyle, setDropdownStyle] = useState({});
  const languageRef = useRef(null);
  const isPhone = useIsPhone();
  const { t, currentLanguage, languages, setLocale } = useLanguage();

  // Desktop: place the language list next to its button (above or below, whichever fits)
  useEffect(() => {
    if (!languageOpen || isPhone || !languageRef.current) return;
    const btn = languageRef.current.querySelector("button");
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openDown = spaceBelow >= 280 || spaceBelow >= spaceAbove;
    if (openDown) {
      setDropdownStyle({
        position: "fixed",
        top: rect.bottom + 8,
        right: window.innerWidth - rect.right,
        left: "auto",
        bottom: "auto",
        maxHeight: `${Math.min(320, spaceBelow - 16)}px`,
      });
    } else {
      setDropdownStyle({
        position: "fixed",
        bottom: `${window.innerHeight - rect.top + 8}px`,
        right: window.innerWidth - rect.right,
        left: "auto",
        top: "auto",
        maxHeight: `${Math.min(320, spaceAbove - 16)}px`,
      });
    }
  }, [languageOpen, isPhone]);

  // Close on outside click and on Escape
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (languageRef.current && !languageRef.current.contains(e.target)) {
        const list = document.getElementById("footer-language-dropdown");
        if (list && list.contains(e.target)) return;
        setLanguageOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") setLanguageOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  // The phone sheet locks page scroll while it is open
  useEffect(() => {
    if (!languageOpen || !isPhone) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [languageOpen, isPhone]);

  useEffect(() => {
    const checkAuth = () => {
      const token = localStorage.getItem("inclass_token");
      setIsLoggedIn(!!token);
    };
    checkAuth();
    window.addEventListener("storage", checkAuth);
    const interval = setInterval(checkAuth, 1000);
    return () => {
      window.removeEventListener("storage", checkAuth);
      clearInterval(interval);
    };
  }, []);

  const closeLanguage = () => {
    setLanguageOpen(false);
    languageRef.current?.querySelector("button")?.focus();
  };

  const bottomLinks = [
    ["/about", t("about")],
    ["/accessibility", t("accessibility")],
    ["/terms", t("userAgreement")],
    ["/privacy", t("privacyPolicy")],
    ["/cookies", t("cookiePolicy")],
    ["/guidelines", t("communityGuidelines")],
  ];

  const renderLinks = (links) => (
    <ul className={styles.linkList}>
      {links.map(([label, path]) => (
        <li key={label}>
          <Link to={path}>{label}</Link>
        </li>
      ))}
    </ul>
  );

  return (
    <footer className={styles.footer}>
      <div className={styles.container}>
        {/* Main footer content - only when not logged in */}
        {!isLoggedIn && (
          <div className={styles.main}>
            <Link to="/" className={styles.brand} aria-label="InClass Home">
              <img src={fav} alt="" className={styles.brandLogo} />
              <span className={styles.brandName}>InClass</span>
            </Link>

            {isPhone ? (
              <div className={styles.accordions}>
                {COLUMNS.map((col) => (
                  <details key={col.title} className={styles.acc}>
                    <summary className={styles.accSummary}>
                      <span>{col.title}</span>
                      <i
                        className={`bx bx-chevron-down ${styles.accChevron}`}
                        aria-hidden="true"
                      />
                    </summary>
                    <div className={styles.accBody}>{renderLinks(col.links)}</div>
                  </details>
                ))}
              </div>
            ) : (
              <div className={styles.grid}>
                {COLUMNS.map((col) => (
                  <div key={col.title} className={styles.column}>
                    <h4 className={styles.columnTitle}>{col.title}</h4>
                    {renderLinks(col.links)}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Bottom bar - always shown */}
        <div className={styles.bottom}>
          <div className={styles.bottomTop}>
            <div className={styles.bottomLeft}>
              <img src={fav} alt="" className={styles.bottomLogo} />
              <span className={styles.copyright}>
                © {new Date().getFullYear()} Siddharth Pulugujja · InClass
              </span>
            </div>

            <div className={styles.languageWrapper} ref={languageRef}>
              <button
                type="button"
                className={styles.languageSelector}
                onClick={() => setLanguageOpen((o) => !o)}
                aria-expanded={languageOpen}
                aria-haspopup="listbox"
                aria-label={t("language")}
              >
                <i className="bx bx-globe" aria-hidden="true" />
                <span>{currentLanguage.nameNative}</span>
                <i
                  className={`bx bx-chevron-down ${languageOpen ? styles.chevronOpen : ""}`}
                  aria-hidden="true"
                />
              </button>

              {languageOpen &&
                createPortal(
                  <>
                    {isPhone && (
                      <div
                        className={styles.langScrim}
                        onClick={closeLanguage}
                        aria-hidden="true"
                      />
                    )}
                    <ul
                      id="footer-language-dropdown"
                      className={styles.langMenu}
                      role="listbox"
                      aria-label={t("language")}
                      style={isPhone ? undefined : dropdownStyle}
                    >
                      {isPhone && (
                        <li className={styles.langTitle} role="presentation">
                          {t("language")}
                        </li>
                      )}
                      {languages.map((lang) => {
                        const active = currentLanguage.code === lang.code;
                        return (
                          <li key={lang.code} role="presentation">
                            <button
                              type="button"
                              role="option"
                              aria-selected={active}
                              className={`${styles.langOption} ${active ? styles.langOptionActive : ""}`}
                              onClick={() => {
                                setLocale(lang.code);
                                closeLanguage();
                              }}
                            >
                              <span className={styles.langNative}>
                                {lang.nameNative}
                              </span>
                              <span className={styles.langName}>
                                {lang.name}
                              </span>
                              {active && (
                                <i
                                  className={`bx bx-check ${styles.langCheck}`}
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </>,
                  document.body,
                )}
            </div>
          </div>

          <nav className={styles.bottomLinks} aria-label="Legal and about">
            {bottomLinks.map(([path, label]) => (
              <Link key={path} to={path}>
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
};

export default Footer;