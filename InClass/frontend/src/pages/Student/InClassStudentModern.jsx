import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import FaceCamera from "../../components/biometrics/FaceCamera";
import useDarkMode from "../../hooks/useDarkMode";
import useStudentSocket from "../../hooks/useStudentSocket";
import StudentShell, { StudentToasts } from "../../components/student/StudentShell";
import fav from "../../assets/favicon.jpg";

import styles from "./InClassStudentModern.module.css";

const ATTENDANCE_STEPS = {
  IDLE: "idle",
  CODE: "code",
  FACE: "face",
  SUBMITTING: "submitting",
};

const COMPLETED_SESSIONS_STORAGE_KEY = "studentCompletedAttendanceSessions";

const getTimeOfDay = (date = new Date()) => {
  const hour = date.getHours();

  if (hour >= 5 && hour < 12) {
    return "morning";
  }

  if (hour >= 12 && hour < 17) {
    return "afternoon";
  }

  if (hour >= 17 && hour < 21) {
    return "evening";
  }

  return "night";
};

const InClassStudentModern = ({ previewMode = false }) => {
  useDarkMode();

  const navigate = useNavigate();
  const timerRef = useRef(null);

  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(!previewMode);

  const [attendanceStats, setAttendanceStats] = useState({
    percentage: 0,
    totalClasses: 0,
    present: 0,
    absent: 0,
  });

  const [biometricEnrolled, setBiometricEnrolled] = useState(null);
  const [activeSessions, setActiveSessions] = useState([]);
  const [attendanceHistory, setAttendanceHistory] = useState([]);
  const [enrolledCourseIds, setEnrolledCourseIds] = useState([]);
  const [completedSessionIds, setCompletedSessionIds] = useState(() => {
    try {
      const saved = localStorage.getItem(COMPLETED_SESSIONS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [filterDateRange, setFilterDateRange] = useState("all");
  const [historySearch, setHistorySearch] = useState("");

  const [attendanceStep, setAttendanceStep] = useState(ATTENDANCE_STEPS.IDLE);

  const [sessionCode, setSessionCode] = useState("");
  const [pendingAttendanceCode, setPendingAttendanceCode] = useState("");

  const [timeRemaining, setTimeRemaining] = useState(0);
  const [totalDuration, setTotalDuration] = useState(300);
  const [toasts, setToasts] = useState([]);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportSessionId, setReportSessionId] = useState(null);
  const [reportReason, setReportReason] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);

  // Tracks which session (by id) the student is currently verifying, and the
  // absolute wall-clock timestamp (ms) it ends at. Deriving the countdown
  // from an absolute timestamp -- instead of a hardcoded 300s -- is what
  // keeps this in sync with the faculty page's own expires_at-based timer.
  const activeVerificationSessionIdRef = useRef(null);
  const sessionEndAtRef = useRef(null);

  const firstName = userData?.name?.split(" ")?.[0] || "Student";
  const timeOfDay = getTimeOfDay(currentTime);
  const currentTimeLabel = currentTime.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const greetingLabel = `Good ${timeOfDay}`;

  const currentDate = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const addToast = (message, type = "success") => {
    const id = Date.now() + Math.random();

    setToasts((previous) => [
      ...previous,
      {
        id,
        message,
        type,
      },
    ]);

    setTimeout(() => {
      setToasts((previous) => previous.filter((toast) => toast.id !== id));
    }, 3500);
  };

  const clearAttendanceTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const persistCompletedSessionIds = (sessionIds) => {
    try {
      localStorage.setItem(
        COMPLETED_SESSIONS_STORAGE_KEY,
        JSON.stringify(sessionIds),
      );
    } catch (error) {
      console.error("Failed to persist completed attendance sessions:", error);
    }
  };

  const markSessionCompleted = (sessionId) => {
    if (!sessionId) {
      return;
    }

    setCompletedSessionIds((previous) => {
      const next = Array.from(new Set([...previous, String(sessionId)]));
      persistCompletedSessionIds(next);
      return next;
    });
  };

  const isSessionCompleted = (sessionId) =>
    completedSessionIds.includes(String(sessionId));

  const isSessionExpired = (session) => {
    const expiresAt = session?.expires_at || session?.expiresAt;

    if (!expiresAt) {
      return false;
    }

    return new Date(expiresAt).getTime() <= currentTime.getTime();
  };

  const getSessionTimeRemaining = (session) => {
    const expiresAt = session?.expires_at || session?.expiresAt;

    if (!expiresAt) {
      return session?.time || "Active";
    }

    return `Time left: ${formatTime(
      Math.max(
        0,
        Math.ceil(
          (new Date(expiresAt).getTime() - currentTime.getTime()) / 1000,
        ),
      ),
    )}`;
  };

  const exitFullscreen = async () => {
    try {
      const doc = /** @type {any} */ (document);

      if (doc.fullscreenElement && doc.exitFullscreen) {
        await doc.exitFullscreen();
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      } else if (doc.mozFullScreenElement && doc.mozCancelFullScreen) {
        await doc.mozCancelFullScreen();
      }
    } catch (error) {
      console.error("Unable to exit fullscreen:", error);
    }
  };

  const resetAttendanceFlow = async ({ exitScreen = true } = {}) => {
    clearAttendanceTimer();

    setAttendanceStep(ATTENDANCE_STEPS.IDLE);
    setSessionCode("");
    setPendingAttendanceCode("");
    setTimeRemaining(0);
    activeVerificationSessionIdRef.current = null;
    sessionEndAtRef.current = null;

    if (exitScreen) {
      await exitFullscreen();
    }
  };

  const enterFullscreen = async () => {
    const element = /** @type {any} */ (document.documentElement);

    try {
      if (element.requestFullscreen) {
        await element.requestFullscreen();
      } else if (element.webkitRequestFullscreen) {
        await element.webkitRequestFullscreen();
      } else if (element.mozRequestFullScreen) {
        await element.mozRequestFullScreen();
      }

      return true;
    } catch (error) {
      console.error("Fullscreen error:", error);

      addToast(
        "Fullscreen permission is required to mark attendance.",
        "error",
      );

      return false;
    }
  };

  // duration is used only as a fallback when the backend hasn't given us a
  // real expires_at to anchor to (shouldn't happen once /student/active-sessions
  // includes it, but keeps the UI from breaking in the meantime).
  const startAttendanceTimer = (session = {}) => {
    clearAttendanceTimer();

    const fallbackDuration = session.duration || 300;
    const endsAt = session.expires_at
      ? new Date(session.expires_at).getTime()
      : Date.now() + fallbackDuration * 1000;

    sessionEndAtRef.current = endsAt;

    const initialRemaining = Math.max(
      0,
      Math.round((endsAt - Date.now()) / 1000),
    );

    setTotalDuration(
      session.expires_at ? initialRemaining || 1 : fallbackDuration,
    );
    setTimeRemaining(initialRemaining);

    const tick = () => {
      const remaining = Math.max(
        0,
        Math.round((sessionEndAtRef.current - Date.now()) / 1000),
      );

      setTimeRemaining(remaining);

      if (remaining <= 0) {
        clearAttendanceTimer();

        setAttendanceStep(ATTENDANCE_STEPS.IDLE);
        setSessionCode("");
        setPendingAttendanceCode("");
        activeVerificationSessionIdRef.current = null;
        sessionEndAtRef.current = null;

        void exitFullscreen();

        addToast(
          "Attendance window closed. The session timer expired.",
          "error",
        );
      }
    };

    timerRef.current = setInterval(tick, 1000);
  };

  const handleJoinSession = async (session = {}) => {
    const resolvedSession = session?.id
      ? session
      : [...activeSessions]
        .filter(
          (entry) =>
            entry?.id &&
            !isSessionCompleted(entry.id) &&
            !isSessionExpired(entry),
        )
        .sort((left, right) => {
          const leftExpires = new Date(
            left.expires_at || left.expiresAt || 0,
          ).getTime();
          const rightExpires = new Date(
            right.expires_at || right.expiresAt || 0,
          ).getTime();

          return leftExpires - rightExpires;
        })[0];

    if (session?.id && isSessionCompleted(session.id)) {
      addToast(
        "Attendance has already been marked for this session. Wait for your faculty to restart it.",
        "error",
      );

      return;
    }

    if (session?.id && isSessionExpired(session)) {
      addToast(
        "This attendance window has expired. Wait for your faculty to restart it.",
        "error",
      );

      return;
    }

    if (!resolvedSession) {
      addToast(
        "No available attendance session right now. Wait for your faculty to start one.",
        "error",
      );

      return;
    }

    const enteredFullscreen = await enterFullscreen();

    if (!enteredFullscreen) {
      return;
    }

    setAttendanceStep(ATTENDANCE_STEPS.CODE);
    setSessionCode("");
    setPendingAttendanceCode("");
    activeVerificationSessionIdRef.current = resolvedSession.id ?? null;

    startAttendanceTimer(resolvedSession);
  };

  useEffect(() => {
    if (previewMode) {
      setUserData({
        name: "Student Preview",
        email: "student@preview.com",
        role: "student",
        college: "National Institute of Technology",
        department: "Computer Science and Engineering",
      });

      setAttendanceStats({
        percentage: 85,
        totalClasses: 40,
        present: 34,
        absent: 6,
      });

      setActiveSessions([
        {
          id: 1,
          name: "Data Structures",
          faculty: "Dr. Smith",
          room: "A101",
          time: "10:00 AM",
          duration: 300,
        },
        {
          id: 2,
          name: "Algorithms",
          faculty: "Prof. Johnson",
          room: "B205",
          time: "2:00 PM",
          duration: 300,
        },
      ]);

      setAttendanceHistory([
        {
          date: new Date().toISOString(),
          subject: "Data Structures",
          faculty: "Dr. Smith",
          status: "Present",
        },
        {
          date: new Date(Date.now() - 86400000).toISOString(),
          subject: "Algorithms",
          faculty: "Prof. Johnson",
          status: "Present",
        },
        {
          date: new Date(Date.now() - 172800000).toISOString(),
          subject: "Operating Systems",
          faculty: "Dr. Kumar",
          status: "Absent",
        },
      ]);

      setLoading(false);

      return;
    }

    const fetchProfile = async () => {
      try {
        const response = await apiClient.get("/auth/profile");
        setUserData(response.data);
      } catch (error) {
        console.error("Failed to fetch profile:", error);
        navigate("/login");
      } finally {
        setLoading(false);
      }
    };

    void fetchProfile();
  }, [previewMode, navigate]);

  useEffect(() => {
    if (!userData || previewMode) {
      return;
    }

    const fetchStats = async () => {
      try {
        const response = await apiClient.get("/student/attendance-stats");

        setAttendanceStats(response.data);
      } catch (error) {
        console.error("Failed to fetch attendance stats:", error);
      }
    };

    void fetchStats();
  }, [userData, previewMode]);

  useEffect(() => {
    if (!userData || previewMode) {
      return undefined;
    }

    const fetchEnrollments = async () => {
      try {
        const response = await apiClient.get("/registrations/my-registrations");
        const registrations = response.data?.registrations || [];
        const approvedCourseIds = registrations
          .filter((registration) => registration.status === "approved")
          .map((registration) => registration.course?.id)
          .filter(Boolean);

        setEnrolledCourseIds(approvedCourseIds);
      } catch (error) {
        console.error("Failed to fetch enrollments:", error);
      }
    };

    void fetchEnrollments();
  }, [userData, previewMode]);

  useEffect(() => {
    if (!userData || previewMode) {
      return undefined;
    }

    const enrolledFlag = userData.biometric_enrolled ?? userData.biometricEnrolled;

    if (typeof enrolledFlag === "boolean") {
      setBiometricEnrolled(enrolledFlag);
    }

    const id = userData.userId || userData.id;

    if (!id) {
      return undefined;
    }

    let cancelled = false;

    apiClient
      .get(`/biometrics/status?userId=${id}`)
      .then((response) => {
        if (!cancelled && response?.data) {
          setBiometricEnrolled(
            Boolean(response.data.face || response.data.webauthn),
          );
        }
      })
      .catch(() => {
        /* status endpoint is optional */
      });

    return () => {
      cancelled = true;
    };
  }, [userData, previewMode]);

  useEffect(() => {
    const clock = window.setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    if (previewMode) {
      return undefined;
    }

    const fetchSessions = async () => {
      try {
        const response = await apiClient.get("/student/active-sessions");

        setActiveSessions(response.data.sessions || []);
      } catch (error) {
        console.error("Failed to fetch sessions:", error);
      }
    };

    void fetchSessions();

    const interval = setInterval(fetchSessions, 30000);

    return () => clearInterval(interval);
  }, [previewMode]);

  useEffect(() => {
    const activeSessionIds = new Set(
      activeSessions.map((session) => String(session.id)),
    );

    setCompletedSessionIds((previous) => {
      const next = previous.filter((sessionId) =>
        activeSessionIds.has(String(sessionId)),
      );

      if (next.length === previous.length) {
        return previous;
      }

      persistCompletedSessionIds(next);
      return next;
    });
  }, [activeSessions]);

  useEffect(() => {
    if (previewMode) {
      return;
    }

    const fetchHistory = async () => {
      try {
        const params =
          filterDateRange !== "all" ? { range: filterDateRange } : {};

        const response = await apiClient.get("/student/attendance-history", {
          params,
        });

        setAttendanceHistory(response.data.history || []);
      } catch (error) {
        console.error("Failed to fetch attendance history:", error);
      }
    };

    void fetchHistory();
  }, [filterDateRange, previewMode]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const doc = /** @type {any} */ (document);

      const isFullscreen = Boolean(
        doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement,
      );

      const attendanceActive = attendanceStep !== ATTENDANCE_STEPS.IDLE;

      if (!isFullscreen && attendanceActive) {
        clearAttendanceTimer();

        setAttendanceStep(ATTENDANCE_STEPS.IDLE);
        setSessionCode("");
        setPendingAttendanceCode("");
        setTimeRemaining(0);

        addToast(
          "Attendance verification cancelled because fullscreen was exited.",
          "error",
        );
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);

    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);

    document.addEventListener("mozfullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);

      document.removeEventListener(
        "webkitfullscreenchange",
        handleFullscreenChange,
      );

      document.removeEventListener(
        "mozfullscreenchange",
        handleFullscreenChange,
      );
    };
  }, [attendanceStep]);

  useEffect(() => {
    return () => {
      clearAttendanceTimer();
    };
  }, []);

  // Real-time session events from the faculty side. This is what makes a
  // session appear the instant a faculty member starts it (instead of
  // waiting up to 30s for the next poll), and what force-closes the
  // verification screen the instant a faculty member ends a session early
  // or it expires on the server.
  const handleSessionStarted = (data) => {
    const incoming = {
      id: data.id || data.sessionId,
      name: data.courseName || data.name,
      faculty: data.facultyName || data.faculty,
      room: data.room,
      time: data.time || "Active",
      expires_at: data.expires_at || data.expiresAt,
      duration: data.duration,
    };

    setActiveSessions((previous) => {
      if (previous.some((s) => s.id === incoming.id)) {
        return previous;
      }
      return [...previous, incoming];
    });

    addToast(`${incoming.name || "A new session"} just started.`, "success");
  };

  const handleSessionEnded = (data) => {
    const endedId = data.sessionId || data.id;

    setActiveSessions((previous) => previous.filter((s) => s.id !== endedId));
    setCompletedSessionIds((previous) => {
      const next = previous.filter(
        (sessionId) => String(sessionId) !== String(endedId),
      );
      persistCompletedSessionIds(next);
      return next;
    });

    if (activeVerificationSessionIdRef.current === endedId) {
      clearAttendanceTimer();

      setAttendanceStep(ATTENDANCE_STEPS.IDLE);
      setSessionCode("");
      setPendingAttendanceCode("");
      setTimeRemaining(0);
      activeVerificationSessionIdRef.current = null;
      sessionEndAtRef.current = null;

      void exitFullscreen();

      addToast(
        "Your faculty ended this session. Attendance window closed.",
        "error",
      );
    }
  };

  useStudentSocket({
    studentId: userData?.id || userData?.userId,
    collegeId: userData?.college_id,
    departmentId: userData?.department_id,
    courseIds: enrolledCourseIds,
    onSessionStarted: handleSessionStarted,
    onSessionEnded: handleSessionEnded,
    enabled: !previewMode && !!userData?.id,
  });

  const handleMarkAttendance = (event) => {
    event.preventDefault();

    const normalizedCode = sessionCode.trim().toUpperCase();

    if (!normalizedCode) {
      addToast("Enter the session code first.", "error");
      return;
    }

    if (normalizedCode.length !== 6) {
      addToast("Session code must contain 6 characters.", "error");

      return;
    }

    setPendingAttendanceCode(normalizedCode);
    setAttendanceStep(ATTENDANCE_STEPS.FACE);
  };

  const toDataUrl = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onloadend = () => resolve(reader.result);

      reader.onerror = () =>
        reject(new Error("Unable to read captured face image."));

      reader.readAsDataURL(blob);
    });

  const submitAttendanceWithFace = async (faceImage) => {
    if (
      !pendingAttendanceCode ||
      attendanceStep === ATTENDANCE_STEPS.SUBMITTING
    ) {
      return;
    }

    setAttendanceStep(ATTENDANCE_STEPS.SUBMITTING);

    try {
      const response = await apiClient.post("/attendance/mark", {
        code: pendingAttendanceCode,
        faceImage,
      });

      if (response.data?.success) {
        addToast("Attendance marked successfully.", "success");

        markSessionCompleted(activeVerificationSessionIdRef.current);

        clearAttendanceTimer();

        setAttendanceStep(ATTENDANCE_STEPS.IDLE);
        setSessionCode("");
        setPendingAttendanceCode("");
        setTimeRemaining(0);
        activeVerificationSessionIdRef.current = null;
        sessionEndAtRef.current = null;

        await exitFullscreen();

        const [sessionsResponse, historyResponse] = await Promise.all([
          apiClient.get("/student/active-sessions"),
          apiClient.get("/student/attendance-history"),
        ]);

        setActiveSessions(sessionsResponse.data.sessions || []);

        setAttendanceHistory(historyResponse.data.history || []);
      }
    } catch (error) {
      const message =
        error.response?.data?.error?.message ||
        error.response?.data?.message ||
        "Failed to mark attendance.";

      addToast(message, "error");

      if (error.response?.data?.expired && error.response?.data?.session_id) {
        setReportSessionId(error.response.data.session_id);
        setShowReportModal(true);
      }

      setAttendanceStep(ATTENDANCE_STEPS.CODE);
      setPendingAttendanceCode("");
    }
  };

  const handleReportExpiredCode = async (e) => {
    e?.preventDefault();
    if (!reportSessionId) {
      addToast("No session identified to report.", "error");
      return;
    }
    if (!reportReason.trim()) {
      addToast("Please provide a reason for the report.", "error");
      return;
    }
    setSubmittingReport(true);
    try {
      const response = await apiClient.post("/reports/expired-code", {
        session_id: reportSessionId,
        reason: reportReason.trim(),
      });
      if (response.data?.success) {
        addToast(
          "Expired code report submitted! Your faculty has been notified.",
          "success",
        );
        setShowReportModal(false);
        setReportReason("");
      }
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.response?.data?.error?.message ||
        "Failed to submit expired code report.";
      addToast(msg, "error");
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleFaceCaptureCancel = () => {
    setAttendanceStep(ATTENDANCE_STEPS.CODE);
    setPendingAttendanceCode("");
  };

  const formatTime = (seconds) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    return `${minutes.toString().padStart(2, "0")}:${remainingSeconds
      .toString()
      .padStart(2, "0")}`;
  };

  const filteredHistory = useMemo(() => {
    const query = historySearch.trim().toLowerCase();

    if (!query) {
      return attendanceHistory;
    }

    return attendanceHistory.filter((record) => {
      const subject = record.subject?.toLowerCase() || "";
      const faculty = record.faculty?.toLowerCase() || "";
      const status = record.status?.toLowerCase() || "";

      return (
        subject.includes(query) ||
        faculty.includes(query) ||
        status.includes(query)
      );
    });
  }, [attendanceHistory, historySearch]);

  const attendancePercentage = Math.min(
    Math.max(Number(attendanceStats.percentage) || 0, 0),
    100,
  );

  const attendanceRingStyle = /** @type {any} */ ({
    "--attendance-progress": `${attendancePercentage * 3.6}deg`,
  });
  const timerRingStyle = /** @type {any} */ ({
    "--timer-progress": `${timeRemaining > 0
        ? Math.min((timeRemaining / (totalDuration || 300)) * 360, 360)
        : 0
      }deg`,
  });

  if (loading) {
    return (
      <StudentShell active="dashboard">
        <div className={styles.loadingBlock} role="status">
          <span className={styles.spinner} />
          <p>Preparing your dashboard</p>
        </div>
      </StudentShell>
    );
  }

  const unenrolled = biometricEnrolled === false;
  const enrollmentId = userData?.userId || userData?.id;
  const attendanceOnTrack = attendancePercentage >= 75;

  return (
    <StudentShell active="dashboard" userName={userData?.name}>
      <section className={styles.hero} aria-label="Attendance overview">
        <div className={styles.heroTop}>
          <div>
            <span className={styles.heroDate}>{currentDate}</span>
            <h1>
              {greetingLabel},<br />
              <span>{firstName}</span>
            </h1>
          </div>

          <span
            className={`${styles.heroChip} ${attendanceOnTrack ? styles.chipGood : styles.chipLow
              }`}
          >
            <span />
            {attendanceOnTrack ? "On track" : "Needs attention"}
          </span>
        </div>

        <div className={styles.heroBody}>
          <div className={styles.ring} style={attendanceRingStyle}>
            <div className={styles.ringInner}>
              <strong>{attendancePercentage}%</strong>
              <span>attendance</span>
            </div>
          </div>

          <div className={styles.heroText}>
            <p>
              You attended <strong>{attendanceStats.present}</strong> of{" "}
              <strong>{attendanceStats.totalClasses}</strong> recorded classes.
            </p>

            <div className={styles.target}>
              <div>
                <span>Minimum target</span>
                <strong>75%</strong>
              </div>
              <div className={styles.targetTrack}>
                <span style={{ width: `${attendancePercentage}%` }} />
                <i aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>

        <div className={styles.heroStats}>
          <div>
            <strong>{attendanceStats.present}</strong>
            <span>Present</span>
          </div>
          <div>
            <strong>{attendanceStats.absent}</strong>
            <span>Absent</span>
          </div>
          <div>
            <strong>{attendanceStats.totalClasses}</strong>
            <span>Total</span>
          </div>
        </div>

        <button
          type="button"
          className={styles.markButton}
          onClick={() => void handleJoinSession()}
        >
          <i className="bx bx-scan" aria-hidden="true" />
          {activeSessions.length > 0 ? "Mark attendance" : "Enter session code"}
          {activeSessions.length > 0 && (
            <span className={styles.markCount}>{activeSessions.length} live</span>
          )}
        </button>
      </section>

      {unenrolled && (
        <section className={styles.banner} role="alert">
          <span className={styles.bannerIcon}>
            <i className="bx bx-face" aria-hidden="true" />
          </span>
          <div>
            <strong>Finish face enrollment</strong>
            <p>You need an enrolled face to mark attendance.</p>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/onboard/biometrics?userId=${enrollmentId}`)}
          >
            Enroll now
          </button>
        </section>
      )}

      <section className={styles.section} aria-labelledby="sessions-title">
        <div className={styles.sectionHeader}>
          <div>
            <span className={styles.sectionLabel}>Live classes</span>
            <h2 id="sessions-title">Active sessions</h2>
          </div>

          {activeSessions.length > 0 && (
            <span className={styles.liveIndicator}>
              <span />
              {activeSessions.length} live
            </span>
          )}
        </div>

        {activeSessions.length > 0 ? (
          <div className={styles.sessionGrid}>
            {activeSessions.map((session) => {
              const done = isSessionCompleted(session.id);
              const expired = isSessionExpired(session);

              return (
                <article key={session.id} className={styles.sessionCard}>
                  <div className={styles.sessionTop}>
                    <span className={styles.liveBadge}>
                      <span />
                      Live now
                    </span>

                    <span className={styles.sessionTime}>
                      <i className="bx bx-time-five" aria-hidden="true" />
                      {getSessionTimeRemaining(session)}
                    </span>
                  </div>

                  <div className={styles.sessionMain}>
                    <span className={styles.courseSymbol}>
                      {session.name?.charAt(0)?.toUpperCase() || "C"}
                    </span>

                    <div>
                      <h3>{session.name}</h3>
                      <p>{session.faculty}</p>
                    </div>
                  </div>

                  <div className={styles.sessionMeta}>
                    <span>
                      <i className="bx bx-map" aria-hidden="true" />
                      {session.room || "Classroom"}
                    </span>
                    <span>
                      <i className="bx bx-buildings" aria-hidden="true" />
                      {userData?.department || "General"}
                    </span>
                  </div>

                  <button
                    type="button"
                    className={styles.joinButton}
                    disabled={done || expired}
                    onClick={() => void handleJoinSession(session)}
                  >
                    <i
                      className={`bx ${done ? "bx-check-circle" : "bx-scan"}`}
                      aria-hidden="true"
                    />
                    {done
                      ? "Attendance recorded"
                      : expired
                        ? "Session expired"
                        : "Verify attendance"}
                  </button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <i className="bx bx-time-five" aria-hidden="true" />
            </span>
            <h3>No active sessions</h3>
            <p>
              Your live classes appear here the moment a faculty member starts
              an attendance session.
            </p>
          </div>
        )}
      </section>

      <section
        className={styles.section}
        id="student-attendance-history"
        aria-labelledby="history-title"
      >
        <div className={styles.sectionHeader}>
          <div>
            <span className={styles.sectionLabel}>Records</span>
            <h2 id="history-title">Attendance history</h2>
          </div>
        </div>

        <div className={styles.historyTools}>
          <label className={styles.searchBox}>
            <i className="bx bx-search" aria-hidden="true" />
            <input
              type="search"
              placeholder="Search records"
              aria-label="Search attendance records"
              value={historySearch}
              onChange={(event) => setHistorySearch(event.target.value)}
            />
          </label>

          <div className={styles.filterGroup} role="group" aria-label="Date range">
            {[
              { value: "all", label: "All" },
              { value: "week", label: "Week" },
              { value: "month", label: "Month" },
            ].map((filter) => (
              <button
                key={filter.value}
                type="button"
                className={filterDateRange === filter.value ? styles.filterActive : ""}
                aria-pressed={filterDateRange === filter.value}
                onClick={() => setFilterDateRange(filter.value)}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.historyCard}>
          {filteredHistory.length > 0 ? (
            <ul className={styles.historyList}>
              <li className={styles.historyHead} aria-hidden="true">
                <span>Date</span>
                <span>Subject</span>
                <span>Faculty</span>
                <span>Status</span>
              </li>

              {filteredHistory.map((record, index) => {
                const status = record.status?.toLowerCase() || "";

                return (
                  <li
                    key={record.id || `${record.date}-${index}`}
                    className={styles.historyRow}
                  >
                    <span className={styles.rowDate}>
                      {new Date(record.date).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </span>
                    <strong className={styles.rowSubject}>{record.subject}</strong>
                    <span className={styles.rowFaculty}>{record.faculty}</span>
                    <span
                      className={`${styles.statusBadge} ${status === "present"
                          ? styles.statusPresent
                          : status === "absent"
                            ? styles.statusAbsent
                            : styles.statusLate
                        }`}
                    >
                      <span />
                      {record.status}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className={styles.empty}>
              <span className={styles.emptyIcon}>
                <i className="bx bx-search-alt" aria-hidden="true" />
              </span>
              <h3>No records found</h3>
              <p>No attendance records match your current search or filter.</p>
            </div>
          )}
        </div>
      </section>

      <StudentToasts
        toasts={toasts}
        onRemove={(id) =>
          setToasts((previous) => previous.filter((toast) => toast.id !== id))
        }
      />

      {(attendanceStep === ATTENDANCE_STEPS.FACE ||
        attendanceStep === ATTENDANCE_STEPS.SUBMITTING) && (
          <div className={styles.faceOverlay} role="dialog" aria-modal="true">
            <div className={styles.faceCard}>
              <FaceCamera
                active
                title="Verify your identity"
                instruction="Position your face clearly inside the camera frame"
                captureLabel={
                  attendanceStep === ATTENDANCE_STEPS.SUBMITTING
                    ? "Verifying..."
                    : "Capture and verify"
                }
                cancelLabel="Back"
                submitting={attendanceStep === ATTENDANCE_STEPS.SUBMITTING}
                onCancel={handleFaceCaptureCancel}
                onCapture={async (blob) => {
                  try {
                    const faceImage = await toDataUrl(blob);

                    await submitAttendanceWithFace(faceImage);
                  } catch (error) {
                    console.error("Face capture failed:", error);

                    addToast("Failed to process the captured image.", "error");

                    setAttendanceStep(ATTENDANCE_STEPS.CODE);
                  }
                }}
              />
            </div>
          </div>
        )}

      {attendanceStep === ATTENDANCE_STEPS.CODE && (
        <div className={styles.codeOverlay} role="dialog" aria-modal="true" aria-label="Enter session code">
          <div className={styles.codeTop}>
            <span className={styles.codeBrand}>
              <img src={fav} alt="" />
              <span>
                <strong>InClass</strong>
                <small>Secure attendance</small>
              </span>
            </span>

            <span className={styles.monitoring}>
              <span />
              Fullscreen monitoring
            </span>
          </div>

          <div className={styles.codeBody}>
            <div className={styles.timerRing} style={timerRingStyle}>
              <div className={styles.timerInner}>
                <strong>{formatTime(timeRemaining)}</strong>
                <span>remaining</span>
              </div>
            </div>

            <div className={styles.codeHeading}>
              <span>Attendance verification</span>
              <h2>Enter your session code</h2>
              <p>Enter the 6-character code shown by your faculty member.</p>
            </div>

            <form onSubmit={handleMarkAttendance} className={styles.codeForm}>
              <input
                type="text"
                value={sessionCode}
                onChange={(event) =>
                  setSessionCode(
                    event.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase(),
                  )
                }
                placeholder="ABC123"
                maxLength={6}
                autoFocus
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck="false"
                aria-label="Session code"
              />

              <button type="submit" disabled={sessionCode.length !== 6}>
                Continue to face check
                <i className="bx bx-right-arrow-alt" aria-hidden="true" />
              </button>
            </form>

            <div className={styles.codeNotice}>
              <i className="bx bx-shield-quarter" aria-hidden="true" />
              <p>Leaving fullscreen cancels this verification immediately.</p>
            </div>

            <button
              type="button"
              className={styles.codeCancel}
              onClick={() => void resetAttendanceFlow()}
            >
              Cancel verification
            </button>
          </div>
        </div>
      )}

      {showReportModal && (
        <div
          className={styles.sheetOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-title"
          onClick={(event) => {
            if (event.target === event.currentTarget && !submittingReport) {
              setShowReportModal(false);
              setReportReason("");
            }
          }}
        >
          <form className={styles.sheet} onSubmit={handleReportExpiredCode}>
            <span className={styles.sheetGrab} aria-hidden="true" />
            <h3 id="report-title">Request assistance</h3>
            <p>
              If your code expired before you could mark attendance, send a
              request. Your faculty can review it and approve your attendance.
            </p>

            <label htmlFor="report-reason">Reason</label>
            <textarea
              id="report-reason"
              rows={4}
              required
              placeholder="e.g. Network dropped while connecting, camera was slow to start…"
              value={reportReason}
              onChange={(event) => setReportReason(event.target.value)}
            />

            <div className={styles.sheetActions}>
              <button
                type="button"
                className={styles.sheetCancel}
                disabled={submittingReport}
                onClick={() => {
                  setShowReportModal(false);
                  setReportReason("");
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                className={styles.sheetSubmit}
                disabled={submittingReport || !reportReason.trim()}
              >
                {submittingReport ? "Sending…" : "Send to faculty"}
              </button>
            </div>
          </form>
        </div>
      )}
    </StudentShell>
  );
};

export default InClassStudentModern;