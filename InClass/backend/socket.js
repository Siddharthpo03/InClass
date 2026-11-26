// inclass-backend/socket.js
// Socket.io server with strict CORS (no wildcard) and structured logging.
// Origins: prefer array from server.js (app.locals.allowedOrigins), else SOCKET_ORIGINS, else defaults.

const jwt = require("jsonwebtoken");
const logger = require("./utils/logger");
const pool = require("./db");
const { checkTokenCurrent } = require("./utils/sessionGuard");
const Sentry = process.env.SENTRY_DSN ? require("@sentry/node") : null;

const DEFAULT_ALLOWED_ORIGINS = [
  process.env.FRONTEND_URL,
  "https://inclass.siddharthp.com",
  "http://localhost:5173",
].filter(Boolean);

function resolveAllowedOrigins(options = {}) {
  if (Array.isArray(options.origin) && options.origin.length > 0) {
    return options.origin;
  }
  if (process.env.SOCKET_ORIGINS) {
    const fromEnv = process.env.SOCKET_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (fromEnv.length > 0) {
      return fromEnv;
    }
  }
  return DEFAULT_ALLOWED_ORIGINS;
}

let io = null;
let disconnectTimestamps = [];

module.exports = {
  init: (server, options = {}) => {
    const { Server } = require("socket.io");

    const allowedOrigins = resolveAllowedOrigins(options);

    logger.info("Socket.io allowed origins", { origins: allowedOrigins });

    io = new Server(server, {
      cors: {
        origin: (origin, callback) => {
          if (!origin) {
            return callback(null, true);
          }
          if (allowedOrigins.includes(origin)) {
            return callback(null, true);
          }
          const error = new Error("Not allowed by CORS: " + origin);
          logger.warn("Socket.io CORS blocked", { origin });
          if (Sentry) {
            Sentry.captureException(error);
          }
          return callback(error, false);
        },
        methods: ["GET", "POST"],
        credentials: true,
      },
      transports: ["websocket", "polling"],
    });

    // ---- Every connection must carry a valid sign-in token ----
    io.use((socket, next) => {
      const token =
        socket.handshake.auth?.token ||
        String(socket.handshake.headers?.authorization || "").replace(/^Bearer\s+/i, "");
      if (!token || !process.env.JWT_SECRET) {
        return next(new Error("UNAUTHORIZED"));
      }
      let payload;
      try {
        payload = jwt.verify(token, process.env.JWT_SECRET);
        if (!payload?.id || !payload?.role) throw new Error("not a login token");
        socket.user = { id: Number(payload.id), role: payload.role };
      } catch {
        return next(new Error("UNAUTHORIZED"));
      }
      return checkTokenCurrent(payload)
        .then((state) => next(state.ok ? undefined : new Error("UNAUTHORIZED")))
        .catch(() => next(new Error("UNAUTHORIZED")));
    });

    io.on("connection", (socket) => {
      const user = socket.user;
      logger.info("Socket connected", { socketId: socket.id, userId: user.id, role: user.role });

      // Joins are only honoured when the signed-in user belongs in that room.
      const joinIf = async (room, check) => {
        try {
          if (await check()) {
            socket.join(room);
            return true;
          }
          logger.warn("Socket join refused", { socketId: socket.id, userId: user.id, room });
        } catch (error) {
          logger.warn("Socket join check failed", { room, error: error.message });
        }
        return false;
      };
      const isAdmin = () => user.role === "admin";
      const sameId = (value) => Number(value) === user.id;

      const ownsSession = async (sessionId) => {
        if (isAdmin()) return true;
        if (user.role !== "faculty") return false;
        const { rowCount } = await pool.query(
          `SELECT 1 FROM sessions s JOIN courses c ON c.id = s.course_id
            WHERE s.id = $1 AND (s.faculty_id = $2 OR c.faculty_id = $2)`,
          [Number(sessionId), user.id],
        );
        return rowCount > 0;
      };

      const inCourse = async (courseId) => {
        if (isAdmin()) return true;
        const sql =
          user.role === "faculty"
            ? "SELECT 1 FROM courses WHERE id = $1 AND faculty_id = $2"
            : "SELECT 1 FROM registrations WHERE course_id = $1 AND student_id = $2 AND status = 'approved'";
        const { rowCount } = await pool.query(sql, [Number(courseId), user.id]);
        return rowCount > 0;
      };

      const myColumn = async (column) => {
        const { rows } = await pool.query(`SELECT ${column} AS v FROM users WHERE id = $1`, [user.id]);
        return rows[0]?.v ?? null;
      };

      // Session rooms: live check-ins with student names -> faculty only
      const joinSession = async (data, ack) => {
        const sessionId = Number(data?.sessionId);
        if (!sessionId) return;
        const ok = await joinIf(`session:${sessionId}`, () => ownsSession(sessionId));
        if (ok) {
          socket.join(`session_${sessionId}`);
          socket.emit("sessionJoined", { sessionId, room: `session:${sessionId}` });
        }
        if (typeof ack === "function") ack({ ok });
      };
      socket.on("joinSession", joinSession);
      socket.on("join:session", joinSession);
      socket.on("leave:session", (data) => {
        socket.leave(`session_${data?.sessionId}`);
        socket.leave(`session:${data?.sessionId}`);
      });
      socket.on("leaveSession", (sessionId) => {
        socket.leave(`session_${sessionId}`);
        socket.leave(`session:${sessionId}`);
      });

      // Personal rooms
      socket.on("join:faculty", (data) =>
        joinIf(`faculty:${data?.facultyId}`, () => isAdmin() || (user.role === "faculty" && sameId(data?.facultyId))),
      );
      socket.on("leave:faculty", (data) => socket.leave(`faculty:${data?.facultyId}`));

      const joinStudent = (data) =>
        joinIf(`student:${data?.studentId}`, () => user.role === "student" && sameId(data?.studentId));
      socket.on("join:student", joinStudent);
      socket.on("student:join", joinStudent);
      socket.on("leave:student", (data) => socket.leave(`student:${data?.studentId}`));

      socket.on("join:admin", () => joinIf(`admin:${user.id}`, isAdmin));
      socket.on("join:admin:all", () => joinIf("admins", isAdmin));

      // College / department rooms: only your own
      socket.on("join:college", (data) =>
        joinIf(`college:${data?.collegeId}`, async () =>
          isAdmin() || Number(await myColumn("college_id")) === Number(data?.collegeId),
        ),
      );
      socket.on("leave:college", (data) => socket.leave(`college:${data?.collegeId}`));
      socket.on("join:department", (data) =>
        joinIf(`department:${data?.departmentId}`, async () =>
          isAdmin() || Number(await myColumn("department_id")) === Number(data?.departmentId),
        ),
      );
      socket.on("leave:department", (data) => socket.leave(`department:${data?.departmentId}`));

      // Course rooms (session started / ended): enrolled students + its faculty
      socket.on("joinClass", async (data) => {
        const classId = Number(data?.classId);
        if (!classId) return;
        const ok = await joinIf(`class_${classId}`, () => inCourse(classId));
        if (ok) socket.emit("classJoined", { classId, room: `class_${classId}` });
      });
      socket.on("leaveClass", (classId) => socket.leave(`class_${classId}`));

      // Handle disconnection with spike monitoring
      socket.on("disconnect", (reason) => {
        const now = Date.now();
        disconnectTimestamps.push(now);
        disconnectTimestamps = disconnectTimestamps.filter(
          (ts) => now - ts <= 60 * 1000,
        );

        logger.info("Socket disconnected", {
          socketId: socket.id,
          reason,
          recentDisconnects: disconnectTimestamps.length,
        });

        if (disconnectTimestamps.length > 20) {
          logger.warn("High disconnect spike detected", {
            countLastMinute: disconnectTimestamps.length,
          });
        }
      });

      // Error handling
      socket.on("error", (error) => {
        const payload = {
          socketId: socket.id,
          message: error && error.message ? error.message : String(error),
        };
        logger.error("Socket error", payload);
        if (Sentry) {
          Sentry.captureException(error);
        }
      });
    });

    return io;
  },
  getIO: () => {
    if (!io) {
      throw new Error("Socket.io not initialized. Call init() first.");
    }
    return io;
  },
};