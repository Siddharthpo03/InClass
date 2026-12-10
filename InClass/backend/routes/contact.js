// ===========================================================================
// Public site forms: contact, report an issue, support, newsletter, careers.
//   POST /api/contact   { kind, name, email, phone?, subject?, message?, details?, website? }
// Each message is stored (admins read them under Admin -> Messages) and, when
// email is set up, forwarded to SUPPORT_INBOX.
// ===========================================================================
const express = require("express");
const crypto = require("crypto");

const pool = require("../db");
const logger = require("../utils/logger");
const { publicFormLimiter } = require("../middleware/rateLimiter");
const { sendNotice, emailConfigured } = require("../utils/email");

const router = express.Router();

const KINDS = {
    contact: { label: "Contact message", needsMessage: true },
    report: { label: "Issue report", needsMessage: true },
    support: { label: "Support request", needsMessage: true },
    newsletter: { label: "Newsletter sign-up", needsMessage: false },
    job: { label: "Job application", needsMessage: true },
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const clean = (value, max) =>
    typeof value === "string" ? value.split(String.fromCharCode(0)).join("").trim().slice(0, max) : "";

// Only simple text values in details (no nested objects, bounded size)
function cleanDetails(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out = {};
    for (const [key, value] of Object.entries(raw).slice(0, 15)) {
        const k = clean(key, 40).replace(/[^\w-]/g, "");
        if (!k) continue;
        if (typeof value === "string") {
            const text = clean(value, 1000);
            if (text) out[k] = text;
        }
        else if (typeof value === "number" || typeof value === "boolean") out[k] = value;
    }
    return out;
}

router.post("/", publicFormLimiter, async (req, res) => {
    const body = req.body || {};
    // Bots fill every field, people never see this one: pretend it worked
    if (clean(body.website, 200)) return res.json({ success: true });

    const kind = clean(body.kind, 20);
    const meta = KINDS[kind];
    const email = clean(body.email, 255).toLowerCase();
    const name = clean(body.name, 120);
    const subject = clean(body.subject, 200);
    const message = clean(body.message, 5000);
    const phone = clean(body.phone, 40);
    const details = cleanDetails(body.details);

    if (!meta) return res.status(400).json({ success: false, message: "Unknown form." });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ success: false, message: "Enter a valid email address." });
    if (meta.needsMessage && message.length < 5) {
        return res.status(400).json({ success: false, message: "Please write a few words about it." });
    }

    try {
        const ipHash = crypto
            .createHash("sha256")
            .update(`${req.ip || ""}|${process.env.JWT_SECRET || ""}`)
            .digest("hex");

        if (kind === "newsletter") {
            await pool.query(
                `INSERT INTO contact_messages (kind, email, name, ip_hash, user_agent)
         VALUES ('newsletter', $1, $2, $3, $4)
         ON CONFLICT (LOWER(email)) WHERE kind = 'newsletter' DO NOTHING`,
                [email, name || null, ipHash, clean(req.get("user-agent"), 255)],
            );
            return res.json({ success: true });
        }

        const { rows } = await pool.query(
            `INSERT INTO contact_messages (kind, name, email, phone, subject, message, details, ip_hash, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
            [kind, name || null, email, phone || null, subject || null, message, details, ipHash, clean(req.get("user-agent"), 255)],
        );

        // Forward it, without making the visitor wait for the mail server
        const inbox = process.env.SUPPORT_INBOX;
        if (inbox && emailConfigured()) {
            const rowsTable = [
                ["From", name ? `${name} <${email}>` : email],
                ...(phone ? [["Phone", phone]] : []),
                ...(subject ? [["Subject", subject]] : []),
                ...Object.entries(details).map(([k, v]) => [k.replace(/[_-]/g, " "), String(v)]),
            ];
            sendNotice({
                to: inbox,
                subject: `[InClass] ${meta.label}${subject ? `: ${subject}` : ""}`,
                heading: meta.label,
                paragraphs: [message],
                table: { head: ["", ""], rows: rowsTable },
                button: process.env.FRONTEND_URL ? { label: "Open in admin", url: `${process.env.FRONTEND_URL}/admin/messages` } : null,
                logLabel: "Form message forwarded",
            }).catch((err) => logger.warn("Form message email failed", { error: err.message, id: rows[0].id }));
        }

        res.json({ success: true });
    } catch (err) {
        logger.error("Form message failed", { error: err.message, kind });
        res.status(500).json({ success: false, message: "We couldn't send that. Please try again, or email us." });
    }
});

module.exports = router;