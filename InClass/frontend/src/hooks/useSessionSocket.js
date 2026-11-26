import { useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { getSocketUrl } from "../utils/apiConfig";

/**
 * Faculty live screen: real-time check-ins for ONE session.
 *
 *   useSessionSocket(sessionId, onAttendance, onSessionEnded, enabled)
 *
 * The server only lets the faculty who owns the session (or an admin) into
 * the session room, so student names never reach anyone else. The live
 * screen also polls, so if the socket can't connect nothing breaks.
 */
const useSessionSocket = (sessionId, onAttendance, onSessionEnded, enabled = true) => {
  const onAttendanceRef = useRef(onAttendance);
  const onEndedRef = useRef(onSessionEnded);

  useEffect(() => {
    onAttendanceRef.current = onAttendance;
    onEndedRef.current = onSessionEnded;
  }, [onAttendance, onSessionEnded]);

  useEffect(() => {
    const id = Number(sessionId);
    const token = localStorage.getItem("inclass_token");
    if (!enabled || !id || !token) return undefined;

    const socket = io(getSocketUrl(), {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    socket.on("connect", () => socket.emit("join:session", { sessionId: id }));

    const handleAttendance = (data) => onAttendanceRef.current?.(data);
    const handleEnded = (data) => {
      if (data?.sessionId && Number(data.sessionId) !== id) return;
      onEndedRef.current?.(data);
    };

    socket.on("attendance:marked", handleAttendance);
    socket.on("attendance:updated", handleAttendance);
    socket.on("session:ended", handleEnded);

    return () => {
      socket.emit("leave:session", { sessionId: id });
      socket.off("attendance:marked", handleAttendance);
      socket.off("attendance:updated", handleAttendance);
      socket.off("session:ended", handleEnded);
      socket.disconnect();
    };
  }, [sessionId, enabled]);
};

export default useSessionSocket;