// inclass-backend/utils/mediaUrl.js
// Private photos: /uploads/* files are only served with a valid signature.
//
// The API hands out links like
//   /uploads/photo-123.jpg?exp=1795132800&sig=Xy...
// that stop working after ~1 day. Anyone who guesses or reuses an old file
// name gets 403. The expiry is rounded to 12-hour windows so the same photo
// keeps the same link for a while and browsers can cache it.

const crypto = require("crypto");
const path = require("path");

const WINDOW_SECONDS = 12 * 60 * 60;
const LIFETIME_SECONDS = 24 * 60 * 60;

const secret = () => process.env.MEDIA_URL_SECRET || process.env.JWT_SECRET || "";

function signature(fileName, exp) {
    return crypto
        .createHmac("sha256", secret())
        .update(`${fileName}:${exp}`)
        .digest("base64url")
        .slice(0, 32);
}

/** "/uploads/photo-1.jpg" -> "/uploads/photo-1.jpg?exp=...&sig=..." (null stays null) */
function signMediaUrl(url) {
    if (!url || typeof url !== "string" || !url.startsWith("/uploads/")) return url || null;
    const fileName = path.basename(url.split("?")[0]);
    const now = Math.floor(Date.now() / 1000);
    const exp = Math.ceil(now / WINDOW_SECONDS) * WINDOW_SECONDS + LIFETIME_SECONDS;
    return `/uploads/${encodeURIComponent(fileName)}?exp=${exp}&sig=${signature(fileName, exp)}`;
}

/** Express middleware for app.use("/uploads", requireSignedMedia, express.static(...)) */
function requireSignedMedia(req, res, next) {
    const fileName = path.basename(decodeURIComponent(req.path || ""));
    const exp = Number(req.query.exp);
    const sig = String(req.query.sig || "");

    const valid =
        fileName &&
        secret() &&
        Number.isInteger(exp) &&
        exp > Math.floor(Date.now() / 1000) &&
        sig.length === 32 &&
        crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(signature(fileName, exp)));

    if (!valid) {
        return res.status(403).json({ success: false, message: "This link has expired." });
    }
    return next();
}

module.exports = { signMediaUrl, requireSignedMedia };