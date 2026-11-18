import { useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { getSocketUrl } from "../utils/apiConfig";

/**
 * Mirrors the connection pattern of useFacultySocket, but on the student
 * side. It accepts either the modern options object or the legacy
 * positional/enrollment array shape used by older student pages.
 */
// The socket server is the API server, not the website's own address.
const SOCKET_URL = getSocketUrl();

const useStudentSocket = (...args) => {
  const legacyCourseIds = Array.isArray(args[0]) ? args[0] : [];
  const isLegacyCall = Array.isArray(args[0]) || typeof args[0] !== "object";

  const legacyOptions = isLegacyCall
    ? {
      courseIds: legacyCourseIds,
      onSessionStarted: args[1],
      onSessionEnded: args[2],
      onAttendanceUpdated: args[3],
      enabled: args[4] ?? true,
    }
    : args[0] || {};

  const {
    studentId,
    collegeId,
    departmentId,
    courseIds = legacyCourseIds,
    onSessionStarted,
    onSessionEnded,
    onAttendanceUpdated,
    enabled = true,
  } = legacyOptions;

  const socketRef = useRef(null);

  // Keep the latest callbacks in refs so the socket doesn't need to be
  // torn down and reconnected every time a parent re-renders with new
  // (but functionally identical) callback props.
  const onSessionStartedRef = useRef(onSessionStarted);
  const onSessionEndedRef = useRef(onSessionEnded);
  const onAttendanceUpdatedRef = useRef(onAttendanceUpdated);

  useEffect(() => {
    onSessionStartedRef.current = onSessionStarted;
    onSessionEndedRef.current = onSessionEnded;
    onAttendanceUpdatedRef.current = onAttendanceUpdated;
  }, [onSessionStarted, onSessionEnded, onAttendanceUpdated]);

  useEffect(() => {
    if (!enabled || (!studentId && courseIds.length === 0)) {
      return undefined;
    }

    const token = localStorage.getItem("inclass_token");

    const socket = io(SOCKET_URL, {
      auth: token ? { token } : undefined,
      transports: ["websocket", "polling"],
    });

    socketRef.current = socket;

    socket.on("connect", () => {
      // Join rooms so the backend can target broadcasts narrowly instead
      // of fanning out to every connected client.
      socket.emit("join:student", {
        studentId,
        collegeId,
        departmentId,
      });

      courseIds.filter(Boolean).forEach((courseId) => {
        socket.emit("joinClass", { classId: courseId });
      });
    });

    const handleSessionStarted = (data) => {
      onSessionStartedRef.current?.(data);
    };

    const handleSessionEnded = (data) => {
      onSessionEndedRef.current?.(data);
    };

    const handleAttendanceUpdated = (data) => {
      onAttendanceUpdatedRef.current?.(data);
    };

    socket.on("sessionStarted", handleSessionStarted);
    socket.on("session:started", handleSessionStarted);
    socket.on("sessionEnded", handleSessionEnded);
    socket.on("session:ended", handleSessionEnded);
    socket.on("attendance:marked", handleAttendanceUpdated);
    socket.on("attendance:updated", handleAttendanceUpdated);

    return () => {
      socket.off("sessionStarted", handleSessionStarted);
      socket.off("session:started", handleSessionStarted);
      socket.off("sessionEnded", handleSessionEnded);
      socket.off("session:ended", handleSessionEnded);
      socket.off("attendance:marked", handleAttendanceUpdated);
      socket.off("attendance:updated", handleAttendanceUpdated);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [enabled, studentId, collegeId, departmentId, courseIds]);

  return socketRef.current;
};

export default useStudentSocket;