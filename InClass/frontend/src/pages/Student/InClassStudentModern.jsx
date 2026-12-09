import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import { API_BASE_URL } from "../../config/api";
import FaceCamera from "../../components/biometrics/FaceCamera";
import LivenessCamera from "../../components/biometrics/LivenessCamera";
import useDarkMode from "../../hooks/useDarkMode";
import useStudentSocket from "../../hooks/useStudentSocket";
import StudentShell, { StudentToasts } from "../../components/student/StudentShell";
import { HistoryList, RequestSheet, attendanceAdvice } from "./studentAttendanceKit";
import fav from "../../assets/favicon.jpg";

import styles from "./InClassStudentModern.module.css";

const ATTENDANCE_STEPS = {
  IDLE: "idle",
  CODE: "code",
  FACE: "face",
  SUBMITTING: "submitting",
  // Marked present, but the code is still live: the student stays on the
  // screen until it runs out, so they can't go back and pass it on.
  HOLD: "hold",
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

const sessionExpiresAt = (session) => session?.expiresAt || session?.expires_at || null;

const fullscreenSupported = () => {
  const el = /** @type {any} */ (document.documentElement);
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen);
};

/** One GPS reading, or null. Never throws. */
const readLocation = () =>
  new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  });

/** Tell the server the student left the attendance screen (works while the page unloads). */
// keepalive: still delivered when the page is closing. Resolves to the
// server's answer when the page is still around to hear it.
const sendForfeit = (sessionId, reason, { afterMarking = false } = {}) => {
  const token = localStorage.getItem("inclass_token");
  if (!sessionId || !token) return Promise.resolve(null);
  try {
    return fetch(`${API_BASE_URL}/attendance/forfeit`, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ session_id: sessionId, reason, after_marking: afterMarking }),
    })
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
};

// Keeps the phone screen on while the student waits (so it doesn't lock
// itself and count as leaving). Not every browser has it; that's fine.
const requestWakeLock = async () => {
  try {
    return (await navigator.wakeLock?.request?.("screen")) || null;
  } catch {
    return null;
  }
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
  const [myCourses, setMyCourses] = useState(null);
  const [preparing, setPreparing] = useState(false);
  // Live-face check for this attempt: { liveness, steps, challengeToken } from the server
  const [challenge, setChallenge] = useState(null);
  const [challengeKey, setChallengeKey] = useState(0);
  const [checkingCode, setCheckingCode] = useState(false);
  const serverOffsetRef = useRef(0); // server clock minus this phone's clock (ms)
  const stepRef = useRef(ATTENDANCE_STEPS.IDLE);
  const locationRef = useRef(null); // Promise of the GPS reading for this attempt
  const forfeitSentRef = useRef(false);
  const wakeLockRef = useRef(null);
  const [completedSessionIds, setCompletedSessionIds] = useState(() => {
    try {
      const saved = localStorage.getItem(COMPLETED_SESSIONS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // "I was in class but couldn't mark" request for an absent class
  const [requestFor, setRequestFor] = useState(null);
  const [threshold, setThreshold] = useState(75);
  const [answeredRequests, setAnsweredRequests] = useState([]);

  const [attendanceStep, setAttendanceStep] = useState(ATTENDANCE_STEPS.IDLE);

  const [sessionCode, setSessionCode] = useState("");
  const [pendingAttendanceCode, setPendingAttendanceCode] = useState("");

  const [timeRemaining, setTimeRemaining] = useState(0);
  const [totalDuration, setTotalDuration] = useState(300);
  const [toasts, setToasts] = useState([]);
  const [currentTime, setCurrentTime] = useState(new Date());

  // Tracks which session (by id) the student is currently verifying, and the
  // absolute wall-clock timestamp (ms) it ends at. Deriving the countdown
  // from an absolute timestamp -- instead of a hardcoded 300s -- is what
  // keeps this in sync with the faculty page's own expires_at-based timer.
  const activeVerificationSessionIdRef = useRef(null);
  const sessionEndAtRef = useRef(null);

  useEffect(() => {
    stepRef.current = attendanceStep;
  }, [attendanceStep]);

  const serverNow = () => Date.now() + serverOffsetRef.current;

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
    const expiresAt = sessionExpiresAt(session);

    if (!expiresAt) {
      return false;
    }

    return new Date(expiresAt).getTime() <= currentTime.getTime() + serverOffsetRef.current;
  };

  const isSessionDone = (session) =>
    session?.myStatus === "present" || isSessionCompleted(session?.id);

  const getSessionTimeRemaining = (session) => {
    const expiresAt = sessionExpiresAt(session);

    if (!expiresAt) {
      return session?.time || "Active";
    }

    return `${formatTime(
      Math.max(
        0,
        Math.ceil(
          (new Date(expiresAt).getTime() - currentTime.getTime() - serverOffsetRef.current) / 1000,
        ),
      ),
    )} left`;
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

    stepRef.current = ATTENDANCE_STEPS.IDLE;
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

  // Phones without the Fullscreen API (iPhone Safari) still continue; leaving
  // the app or switching tabs is watched instead.
  const enterFullscreen = async () => {
    const element = /** @type {any} */ (document.documentElement);

    if (!fullscreenSupported()) {
      return true;
    }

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

    const fallbackDuration = session.durationSeconds || session.duration || 300;
    const expiresAt = sessionExpiresAt(session);
    // Convert the server's end time into this phone's clock
    const endsAt = expiresAt
      ? new Date(expiresAt).getTime() - serverOffsetRef.current
      : Date.now() + fallbackDuration * 1000;

    sessionEndAtRef.current = endsAt;

    const initialRemaining = Math.max(
      0,
      Math.round((endsAt - Date.now()) / 1000),
    );

    setTotalDuration(fallbackDuration || initialRemaining || 1);
    setTimeRemaining(initialRemaining);

    const tick = () => {
      const remaining = Math.max(
        0,
        Math.round((sessionEndAtRef.current - Date.now()) / 1000),
      );

      setTimeRemaining(remaining);

      if (remaining <= 0) {
        clearAttendanceTimer();

        // A capture already on its way is judged by the server; don't cut it off.
        if (stepRef.current === ATTENDANCE_STEPS.SUBMITTING) {
          return;
        }

        // Waited out the code after marking: free to go
        if (stepRef.current === ATTENDANCE_STEPS.HOLD) {
          releaseHold("The code has expired. You're all set and can leave this screen.");
          return;
        }

        stepRef.current = ATTENDANCE_STEPS.IDLE;
        setAttendanceStep(ATTENDANCE_STEPS.IDLE);
        setSessionCode("");
        setPendingAttendanceCode("");
        activeVerificationSessionIdRef.current = null;
        sessionEndAtRef.current = null;

        void exitFullscreen();

        addToast(
          "Time's up for this class. If you were there, ask your faculty to mark you from their screen.",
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
            !isSessionDone(entry) &&
            !entry.forfeited &&
            !isSessionExpired(entry),
        )
        .sort((left, right) => {
          const leftExpires = new Date(sessionExpiresAt(left) || 0).getTime();
          const rightExpires = new Date(sessionExpiresAt(right) || 0).getTime();

          return leftExpires - rightExpires;
        })[0];

    if (session?.id && isSessionDone(session)) {
      addToast("You're already marked present for this class.", "success");
      return;
    }

    if (session?.forfeited) {
      addToast("You left the attendance screen earlier, so this class is recorded as absent.", "error");
      return;
    }

    if (session?.id && isSessionExpired(session)) {
      addToast("Time's up for this class.", "error");

      return;
    }

    if (!resolvedSession) {
      addToast("No class is taking attendance right now.", "info");

      return;
    }

    // Ask for camera + location BEFORE going fullscreen: a permission prompt
    // can pull the browser out of fullscreen, which would count as leaving.
    setPreparing(true);
    const locationPromise = readLocation();
    try {
      const stream = await navigator.mediaDevices?.getUserMedia?.({ video: { facingMode: "user" } });
      stream?.getTracks().forEach((track) => track.stop());
    } catch {
      setPreparing(false);
      addToast("Allow camera access for this site, then try again. The face check needs it.", "error");
      return;
    }
    const location = await locationPromise;
    setPreparing(false);

    const enteredFullscreen = await enterFullscreen();

    if (!enteredFullscreen) {
      return;
    }

    forfeitSentRef.current = false;
    stepRef.current = ATTENDANCE_STEPS.CODE;
    setAttendanceStep(ATTENDANCE_STEPS.CODE);
    setSessionCode("");
    setPendingAttendanceCode("");
    activeVerificationSessionIdRef.current = resolvedSession.id ?? null;

    locationRef.current = Promise.resolve(location);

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
        const [response, requestsResponse] = await Promise.all([
          apiClient.get("/student/my-courses"),
          apiClient.get("/reports/my-requests").catch(() => null),
        ]);
        const courses = response.data?.courses || [];

        setMyCourses(courses);
        setThreshold(response.data?.threshold || 75);
        // Requests your faculty answered in the last 3 days
        const since = Date.now() - 3 * 24 * 60 * 60 * 1000;
        setAnsweredRequests(
          (requestsResponse?.data?.requests || []).filter(
            (r) => r.status !== "pending" && r.resolved_at && new Date(r.resolved_at).getTime() > since,
          ),
        );
        setEnrolledCourseIds(
          courses.filter((course) => course.status === "approved").map((course) => course.courseId),
        );
      } catch (error) {
        console.error("Failed to fetch courses:", error);
        setMyCourses([]);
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
      .get("/biometrics/status")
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
        const sentAt = Date.now();
        const response = await apiClient.get("/student/active-sessions");
        const receivedAt = Date.now();

        if (response.data.serverTime) {
          serverOffsetRef.current =
            new Date(response.data.serverTime).getTime() - (sentAt + receivedAt) / 2;
        }

        setActiveSessions(response.data.sessions || []);
      } catch (error) {
        console.error("Failed to fetch sessions:", error);
      }
    };

    void fetchSessions();

    const interval = setInterval(fetchSessions, 20000);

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
        const response = await apiClient.get("/student/attendance-history");

        setAttendanceHistory(response.data.history || []);
      } catch (error) {
        console.error("Failed to fetch attendance history:", error);
      }
    };

    void fetchHistory();
  }, [previewMode]);

  // Ends the "stay until the code runs out" screen.
  const releaseHold = (message, type = "success") => {
    clearAttendanceTimer();
    stepRef.current = ATTENDANCE_STEPS.IDLE;
    setAttendanceStep(ATTENDANCE_STEPS.IDLE);
    setTimeRemaining(0);
    activeVerificationSessionIdRef.current = null;
    sessionEndAtRef.current = null;
    void wakeLockRef.current?.release?.().catch?.(() => { });
    wakeLockRef.current = null;
    void exitFullscreen();
    if (message) addToast(message, type);
  };

  // Left the screen after marking, while the code was still live. The server
  // decides (absent, or flagged for the faculty) and says which.
  const leftDuringHold = (reason) => {
    const sessionId = activeVerificationSessionIdRef.current;
    releaseHold(null);
    void sendForfeit(sessionId, reason, { afterMarking: true }).then((result) => {
      if (result?.mode === "flag") {
        addToast("You left before the code ran out, so your faculty will review this attendance.", "info");
      } else if (result?.recorded) {
        addToast("You left before the code ran out, so this class is now recorded as absent.", "error");
      }
      void refreshAfterMark();
    });
  };

  // Leaving the attendance screen (exiting fullscreen, switching tab/app,
  // locking the phone) while entering the code or scanning the face records
  // the student ABSENT for this class. The server enforces it.
  const forfeitAttempt = (reason) => {
    const step = stepRef.current;
    if (step === ATTENDANCE_STEPS.HOLD) {
      leftDuringHold(reason);
      return;
    }
    if (step !== ATTENDANCE_STEPS.CODE && step !== ATTENDANCE_STEPS.FACE) return;
    if (forfeitSentRef.current) return;
    forfeitSentRef.current = true;

    const sessionId = activeVerificationSessionIdRef.current;
    sendForfeit(sessionId, reason);

    clearAttendanceTimer();
    stepRef.current = ATTENDANCE_STEPS.IDLE;
    setAttendanceStep(ATTENDANCE_STEPS.IDLE);
    setSessionCode("");
    setPendingAttendanceCode("");
    setTimeRemaining(0);
    activeVerificationSessionIdRef.current = null;

    setActiveSessions((previous) =>
      previous.map((entry) =>
        String(entry.id) === String(sessionId) ? { ...entry, forfeited: true } : entry,
      ),
    );

    addToast(
      "You left the attendance screen, so this class is recorded as absent.",
      "error",
    );
  };

  const forfeitRef = useRef(forfeitAttempt);
  forfeitRef.current = forfeitAttempt;

  useEffect(() => {
    const handleFullscreenChange = () => {
      const doc = /** @type {any} */ (document);
      const isFullscreen = Boolean(
        doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement,
      );
      if (!isFullscreen) forfeitRef.current("exited_fullscreen");
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") forfeitRef.current("left_app_or_tab");
    };

    const handlePageHide = () => forfeitRef.current("closed_page");

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    document.addEventListener("mozfullscreenchange", handleFullscreenChange);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
      document.removeEventListener("mozfullscreenchange", handleFullscreenChange);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, []);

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
      expiresAt: data.expiresAt || data.expires_at,
      durationSeconds: data.durationSeconds || data.duration,
      courseCode: data.courseCode,
      courseId: data.courseId,
      geofence: data.geofence,
      myStatus: null,
    };

    if (data.serverTime) {
      serverOffsetRef.current = new Date(data.serverTime).getTime() - Date.now();
    }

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

    setActiveSessions((previous) => previous.filter((s) => String(s.id) !== String(endedId)));
    setCompletedSessionIds((previous) => {
      const next = previous.filter(
        (sessionId) => String(sessionId) !== String(endedId),
      );
      persistCompletedSessionIds(next);
      return next;
    });

    if (
      String(activeVerificationSessionIdRef.current) === String(endedId) &&
      stepRef.current === ATTENDANCE_STEPS.HOLD
    ) {
      releaseHold("Your faculty closed the session. You're all set.");
      return;
    }

    if (
      String(activeVerificationSessionIdRef.current) === String(endedId) &&
      stepRef.current !== ATTENDANCE_STEPS.SUBMITTING
    ) {
      clearAttendanceTimer();

      stepRef.current = ATTENDANCE_STEPS.IDLE;
      setAttendanceStep(ATTENDANCE_STEPS.IDLE);
      setSessionCode("");
      setPendingAttendanceCode("");
      setTimeRemaining(0);
      activeVerificationSessionIdRef.current = null;
      sessionEndAtRef.current = null;

      void exitFullscreen();

      addToast("Your faculty closed this class's attendance.", "error");
    }
  };

  useStudentSocket({
    studentId: userData?.userId,
    collegeId: userData?.college_id,
    departmentId: userData?.department_id,
    courseIds: enrolledCourseIds,
    onSessionStarted: handleSessionStarted,
    onSessionEnded: handleSessionEnded,
    enabled: !previewMode && !!userData?.userId,
  });

  // Asks the server for this attempt's head-turn order (also checks the code)
  const fetchChallenge = async (code) => {
    const { data } = await apiClient.post("/attendance/challenge", { code });
    setChallenge(data?.liveness ? data : { liveness: false });
    setChallengeKey((key) => key + 1);
    return data;
  };

  const handleMarkAttendance = async (event) => {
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

    setCheckingCode(true);
    try {
      await fetchChallenge(normalizedCode);
    } catch (error) {
      const data = error.response?.data || {};
      if (!error.response) {
        // Old server without the challenge route, or a network blip: the
        // single-photo check still works.
        setChallenge({ liveness: false });
      } else {
        addToast(data.message || "That code didn't work.", "error");
        if (data.expired) {
          clearAttendanceTimer();
          stepRef.current = ATTENDANCE_STEPS.IDLE;
          setAttendanceStep(ATTENDANCE_STEPS.IDLE);
          await exitFullscreen();
        }
        setCheckingCode(false);
        return;
      }
    }
    setCheckingCode(false);

    setPendingAttendanceCode(normalizedCode);
    stepRef.current = ATTENDANCE_STEPS.FACE;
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

  const refreshAfterMark = async () => {
    try {
      const [sessionsResponse, historyResponse, statsResponse, coursesResponse] =
        await Promise.all([
          apiClient.get("/student/active-sessions"),
          apiClient.get("/student/attendance-history"),
          apiClient.get("/student/attendance-stats"),
          apiClient.get("/student/my-courses"),
        ]);
      setActiveSessions(sessionsResponse.data.sessions || []);
      setAttendanceHistory(historyResponse.data.history || []);
      setAttendanceStats(statsResponse.data);
      setMyCourses(coursesResponse.data?.courses || []);
    } catch {
      /* next poll catches up */
    }
  };

  const submitAttendanceWithFace = async (faceImage, livenessFrames = null) => {
    if (!pendingAttendanceCode || stepRef.current === ATTENDANCE_STEPS.SUBMITTING) {
      return;
    }

    stepRef.current = ATTENDANCE_STEPS.SUBMITTING;
    setAttendanceStep(ATTENDANCE_STEPS.SUBMITTING);

    try {
      const location = locationRef.current ? await locationRef.current : null;

      const response = await apiClient.post("/attendance/mark", {
        code: pendingAttendanceCode,
        ...(livenessFrames
          ? { livenessFrames, challengeToken: challenge?.challengeToken }
          : { faceImage }),
        ...(location || {}),
      });

      if (response.data?.success) {
        addToast(response.data.message || "Attendance marked.", response.data.flagged ? "info" : "success");

        markSessionCompleted(activeVerificationSessionIdRef.current);

        setSessionCode("");
        setPendingAttendanceCode("");
        locationRef.current = null;
        setChallenge(null);

        // The code is still live: stay here until it runs out (the timer
        // keeps going and releases the screen at zero).
        const secondsLeft = sessionEndAtRef.current
          ? Math.round((sessionEndAtRef.current - Date.now()) / 1000)
          : 0;
        if (secondsLeft > 0) {
          stepRef.current = ATTENDANCE_STEPS.HOLD;
          setAttendanceStep(ATTENDANCE_STEPS.HOLD);
          void requestWakeLock().then((lock) => {
            wakeLockRef.current = lock;
          });
          void refreshAfterMark();
          return;
        }

        clearAttendanceTimer();
        stepRef.current = ATTENDANCE_STEPS.IDLE;
        setAttendanceStep(ATTENDANCE_STEPS.IDLE);
        setTimeRemaining(0);
        activeVerificationSessionIdRef.current = null;
        sessionEndAtRef.current = null;

        await exitFullscreen();
        await refreshAfterMark();
      }
    } catch (error) {
      const data = error.response?.data || {};
      const message =
        data.error?.message ||
        data.message ||
        (error.response ? "Couldn't mark attendance." : "No connection. Check your internet and try again.");

      addToast(message, "error");

      // Session over / already done / forfeited: close the flow
      if (data.expired || data.forfeited || /already marked/i.test(message)) {
        clearAttendanceTimer();
        stepRef.current = ATTENDANCE_STEPS.IDLE;
        setAttendanceStep(ATTENDANCE_STEPS.IDLE);
        setPendingAttendanceCode("");
        activeVerificationSessionIdRef.current = null;
        await exitFullscreen();
        await refreshAfterMark();
        return;
      }

      // Wrong code goes back to the code; a face / live-check problem lets
      // them try the face check again (with a fresh head-turn order).
      const backToCode = /code/i.test(message) && !/face/i.test(message) && !data.retry;
      if (!backToCode && livenessFrames) {
        try {
          await fetchChallenge(pendingAttendanceCode);
        } catch {
          /* the old challenge is used; the server will say if it expired */
        }
      }
      stepRef.current = backToCode ? ATTENDANCE_STEPS.CODE : ATTENDANCE_STEPS.FACE;
      setAttendanceStep(stepRef.current);
      if (backToCode) setPendingAttendanceCode("");
    }
  };

  const handleFaceCaptureCancel = () => {
    stepRef.current = ATTENDANCE_STEPS.CODE;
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

  const recentHistory = useMemo(() => attendanceHistory.slice(0, 5), [attendanceHistory]);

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
  const hasClasses = Number(attendanceStats.totalClasses) > 0;
  const attendanceOnTrack = attendancePercentage >= threshold;
  const liveSessions = activeSessions.filter((session) => !isSessionExpired(session));
  const openSessions = liveSessions.filter(
    (session) => !isSessionDone(session) && !session.forfeited,
  );
  const approvedCourses = (myCourses || []).filter((course) => course.status === "approved");
  const waitingCourses = (myCourses || []).filter((course) => course.status === "pending");
  const lowCourses = approvedCourses.filter(
    (course) => course.percentage !== null && course.sessionsHeld > 0 && course.percentage < threshold,
  );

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
            className={`${styles.heroChip} ${!hasClasses ? styles.chipNeutral : attendanceOnTrack ? styles.chipGood : styles.chipLow
              }`}
          >
            <span />
            {!hasClasses ? "No classes yet" : attendanceOnTrack ? "On track" : `Below ${threshold}%`}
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
              {hasClasses ? (
                <>
                  You attended <strong>{attendanceStats.present}</strong> of{" "}
                  <strong>{attendanceStats.totalClasses}</strong> classes so far.
                </>
              ) : approvedCourses.length > 0 ? (
                "Your attendance appears here after your first class."
              ) : (
                "Join your courses to start tracking attendance."
              )}
            </p>

            <div className={styles.target}>
              <div>
                <span>Minimum target</span>
                <strong>{threshold}%</strong>
              </div>
              <div className={styles.targetTrack}>
                <span style={{ width: `${attendancePercentage}%` }} />
                <i aria-hidden="true" style={{ left: `${threshold}%` }} />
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

        {openSessions.length > 0 ? (
          <button
            type="button"
            className={styles.markButton}
            onClick={() => void handleJoinSession()}
            disabled={preparing}
          >
            <i className={`bx ${preparing ? "bx-loader-alt bx-spin" : "bx-scan"}`} aria-hidden="true" />
            {preparing ? "Getting camera ready…" : "Mark attendance"}
            {!preparing && <span className={styles.markCount}>{openSessions.length} live</span>}
          </button>
        ) : approvedCourses.length === 0 ? (
          <button
            type="button"
            className={styles.markButton}
            onClick={() => navigate("/student/courses?tab=find")}
          >
            <i className="bx bx-book-add" aria-hidden="true" />
            Join your courses
          </button>
        ) : (
          <div className={styles.markIdle} role="status">
            <i className="bx bx-time-five" aria-hidden="true" />
            <span>
              <strong>No class is taking attendance</strong>
              <small>This turns into a button when your faculty starts one.</small>
            </span>
          </div>
        )}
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

      {/* Live classes: only when something is live (the hero already says when nothing is) */}
      {liveSessions.length > 0 && (
        <section className={styles.section} aria-labelledby="sessions-title">
          <div className={styles.sectionHeader}>
            <div>
              <span className={styles.sectionLabel}>Live classes</span>
              <h2 id="sessions-title">Active sessions</h2>
            </div>

            {liveSessions.length > 0 && (
              <span className={styles.liveIndicator}>
                <span />
                {liveSessions.length} live
              </span>
            )}
          </div>

          {liveSessions.length > 0 ? (
            <div className={styles.sessionGrid}>
              {liveSessions.map((session) => {
                const done = isSessionDone(session);
                const forfeited = Boolean(session.forfeited) || session.myStatus === "absent";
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
                        <i className="bx bx-book" aria-hidden="true" />
                        {session.courseCode || session.room || "Course"}
                      </span>
                      {session.geofence && (
                        <span>
                          <i className="bx bx-map-pin" aria-hidden="true" />
                          Location checked
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      className={`${styles.joinButton} ${done ? styles.joinDone : ""} ${forfeited ? styles.joinAbsent : ""}`}
                      disabled={done || forfeited || expired || preparing}
                      onClick={() => void handleJoinSession(session)}
                    >
                      <i
                        className={`bx ${done ? "bx-check-circle" : forfeited ? "bx-x-circle" : "bx-scan"}`}
                        aria-hidden="true"
                      />
                      {done
                        ? "You're marked present"
                        : forfeited
                          ? "Recorded absent"
                          : expired
                            ? "Time's up"
                            : "Mark attendance"}
                    </button>
                  </article>
                );
              })}
            </div>
          ) : null}
        </section>
      )}

      {/* ===== Needs your attention ===== */}
      {(lowCourses.length > 0 || answeredRequests.length > 0 || waitingCourses.length > 0) && (
        <section className={styles.section} aria-labelledby="attention-title">
          <div className={styles.sectionHeader}>
            <div>
              <span className={styles.sectionLabel}>Heads up</span>
              <h2 id="attention-title">Needs your attention</h2>
            </div>
          </div>
          <ul className={styles.courseList}>
            {lowCourses.map((course) => (
              <li key={`low-${course.courseId}`}>
                <Link to={`/student/attendance/${course.courseId}`} className={styles.alertRow}>
                  <span className={`${styles.alertIcon} ${styles.alertWarn}`}>
                    <i className="bx bx-error" aria-hidden="true" />
                  </span>
                  <span className={styles.courseInfo}>
                    <strong>
                      {course.courseCode} is at {course.percentage}%
                    </strong>
                    <span>
                      {attendanceAdvice({ attended: course.present, held: course.sessionsHeld, threshold }).text}
                    </span>
                  </span>
                  <i className={`bx bx-chevron-right ${styles.alertChevron}`} aria-hidden="true" />
                </Link>
              </li>
            ))}
            {answeredRequests.map((request) => (
              <li key={`req-${request.id}`}>
                <Link to={`/student/attendance/${request.course_id}`} className={styles.alertRow}>
                  <span
                    className={`${styles.alertIcon} ${request.status === "approved" ? styles.alertGood : styles.alertBad}`}
                  >
                    <i className={`bx ${request.status === "approved" ? "bx-check" : "bx-x"}`} aria-hidden="true" />
                  </span>
                  <span className={styles.courseInfo}>
                    <strong>
                      {request.status === "approved"
                        ? `Marked present in ${request.course_code}`
                        : `Request declined for ${request.course_code}`}
                    </strong>
                    <span>
                      Class on{" "}
                      {new Date(request.session_started_at).toLocaleDateString(undefined, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })}
                      {request.faculty_response &&
                        !["Approved", "Declined"].includes(request.faculty_response) &&
                        ` · “${request.faculty_response}”`}
                    </span>
                  </span>
                  <i className={`bx bx-chevron-right ${styles.alertChevron}`} aria-hidden="true" />
                </Link>
              </li>
            ))}
            {waitingCourses.length > 0 && (
              <li>
                <Link to="/student/courses" className={styles.alertRow}>
                  <span className={styles.alertIcon}>
                    <i className="bx bx-time-five" aria-hidden="true" />
                  </span>
                  <span className={styles.courseInfo}>
                    <strong>
                      {waitingCourses.length} course{waitingCourses.length === 1 ? "" : "s"} waiting for approval
                    </strong>
                    <span>{waitingCourses.map((c) => c.courseCode).join(", ")}</span>
                  </span>
                  <i className={`bx bx-chevron-right ${styles.alertChevron}`} aria-hidden="true" />
                </Link>
              </li>
            )}
          </ul>
        </section>
      )}

      {/* ===== Subjects ===== */}
      <section className={styles.section} aria-labelledby="courses-title">
        <div className={styles.sectionHeader}>
          <div>
            <span className={styles.sectionLabel}>This semester</span>
            <h2 id="courses-title">Your subjects</h2>
          </div>
          {approvedCourses.length > 0 && (
            <Link to="/student/attendance" className={styles.sectionAction} style={{ textDecoration: "none" }}>
              See attendance
              <i className="bx bx-chevron-right" aria-hidden="true" />
            </Link>
          )}
        </div>

        {myCourses === null ? (
          <div className={styles.courseSkeleton} aria-hidden="true" />
        ) : approvedCourses.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <i className="bx bx-book-open" aria-hidden="true" />
            </span>
            <h3>{waitingCourses.length ? "Waiting for your faculty" : "No courses yet"}</h3>
            <p>
              {waitingCourses.length
                ? "Your subjects show up here once your faculty approves your requests."
                : "Pick the courses you attend. Your faculty approves each request."}
            </p>
            <button
              type="button"
              className={styles.emptyAction}
              onClick={() => navigate(waitingCourses.length ? "/student/courses" : "/student/courses?tab=find")}
            >
              {waitingCourses.length ? "See my courses" : "Find your courses"}
            </button>
          </div>
        ) : (
          <ul className={styles.courseList}>
            {approvedCourses.map((course) => {
              const pct = course.percentage;
              return (
                <li key={course.registrationId}>
                  <Link to={`/student/attendance/${course.courseId}`} className={styles.courseRow}>
                    <span className={styles.courseSymbol}>
                      {(course.courseName || course.courseCode || "C")
                        .split(/\s+/)
                        .filter((word) => /^[A-Za-z]/.test(word) && !/^(of|and|the|lab)$/i.test(word))
                        .slice(0, 2)
                        .map((word) => word.charAt(0).toUpperCase())
                        .join("") || "C"}
                    </span>
                    <span className={styles.courseInfo}>
                      <strong>{course.courseName}</strong>
                      <span>{[course.courseCode, course.facultyName].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className={styles.coursePct}>
                      <strong className={pct !== null && pct < threshold ? styles.pctLow : ""}>
                        {pct === null ? "–" : `${pct}%`}
                      </strong>
                      <span>
                        {course.sessionsHeld > 0 ? `${course.present}/${course.sessionsHeld} classes` : "No classes yet"}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ===== Recent classes ===== */}
      {recentHistory.length > 0 && (
        <section className={styles.section} aria-labelledby="history-title">
          <div className={styles.sectionHeader}>
            <div>
              <span className={styles.sectionLabel}>Latest</span>
              <h2 id="history-title">Recent classes</h2>
            </div>
            <Link to="/student/attendance" className={styles.sectionAction} style={{ textDecoration: "none" }}>
              All classes
              <i className="bx bx-chevron-right" aria-hidden="true" />
            </Link>
          </div>
          <HistoryList records={recentHistory} onRequest={setRequestFor} />
        </section>
      )}

      {requestFor && (
        <RequestSheet
          record={requestFor}
          onClose={() => setRequestFor(null)}
          onSent={(record, message) => {
            setAttendanceHistory((previous) =>
              previous.map((item) =>
                item.id === record.id ? { ...item, canRequest: false, requestStatus: "pending" } : item,
              ),
            );
            setRequestFor(null);
            addToast(message || "Request sent to your faculty.", "success");
          }}
        />
      )}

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
              {challenge?.liveness ? (
                <LivenessCamera
                  key={challengeKey}
                  steps={challenge.steps}
                  busy={attendanceStep === ATTENDANCE_STEPS.SUBMITTING}
                  statusMessage="Checking it's really you…"
                  onCancel={handleFaceCaptureCancel}
                  onComplete={(frames) => void submitAttendanceWithFace(null, frames)}
                />
              ) : (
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
              )}
            </div>
          </div>
        )}

      {attendanceStep === ATTENDANCE_STEPS.HOLD && (
        <div className={styles.codeOverlay} role="dialog" aria-modal="true" aria-label="Attendance marked">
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
            <div className={`${styles.timerRing} ${styles.timerRingDone}`} style={timerRingStyle}>
              <div className={styles.timerInner}>
                <i className={`bx bx-check ${styles.holdTick}`} aria-hidden="true" />
                <strong>{formatTime(timeRemaining)}</strong>
                <span>until you can leave</span>
              </div>
            </div>

            <div className={styles.codeHeading} role="status">
              <span className={styles.holdLabel}>You're marked present</span>
              <h2>Stay on this screen</h2>
              <p>
                The class code is still live for {formatTime(timeRemaining)}. Keep this screen open
                until it runs out; then you're free to go.
              </p>
            </div>

            <div className={styles.codeNotice}>
              <i className="bx bx-shield-quarter" aria-hidden="true" />
              <p>
                Leaving now (switching apps or tabs, exiting full screen, locking the phone)
                <strong> removes your attendance</strong> for this class. This stops the code being
                passed to someone who isn't in the room.
              </p>
            </div>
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

              <button type="submit" disabled={sessionCode.length !== 6 || checkingCode}>
                {checkingCode ? "Checking code…" : "Continue to face check"}
                <i className="bx bx-right-arrow-alt" aria-hidden="true" />
              </button>
            </form>

            <div className={styles.codeNotice}>
              <i className="bx bx-shield-quarter" aria-hidden="true" />
              <p>
                Stay on this screen. Leaving it (switching apps or tabs, exiting full
                screen) marks you <strong>absent</strong> for this class.
              </p>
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

    </StudentShell>
  );
};

export default InClassStudentModern;