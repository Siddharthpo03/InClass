import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Navigation from "../components/Navigation";
import Footer from "../components/Footer";
import useDarkMode from "../hooks/useDarkMode";
import apiClient from "../utils/apiClient";
import logo from "../assets/Logo1.jpg";
import darkLogo from "../assets/darK_logo.webp";
import styles from "./Homepage.module.css";

/* ------------------------------------------------------------------ */
/*  Phone detection                                                    */
/*  Phones get their own layout (not just a squeezed desktop page).    */
/* ------------------------------------------------------------------ */
const PHONE_QUERY = "(max-width: 768px)";

const useIsPhone = () => {
  const [isPhone, setIsPhone] = useState(() =>
    typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia(PHONE_QUERY).matches
      : false,
  );

  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(PHONE_QUERY);
    const onChange = (e) => setIsPhone(e.matches);
    setIsPhone(mq.matches);
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", onChange);
      else mq.removeListener(onChange);
    };
  }, []);

  return isPhone;
};

/* ------------------------------------------------------------------ */
/*  Live session board                                                 */
/*  A 30-second loop: a new code appears, seats fill as students       */
/*  check in, one proxy attempt is blocked. Purely illustrative.       */
/* ------------------------------------------------------------------ */
const WINDOW_MS = 30000;
const SEAT_COUNT = 30;
const BLOCKED_SEAT = 13; // seat 14
// Each seat gets a fixed arrival point (0..1) inside the loop.
const ARRIVALS = Array.from(
  { length: SEAT_COUNT },
  (_, i) => (((i * 13) % SEAT_COUNT) / SEAT_COUNT) * 0.86 + 0.03,
);

const pad = (n) => String(n).padStart(2, "0");

const sessionCode = (windowIndex) => {
  const n = ((windowIndex * 7919 + 104729) % 900000) + 100000;
  const s = String(n);
  return [s.slice(0, 3), s.slice(3)];
};

function SessionBoard({ now, brandLogo, compact = false }) {
  const elapsed = now % WINDOW_MS;
  const progress = elapsed / WINDOW_MS;
  const [codeA, codeB] = sessionCode(Math.floor(now / WINDOW_MS));
  const secondsLeft = Math.max(0, Math.ceil((WINDOW_MS - elapsed) / 1000));
  const blockedNow = progress >= 0.48 && progress < 0.62;
  const restarting = elapsed < 1200;

  let present = 0;
  let latestSeat = -1;
  let latestAt = -1;

  const seats = ARRIVALS.map((at, i) => {
    if (i === BLOCKED_SEAT) return blockedNow ? "blocked" : "empty";
    if (at <= progress) {
      present += 1;
      if (at > latestAt) {
        latestAt = at;
        latestSeat = i;
      }
      return "present";
    }
    return "empty";
  });

  let event = "Waiting for the first check-in";
  let eventIsStop = false;
  if (blockedNow) {
    event = `Seat ${pad(BLOCKED_SEAT + 1)} blocked: device not recognised`;
    eventIsStop = true;
  } else if (latestSeat >= 0) {
    event = `Seat ${pad(latestSeat + 1)} checked in`;
  }

  return (
    <div
      className={`${styles.board} ${compact ? styles.boardCompact : ""}`}
      role="img"
      aria-label="Illustration of a live class session: a session code counting down while seats in a classroom fill as students check in"
    >
      <div className={styles.boardTop}>
        <img src={brandLogo} alt="" className={styles.boardLogo} />
        <span className={styles.boardName}>Data Structures</span>
        <span className={styles.live}>
          <span className={styles.liveDot} />
          Session open
        </span>
      </div>

      <div className={styles.codeBlock}>
        <p className={styles.codeLabel}>Session code</p>
        <p className={styles.code}>
          <span>{codeA}</span>
          <span>{codeB}</span>
        </p>
      </div>

      <div className={styles.timer}>
        <div className={styles.timerBar}>
          <span
            className={styles.timerFill}
            style={{
              width: `${(1 - progress) * 100}%`,
              transition: restarting ? "none" : undefined,
            }}
          />
        </div>
        <span className={styles.timerText}>Expires in 0:{pad(secondsLeft)}</span>
      </div>

      <div className={styles.room}>
        <p className={styles.frontLabel}>Front of room</p>
        <div className={styles.seats}>
          {seats.map((state, i) => (
            <span
              key={i}
              className={`${styles.seat} ${state === "present"
                  ? styles.seatPresent
                  : state === "blocked"
                    ? styles.seatBlocked
                    : ""
                }`}
            />
          ))}
        </div>
      </div>

      <div className={styles.boardFoot}>
        <span className={styles.count}>
          <strong>{present}</strong> of {SEAT_COUNT} present
        </span>
        <span className={eventIsStop ? styles.eventStop : undefined}>
          {event}
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Static content                                                     */
/* ------------------------------------------------------------------ */
const CHECKS = [
  {
    title: "The code is still valid",
    text: "Faculty open a session and students get a limited window to enter its code. Late or reused codes are rejected.",
  },
  {
    title: "The device is recognised",
    text: "Every check-in is matched to the student's own device, so passing a code to a friend does nothing.",
  },
  {
    title: "The biometric matches",
    text: "Encrypted biometrics and WebAuthn confirm the person, not just the phone in their hand.",
  },
];

// pass | fail | skip (skip = not reached because an earlier check failed)
const REGISTER = [
  { seat: "03", checks: ["pass", "pass", "pass"], result: "Present", ok: true },
  { seat: "08", checks: ["pass", "pass", "pass"], result: "Present", ok: true },
  {
    seat: "14",
    checks: ["pass", "fail", "skip"],
    result: "Device not recognised",
    ok: false,
  },
  {
    seat: "19",
    checks: ["fail", "skip", "skip"],
    result: "Code expired",
    ok: false,
  },
  {
    seat: "22",
    checks: ["pass", "pass", "fail"],
    result: "Biometric mismatch",
    ok: false,
  },
  { seat: "25", checks: ["pass", "pass", "pass"], result: "Present", ok: true },
];

const CHECK_LABELS = ["Code", "Device", "Biometric"];

const STEPS = [
  {
    title: "Faculty open a session",
    text: "Start in seconds and share the session code with the class.",
  },
  {
    title: "Students enter the code",
    text: "One code, one tap. No sheets to pass around.",
  },
  {
    title: "The checks run",
    text: "Code, device and biometric are verified before anyone is marked.",
  },
  {
    title: "The roster updates live",
    text: "Faculty watch check-ins arrive and download clean records afterwards.",
  },
];

const ROLES = [
  {
    title: "Students",
    tab: "Students",
    text: "Never lose attendance to a paper sheet again. See exactly where you stand, in real time.",
    points: [
      "Join a session with one code",
      "See your attendance as it happens",
      "Review your full history",
    ],
    cta: "Student login",
  },
  {
    title: "Faculty",
    tab: "Faculty",
    text: "Start a session in seconds, watch live check-ins, and keep records ready for audits or grading.",
    points: [
      "Register and manage your courses",
      "Generate time-restricted codes",
      "Download clean, structured records",
    ],
    cta: "Faculty login",
  },
  {
    title: "Admins",
    tab: "Admins",
    text: "Centralised visibility across departments, courses and campuses, with secure, exportable data.",
    points: [
      "See every department and course",
      "Manage users and permissions",
      "Export data securely",
    ],
    cta: "Admin login",
  },
];

const DASHBOARDS = {
  student: {
    label: "Student",
    fallbackName: "Student",
    subtitle:
      "Your attendance dashboard is ready. Mark your presence and track your progress.",
    hint: "Mark attendance and view your history",
    path: "/student/dashboard",
    items: [
      {
        icon: "bx-calendar-check",
        title: "Active sessions",
        text: "Check for available attendance codes",
      },
      {
        icon: "bx-time",
        title: "Quick access",
        text: "Mark attendance in seconds",
      },
      {
        icon: "bx-bar-chart-alt-2",
        title: "Track progress",
        text: "View your attendance history",
      },
    ],
  },
  faculty: {
    label: "Faculty",
    fallbackName: "Professor",
    subtitle:
      "Manage your courses, generate attendance sessions, and track student presence efficiently.",
    hint: "Start a session and see your roster",
    path: "/faculty/dashboard",
    items: [
      {
        icon: "bx-book-open",
        title: "Course management",
        text: "Register and manage your courses",
      },
      {
        icon: "bx-qr-scan",
        title: "Session codes",
        text: "Generate time-restricted codes",
      },
      {
        icon: "bx-group",
        title: "Student roster",
        text: "View and manage attendance",
      },
    ],
  },
  admin: {
    label: "Administrator",
    fallbackName: "Administrator",
    subtitle:
      "System overview and management. Monitor all activity, manage users and keep the system in good order.",
    hint: "Manage users and see system stats",
    path: "/admin/dashboard",
    items: [
      {
        icon: "bx-shield",
        title: "System control",
        text: "Manage users and permissions",
      },
      {
        icon: "bx-line-chart",
        title: "Analytics",
        text: "View system-wide statistics",
      },
      {
        icon: "bx-cog",
        title: "Settings",
        text: "Configure system parameters",
      },
    ],
  },
};

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
};

/* ------------------------------------------------------------------ */
/*  Shared blocks (used by both desktop and phone layouts)             */
/* ------------------------------------------------------------------ */
function CheckList({ compact = false }) {
  return (
    <ol
      className={`${styles.checkList} ${compact ? styles.checkListCompact : ""}`}
    >
      {CHECKS.map((c) => (
        <li key={c.title} className={styles.checkItem}>
          <h3 className={styles.checkTitle}>{c.title}</h3>
          <p className={styles.checkText}>{c.text}</p>
        </li>
      ))}
    </ol>
  );
}

function FlowList({ vertical = false }) {
  return (
    <ol className={`${styles.flow} ${vertical ? styles.flowVertical : ""}`}>
      {STEPS.map((s) => (
        <li key={s.title} className={styles.flowItem}>
          <h3 className={styles.flowTitle}>{s.title}</h3>
          <p className={styles.flowText}>{s.text}</p>
        </li>
      ))}
    </ol>
  );
}

function Mark({ state }) {
  if (state === "pass") {
    return (
      <span className={`${styles.mark} ${styles.markPass}`}>
        <i className="bx bx-check" aria-hidden="true" />
        <span className={styles.srOnly}>Passed</span>
      </span>
    );
  }
  if (state === "fail") {
    return (
      <span className={`${styles.mark} ${styles.markFail}`}>
        <i className="bx bx-x" aria-hidden="true" />
        <span className={styles.srOnly}>Failed</span>
      </span>
    );
  }
  return (
    <span className={`${styles.mark} ${styles.markSkip}`}>
      <span aria-hidden="true">&ndash;</span>
      <span className={styles.srOnly}>Not checked</span>
    </span>
  );
}

function Register({ stacked = false }) {
  return (
    <figure
      className={`${styles.register} ${stacked ? styles.registerStacked : ""}`}
    >
      <div className={styles.registerScroll}>
        {/* Explicit roles keep table semantics when the table is restyled into stacked rows */}
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Seat</th>
              <th scope="col">Code</th>
              <th scope="col">Device</th>
              <th scope="col">Biometric</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {REGISTER.map((row) => (
              <tr key={row.seat}>
                <th scope="row" className={styles.seatCell}>
                  {row.seat}
                </th>
                {row.checks.map((state, i) => (
                  <td key={i} data-label={CHECK_LABELS[i]}>
                    <Mark state={state} />
                  </td>
                ))}
                <td>
                  <span
                    className={`${styles.result} ${row.ok ? styles.resultOk : styles.resultStop
                      }`}
                  >
                    {row.result}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className={styles.registerNote}>
        Sample check-ins from one session. A failed check stops the attempt, so
        later checks never run.
      </figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */
const Homepage = () => {
  useDarkMode();
  const isPhone = useIsPhone();
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userRole, setUserRole] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [roleTab, setRoleTab] = useState(0);
  const navigate = useNavigate();

  // Sync dark mode state for toggle display
  useEffect(() => {
    const savedDarkMode = localStorage.getItem("darkMode");
    const prefersDark = window.matchMedia(
      "(prefers-color-scheme: dark)",
    ).matches;
    const shouldBeDark =
      savedDarkMode !== null ? savedDarkMode === "true" : prefersDark;
    setIsDarkMode(shouldBeDark);
  }, []);

  // Check if user is logged in and fetch profile
  useEffect(() => {
    const checkAuth = async () => {
      const token = localStorage.getItem("inclass_token");
      const role = localStorage.getItem("user_role");

      if (token && role) {
        setIsLoggedIn(true);
        setUserRole(role);

        try {
          const response = await apiClient.get("/auth/profile");
          setUserProfile(response.data);
        } catch (error) {
          console.error("Failed to fetch profile:", error);
          localStorage.removeItem("inclass_token");
          localStorage.removeItem("user_role");
          setIsLoggedIn(false);
          setUserRole(null);
        }
      }
      setLoading(false);
    };

    checkAuth();
  }, []);

  // Listen for dark mode changes without polling
  useEffect(() => {
    const checkDarkMode = () => {
      setIsDarkMode(document.body.classList.contains("darkMode"));
    };

    checkDarkMode();

    const observer = new MutationObserver(() => checkDarkMode());
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => observer.disconnect();
  }, []);

  const dashboard = isLoggedIn && userRole ? DASHBOARDS[userRole] : null;
  const showLanding = !loading && !dashboard;

  // Drive the session board only while a landing page is on screen
  useEffect(() => {
    if (!showLanding) return undefined;

    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (reduceMotion) {
      // Freeze on a mid-session frame instead of animating
      setNow(Math.floor(Date.now() / WINDOW_MS) * WINDOW_MS + WINDOW_MS * 0.72);
      return undefined;
    }

    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [showLanding]);

  const handleNavigation = (path) => (e) => {
    if (e && e.preventDefault) {
      e.preventDefault();
    }
    navigate(path);
  };

  const scrollToChecks = () => {
    document
      .getElementById("how-it-works")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const brandLogo = isDarkMode ? darkLogo : logo;

  const todayLabel = () =>
    new Date().toLocaleDateString(undefined, {
      weekday: "long",
      day: "numeric",
      month: "long",
    });

  /* ================================================================ */
  /*  PHONE LAYOUT                                                    */
  /* ================================================================ */

  // Phone, logged out: one compact screen, details tucked into sections
  const renderPhoneLanding = () => {
    const role = ROLES[roleTab];

    return (
      <>
        <section className={styles.pHero}>
          <div className={styles.dots} aria-hidden="true" />
          <h1 className={styles.pTitle}>
            <span>No proxy.</span>
            <span className={styles.heroTitleMuted}>Just presence.</span>
          </h1>
          <p className={styles.pLede}>
            Attendance that only counts when you&rsquo;re really in the room.
          </p>
          <SessionBoard now={now} brandLogo={brandLogo} compact />
        </section>

        <section className={styles.pSheet} aria-label="How InClass works">
          <div className={styles.accGroup}>
            <details className={styles.acc}>
              <summary className={styles.accSummary}>
                <span>How check-ins are verified</span>
                <i
                  className={`bx bx-chevron-down ${styles.accChevron}`}
                  aria-hidden="true"
                />
              </summary>
              <div className={styles.accBody}>
                <p className={styles.accIntro}>
                  Sharing a code or lending a phone doesn&rsquo;t get anyone
                  marked present. Every check-in passes three checks, in order.
                </p>
                <CheckList compact />
                <Register stacked />
              </div>
            </details>

            <details className={styles.acc}>
              <summary className={styles.accSummary}>
                <span>A class, start to finish</span>
                <i
                  className={`bx bx-chevron-down ${styles.accChevron}`}
                  aria-hidden="true"
                />
              </summary>
              <div className={styles.accBody}>
                <FlowList vertical />
              </div>
            </details>
          </div>

          <div className={styles.pSection}>
            <h2 className={styles.pH2}>Who is it for?</h2>
            <div className={styles.tabs} role="tablist" aria-label="Choose a role">
              {ROLES.map((r, i) => (
                <button
                  key={r.title}
                  type="button"
                  role="tab"
                  id={`role-tab-${i}`}
                  aria-selected={i === roleTab}
                  aria-controls="role-panel"
                  className={`${styles.tab} ${i === roleTab ? styles.tabActive : ""}`}
                  onClick={() => setRoleTab(i)}
                >
                  {r.tab}
                </button>
              ))}
            </div>
            <div
              className={styles.tabPanel}
              role="tabpanel"
              id="role-panel"
              aria-labelledby={`role-tab-${roleTab}`}
            >
              <p className={styles.roleText}>{role.text}</p>
              <ul className={styles.roleList}>
                {role.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnGhost} ${styles.btnBlock}`}
                onClick={handleNavigation("/login")}
              >
                {role.cta}
              </button>
            </div>
          </div>
        </section>

        {/* Always in thumb reach */}
        <div className={styles.dock}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            onClick={handleNavigation("/login")}
          >
            Login / Register
          </button>
        </div>
      </>
    );
  };

  // Phone, logged in: app-style home, main action at the bottom (thumb zone)
  const renderPhoneHome = (cfg) => {
    const name = userProfile?.name || cfg.fallbackName;

    return (
      <section className={styles.pHome}>
        <div className={styles.dots} aria-hidden="true" />
        <div>
          <p className={styles.pHomeMeta}>
            {cfg.label}, {todayLabel()}
          </p>
          <h1 className={styles.pHomeTitle}>
            <span className={styles.dashHello}>{greeting()},</span>
            <span>{name}</span>
          </h1>
          <p className={styles.pHomeSub}>{cfg.subtitle}</p>
        </div>

        <ul className={`${styles.dashList} ${styles.dashListCompact}`}>
          {cfg.items.map((item) => (
            <li key={item.title} className={styles.dashItem}>
              <i
                className={`bx ${item.icon} ${styles.dashIcon}`}
                aria-hidden="true"
              />
              <div>
                <h2 className={styles.dashItemTitle}>{item.title}</h2>
                <p className={styles.dashItemText}>{item.text}</p>
              </div>
            </li>
          ))}
        </ul>

        <button
          type="button"
          className={styles.actionCard}
          onClick={handleNavigation(cfg.path)}
        >
          <span>
            <span className={styles.actionTitle}>Open dashboard</span>
            <span className={styles.actionHint}>{cfg.hint}</span>
          </span>
          <i
            className={`bx bx-right-arrow-alt ${styles.actionArrow}`}
            aria-hidden="true"
          />
        </button>
      </section>
    );
  };

  /* ================================================================ */
  /*  DESKTOP / TABLET LAYOUT                                         */
  /* ================================================================ */

  // Role dashboard (student, faculty, admin)
  const renderDashboard = (cfg) => {
    const name = userProfile?.name || cfg.fallbackName;

    return (
      <section className={styles.dash}>
        <div className={styles.dots} aria-hidden="true" />
        <div className={styles.shell}>
          <p className={styles.dashMeta}>
            {cfg.label}, {todayLabel()}
          </p>
          <h1 className={styles.dashTitle}>
            <span className={styles.dashHello}>{greeting()},</span>
            <span>{name}</span>
          </h1>

          <div className={styles.dashGrid}>
            <div>
              <p className={styles.lede}>{cfg.subtitle}</p>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                onClick={handleNavigation(cfg.path)}
              >
                Open dashboard
              </button>
            </div>

            <ul className={styles.dashList}>
              {cfg.items.map((item) => (
                <li key={item.title} className={styles.dashItem}>
                  <i
                    className={`bx ${item.icon} ${styles.dashIcon}`}
                    aria-hidden="true"
                  />
                  <div>
                    <h2 className={styles.dashItemTitle}>{item.title}</h2>
                    <p className={styles.dashItemText}>{item.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    );
  };

  // Landing page (not logged in)
  const renderLanding = () => (
    <>
      <section className={styles.hero}>
        <div className={styles.dots} aria-hidden="true" />
        <div className={styles.shell}>
          <div className={styles.heroGrid}>
            <div>
              <h1 className={styles.heroTitle}>
                <span>No proxy.</span>
                <span className={styles.heroTitleMuted}>Just presence.</span>
              </h1>
              <p className={styles.lede}>
                InClass marks attendance with a code that expires, a device it
                recognises and a biometric check, so the only way to be counted
                is to be in the room.
              </p>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  onClick={handleNavigation("/login")}
                >
                  Login / Register
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnGhost}`}
                  onClick={scrollToChecks}
                >
                  See how it works
                </button>
              </div>
              <p className={styles.heroNote}>
                Built for classrooms, labs and exams.
              </p>
            </div>

            <SessionBoard now={now} brandLogo={brandLogo} />
          </div>
        </div>
      </section>

      <section
        id="how-it-works"
        className={`${styles.section} ${styles.sectionRule}`}
        aria-labelledby="checks-title"
      >
        <div className={styles.shell}>
          <div className={styles.checksGrid}>
            <div>
              <h2 id="checks-title" className={styles.h2}>
                Three checks decide who is counted
              </h2>
              <p className={styles.sectionLede}>
                Sharing a code or lending a phone doesn&rsquo;t get anyone
                marked present. Every check-in has to pass all three, in order.
              </p>
              <CheckList />
            </div>

            <Register />
          </div>
        </div>
      </section>

      <section
        className={`${styles.section} ${styles.sectionRule}`}
        aria-labelledby="flow-title"
      >
        <div className={styles.shell}>
          <h2 id="flow-title" className={styles.h2}>
            A class, start to finish
          </h2>
          <FlowList />
        </div>
      </section>

      <section
        className={`${styles.section} ${styles.sectionRule}`}
        aria-labelledby="roles-title"
      >
        <div className={styles.shell}>
          <h2 id="roles-title" className={styles.h2}>
            One system for everyone in class
          </h2>
          <div className={styles.roles}>
            {ROLES.map((r) => (
              <article key={r.title} className={styles.role}>
                <h3 className={styles.roleTitle}>{r.title}</h3>
                <p className={styles.roleText}>{r.text}</p>
                <ul className={styles.roleList}>
                  {r.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={styles.textLink}
                  onClick={handleNavigation("/login")}
                >
                  {r.cta}
                </button>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.ctaSection} aria-labelledby="cta-title">
        <div className={styles.shell}>
          <div className={styles.cta}>
            <div className={styles.ctaCopy}>
              <h2 id="cta-title" className={styles.ctaTitle}>
                Open your first session today
              </h2>
              <p className={styles.ctaText}>
                Create an account, start a session and watch the room fill in.
              </p>
            </div>
            <div className={styles.ctaAction}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnLight}`}
                onClick={handleNavigation("/login")}
              >
                Login / Register
              </button>
            </div>
          </div>
        </div>
      </section>
    </>
  );

  if (loading) {
    return (
      <div className={styles.wrapper}>
        <Navigation />
        <div className={styles.loadingContainer}>
          <div className={styles.loader} role="status" aria-label="Loading" />
        </div>
        <Footer />
      </div>
    );
  }

  let content;
  if (dashboard) {
    content = isPhone ? renderPhoneHome(dashboard) : renderDashboard(dashboard);
  } else {
    content = isPhone ? renderPhoneLanding() : renderLanding();
  }

  return (
    <div className={styles.wrapper}>
      <Navigation />
      <main className={styles.main}>{content}</main>
      <Footer />
    </div>
  );
};

export default Homepage;