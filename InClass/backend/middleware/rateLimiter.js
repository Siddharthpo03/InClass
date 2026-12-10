// inclass-backend/middleware/rateLimiter.js
// Rate limiting for auth, attendance and the API as a whole.
//
// Why not simply "per IP": a whole classroom on college Wi-Fi reaches the
// server from ONE public IP (NAT). Per-IP limits would block most of a class
// marking attendance in the same minute. So:
//   * signed-in requests are limited per USER (from the JWT),
//   * sign-in / sign-up are limited per IP + email (stops password guessing
//     on one account) with a generous per-IP ceiling on top,
//   * anonymous traffic keeps a per-IP limit sized for a shared network.

const jwt = require("jsonwebtoken");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const isTest = () => process.env.NODE_ENV === "test";

const ipKey = (req) => ipKeyGenerator(req.ip || req.socket?.remoteAddress || "unknown");

/** User id from a valid Bearer token, or null. Cached on the request. */
function tokenUserId(req) {
  if (req._rlUserId !== undefined) return req._rlUserId;
  let id = null;
  const header = req.headers?.authorization || "";
  if (header.startsWith("Bearer ") && process.env.JWT_SECRET) {
    try {
      const payload = jwt.verify(header.slice(7), process.env.JWT_SECRET);
      id = payload?.id ?? payload?.userId ?? null;
    } catch {
      id = null; // invalid/expired token: treat as anonymous
    }
  }
  req._rlUserId = id;
  return id;
}

const userOrIpKey = (req) => {
  const id = tokenUserId(req);
  return id !== null ? `u:${id}` : `ip:${ipKey(req)}`;
};

const emailOf = (req) =>
  String(req.body?.email || req.body?.identifier || req.body?.userId || "")
    .trim()
    .toLowerCase()
    .slice(0, 254);

function limiter({ windowMs, limit, keyGenerator, message, code = "RATE_LIMIT_EXCEEDED" }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator,
    skip: isTest,
    handler: (req, res) => {
      res.status(429).json({ success: false, error: { message, code } });
    },
  });
}

// -------- 1. Sign in / sign up --------
const AUTH_MESSAGE = "Too many attempts. Please wait a few minutes and try again.";

// Password guessing against one account (from one network)
const perAccountAuthLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  keyGenerator: (req) => `${ipKey(req)}|${emailOf(req) || "-"}`,
  message: AUTH_MESSAGE,
});

// Whole-network ceiling: big enough for a class signing in together
const perNetworkAuthLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  keyGenerator: (req) => `auth:${ipKey(req)}`,
  message: AUTH_MESSAGE,
});

const authLimiter = [perAccountAuthLimiter, perNetworkAuthLimiter];
const loginLimiter = authLimiter;

// -------- 2. Attendance --------
// A student needs only a few calls per session (mark, maybe a retry, forfeit).
const attendanceLimiter = limiter({
  windowMs: 60 * 1000,
  limit: (req) => (tokenUserId(req) !== null ? 20 : 300),
  keyGenerator: userOrIpKey,
  message: "Too many attendance requests. Please wait a moment and try again.",
});

// -------- 3. Whole API --------
// Per user: ~1 request/second sustained is plenty (the faculty live screen
// refreshes every 3 s). Anonymous: per network, sized for a classroom.
const globalLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: (req) => (tokenUserId(req) !== null ? 1000 : 3000),
  keyGenerator: userOrIpKey,
  message: "Too many requests. Please try again later.",
});

// -------- OTP --------
const otpSendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) =>
    req.otpRecipientEmail || req.body?.email || req.body?.userId || ipKey(req),
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      error: {
        message: "Please wait before requesting another OTP.",
        code: "OTP_RATE_LIMIT_EXCEEDED",
      },
    });
  },
});

// Guessing an OTP: per account, not per network
const otpVerifyLimiter = limiter({
  windowMs: 60 * 1000,
  limit: 5,
  keyGenerator: (req) => `${ipKey(req)}|${emailOf(req) || "-"}`,
  message: "Too many OTP verification attempts. Please try again later.",
  code: "OTP_VERIFY_RATE_LIMIT_EXCEEDED",
});

// Public site forms (contact, report, newsletter...): 6 per 15 min per network
const publicFormLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 6,
  keyGenerator: ipKey,
  message: "Too many messages from this network. Please try again in a few minutes.",
  code: "FORM_RATE_LIMIT_EXCEEDED",
});

module.exports = {
  publicFormLimiter,
  authLimiter,
  loginLimiter,
  attendanceLimiter,
  globalLimiter,
  otpSendLimiter,
  otpVerifyLimiter,
};