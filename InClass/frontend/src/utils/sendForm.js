import apiClient from "./apiClient";

// Public site forms -> POST /api/contact (stored + emailed to the team).
// `website` is a hidden trap field: people never fill it, bots do.
export const HONEYPOT_FIELD = "website";

/** Returns { ok: true } or { ok: false, message }. */
export async function sendForm(kind, { name, email, phone, subject, message, details, website } = {}) {
    try {
        await apiClient.post("/contact", { kind, name, email, phone, subject, message, details, website });
        return { ok: true };
    } catch (error) {
        const data = error.response?.data || {};
        return {
            ok: false,
            message:
                data.message ||
                data.error?.message ||
                (error.response ? "We couldn't send that. Please try again." : "No connection. Check your internet and try again."),
        };
    }
}

/** Hidden field for sendForm's bot trap. Keep it out of sight and out of tab order. */
export const honeypotProps = {
    type: "text",
    name: HONEYPOT_FIELD,
    tabIndex: -1,
    autoComplete: "off",
    "aria-hidden": true,
    style: { position: "absolute", left: "-10000px", width: 1, height: 1, opacity: 0 },
};