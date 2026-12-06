// inclass-backend/utils/signInGuard.js
// Recognised devices, the new-device email code, and sign-in alerts.
//
// After a successful sign-in the browser gets a "device token" (signed, 180
// days, tied to the account and its token_version). Next time it sends it
// back with the login request:
//
//   recognised device      -> signed in as usual
//   new device, faculty or admin
//                          -> a 6-digit code is emailed; signing in finishes
//                             only after POST /api/auth/login/verify-device
//   new device, student    -> signed in, and an email says "new sign-in"
//
// Changing the password or "sign out everywhere" bumps token_version, which
// also forgets every recognised device.
//
// NEW_DEVICE_CODE=off in .env turns the code off (alerts still go out).
// Without email configured nothing is required, so nobody gets locked out.

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const pool = require("../db");
const logger = require("./logger");
const { sendOtpEmail, sendSignInAlert, emailConfigured } = require("./email");

const DEVICE_DAYS = 180;
const CODE_MINUTES = 10;
const MAX_CODE_ATTEMPTS = 5;
const CODE_ROLES = new Set(["faculty", "admin"]);

const hash = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");

function deviceLabel(req) {
    const ua = String(req.headers["user-agent"] || "");
    const browser =
        (/Edg\//.test(ua) && "Edge") ||
        (/OPR\/|Opera/.test(ua) && "Opera") ||
        (/SamsungBrowser/.test(ua) && "Samsung Internet") ||
        (/Chrome\//.test(ua) && "Chrome") ||
        (/Firefox\//.test(ua) && "Firefox") ||
        (/Safari\//.test(ua) && "Safari") ||
        "Browser";
    const os =
        (/Android/.test(ua) && "Android") ||
        (/iPhone|iPad|iPod/.test(ua) && "iPhone/iPad") ||
        (/Windows/.test(ua) && "Windows") ||
        (/Mac OS X|Macintosh/.test(ua) && "Mac") ||
        (/Linux/.test(ua) && "Linux") ||
        "unknown device";
    return `${browser} on ${os}`;
}

const clientIp = (req) => String(req.ip || "").replace(/^::ffff:/, "").slice(0, 64);

function maskEmail(email = "") {
    const [name, domain] = String(email).split("@");
    if (!domain) return "your email";
    const shown = name.length <= 2 ? name[0] : `${name.slice(0, 2)}`;
    return `${shown}${"•".repeat(Math.max(2, Math.min(6, name.length - shown.length)))}@${domain}`;
}

function issueDeviceToken(user) {
    return jwt.sign(
        { purpose: "device", sub: String(user.id), tv: Number(user.token_version) || 0, did: crypto.randomUUID() },
        process.env.JWT_SECRET,
        { expiresIn: `${DEVICE_DAYS}d` },
    );
}

function isRecognisedDevice(token, user) {
    if (!token || typeof token !== "string") return false;
    try {
        const p = jwt.verify(token, process.env.JWT_SECRET);
        return (
            p?.purpose === "device" &&
            String(p.sub) === String(user.id) &&
            (Number(p.tv) || 0) === (Number(user.token_version) || 0)
        );
    } catch {
        return false;
    }
}

const codeRequired = (user) =>
    CODE_ROLES.has(user.role) && emailConfigured() && String(process.env.NEW_DEVICE_CODE || "on").toLowerCase() !== "off";

async function recordSignIn(user, req, { newDevice, method = "password" }) {
    await pool
        .query(
            `INSERT INTO login_events (user_id, device, ip_address, new_device, method)
       VALUES ($1, $2, $3, $4, $5)`,
            [user.id, deviceLabel(req), clientIp(req), Boolean(newDevice), method],
        )
        .catch((e) => logger.warn("login event not saved: " + e.message));
}

/** Email the code for a new device. Returns { challengeToken, emailHint }. */
async function startDeviceCheck(user, req) {
    const recent = await pool.query(
        `SELECT 1 FROM otps WHERE user_id = $1 AND purpose = 'login' AND created_at > NOW() - INTERVAL '45 seconds'`,
        [user.id],
    );
    if (recent.rowCount === 0) {
        const code = crypto.randomInt(0, 1000000).toString().padStart(6, "0");
        await pool.query(
            `INSERT INTO otps (user_id, email, otp_hash, expires_at, purpose, attempts)
       VALUES ($1, $2, $3, NOW() + make_interval(mins => $4::int), 'login', 0)
       ON CONFLICT (user_id) DO UPDATE
         SET email = EXCLUDED.email, otp_hash = EXCLUDED.otp_hash, expires_at = EXCLUDED.expires_at,
             purpose = 'login', attempts = 0, created_at = CURRENT_TIMESTAMP`,
            [user.id, user.email, hash(code), CODE_MINUTES],
        );
        const sent = await sendOtpEmail({
            to: user.email,
            name: user.name,
            otp: code,
            expiresInMinutes: CODE_MINUTES,
            purpose: "login",
            device: deviceLabel(req),
        });
        if (!sent.success) logger.error("New-device code email failed", { userId: user.id });
    }

    const challengeToken = jwt.sign(
        { purpose: "device-code", sub: String(user.id), tv: Number(user.token_version) || 0 },
        process.env.JWT_SECRET,
        { expiresIn: `${CODE_MINUTES}m` },
    );
    return { challengeToken, emailHint: maskEmail(user.email), expiresIn: CODE_MINUTES * 60 };
}

/**
 * Checks the emailed code. Returns the user row (id, name, email, role,
 * token_version …) or throws an Error with .status and .code.
 */
async function verifyDeviceCode(challengeToken, code) {
    const fail = (message, errCode = "DEVICE_CODE_INVALID", status = 401) =>
        Object.assign(new Error(message), { status, code: errCode });

    let payload;
    try {
        payload = jwt.verify(String(challengeToken || ""), process.env.JWT_SECRET);
    } catch {
        throw fail("This sign-in took too long. Start again.", "DEVICE_CHALLENGE_EXPIRED", 400);
    }
    if (payload?.purpose !== "device-code") throw fail("Start signing in again.", "DEVICE_CHALLENGE_EXPIRED", 400);
    if (!/^[0-9]{6}$/.test(String(code || "").trim())) throw fail("Enter the 6-digit code from the email.", "DEVICE_CODE_INVALID", 400);

    const found = await pool.query(
        `SELECT u.*, o.otp_hash, o.expires_at, o.attempts
       FROM users u JOIN otps o ON o.user_id = u.id AND o.purpose = 'login'
      WHERE u.id = $1`,
        [Number(payload.sub)],
    );
    const row = found.rows[0];
    if (!row || new Date(row.expires_at).getTime() < Date.now()) {
        throw fail("That code has expired. Sign in again to get a new one.", "DEVICE_CHALLENGE_EXPIRED", 400);
    }
    if ((Number(row.token_version) || 0) !== (Number(payload.tv) || 0) || row.is_active === false) {
        throw fail("Start signing in again.", "DEVICE_CHALLENGE_EXPIRED", 400);
    }

    const a = Buffer.from(row.otp_hash, "hex");
    const b = Buffer.from(hash(String(code).trim()), "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        const used = Number(row.attempts || 0) + 1;
        if (used >= MAX_CODE_ATTEMPTS) {
            await pool.query("DELETE FROM otps WHERE user_id = $1", [row.id]);
            throw fail("Too many wrong codes. Sign in again to get a new one.", "DEVICE_CHALLENGE_EXPIRED", 400);
        }
        await pool.query("UPDATE otps SET attempts = $2 WHERE user_id = $1", [row.id, used]);
        throw fail(`That code is wrong. ${MAX_CODE_ATTEMPTS - used} attempt${MAX_CODE_ATTEMPTS - used === 1 ? "" : "s"} left.`);
    }

    await pool.query("DELETE FROM otps WHERE user_id = $1", [row.id]);
    return row;
}

/**
 * Last step of every sign-in (students, faculty, admins).
 *   issueToken(user) -> the login JWT for this kind of account
 * Sends the response itself.
 */
async function finishSignIn(req, res, user, { issueToken, body = {} }) {
    const recognised = isRecognisedDevice(req.body?.deviceToken, user);

    if (!recognised && codeRequired(user)) {
        const check = await startDeviceCheck(user, req);
        const message = `New device. We emailed a 6-digit code to ${check.emailHint}.`;
        return res.status(400).json({
            success: false,
            code: "DEVICE_VERIFICATION_REQUIRED",
            message,
            error: { message, code: "DEVICE_VERIFICATION_REQUIRED" },
            deviceChallenge: check,
        });
    }

    await recordSignIn(user, req, { newDevice: !recognised });
    if (!recognised && emailConfigured()) {
        // don't hold up the sign-in for the email
        sendSignInAlert({ to: user.email, name: user.name, device: deviceLabel(req), ip: clientIp(req) }).catch(() => { });
    }

    return res.json({
        success: true,
        message: "Login successful.",
        ...body,
        token: issueToken(user),
        deviceToken: recognised ? req.body.deviceToken : issueDeviceToken(user),
    });
}

module.exports = {
    deviceLabel,
    finishSignIn,
    issueDeviceToken,
    isRecognisedDevice,
    recordSignIn,
    verifyDeviceCode,
};