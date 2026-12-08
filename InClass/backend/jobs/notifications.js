// inclass-backend/jobs/notifications.js
// Scheduled emails (India time):
//
//   Every day 6:30 PM   low-attendance warning to students
//                       one email per student per subject when they fall
//                       below the line (ATTENDANCE_THRESHOLD, default 75%),
//                       again only after they've recovered and dropped again
//   Monday 8:10 AM      weekly summary to faculty (last 7 days per course)
//
// Nobody is emailed when:
//   - they turned that email off (users.email_prefs) or clicked "stop these emails"
//   - their institution switched student alerts off (colleges.settings)
//   - their account is disabled, or the course is archived
//
// Gmail allows roughly 500 emails a day, so each run sends at most
// NOTIFY_MAX_PER_RUN (default 150); the rest go out on the next run.
// NOTIFICATIONS=off in .env stops both jobs.

const cron = require("node-cron");
const jwt = require("jsonwebtoken");
const pool = require("../db");
const logger = require("../utils/logger");
const { sendNotice, emailConfigured } = require("../utils/email");

const TZ = "Asia/Kolkata";
const threshold = () => Number(process.env.ATTENDANCE_THRESHOLD || 75);
const minClasses = () => Math.max(1, Number(process.env.ATTENDANCE_ALERT_MIN_CLASSES) || 4);
const maxPerRun = () => Math.max(1, Number(process.env.NOTIFY_MAX_PER_RUN) || 150);
const site = () =>
    (process.env.FRONTEND_URL || process.env.CLIENT_URL || "https://inclass.siddharthp.com").split(",")[0].trim().replace(/\/$/, "");

/** Link that turns one kind of email off without signing in. */
function stopLink(userId, kind) {
    const token = jwt.sign({ purpose: "unsubscribe", sub: String(userId), kind }, process.env.JWT_SECRET);
    return `${site()}/email-settings?token=${encodeURIComponent(token)}`;
}

/** Runs fn only if no other server holds the lock (safe with 2+ servers). */
async function withLock(lockId, fn) {
    const client = await pool.connect();
    try {
        const { rows } = await client.query("SELECT pg_try_advisory_lock($1) AS ok", [lockId]);
        if (!rows[0].ok) return { skipped: true };
        try {
            return await fn();
        } finally {
            await client.query("SELECT pg_advisory_unlock($1)", [lockId]);
        }
    } finally {
        client.release();
    }
}

const advice = (attended, held, t) => {
    const need = Math.ceil(((t / 100) * held - attended) / (1 - t / 100) - 1e-9);
    return need > 0 ? `Attend the next ${need} class${need === 1 ? "" : "es"} in a row to get back to ${t}%.` : "";
};

// ---------------------------------------------------------------------------
// Low-attendance warnings
// ---------------------------------------------------------------------------
async function runLowAttendanceAlerts() {
    const t = threshold();
    return withLock(918401, async () => {
        // Everyone's % per subject (closed classes only)
        const { rows } = await pool.query(
            `WITH per AS (
         SELECT r.student_id, c.id AS course_id, c.code, c.title, f.name AS faculty_name,
                COUNT(a.id)::int AS held,
                COUNT(a.id) FILTER (WHERE a.status IN ('present', 'late', 'excused'))::int AS attended
           FROM registrations r
           JOIN courses c  ON c.id = r.course_id AND c.is_active
           JOIN users f    ON f.id = c.faculty_id
           JOIN sessions s ON s.course_id = c.id AND s.is_active = FALSE
           LEFT JOIN attendance a ON a.session_id = s.id AND a.student_id = r.student_id
          WHERE r.status = 'approved'
          GROUP BY r.student_id, c.id, c.code, c.title, f.name
       )
       SELECT per.*, ROUND(100.0 * per.attended / NULLIF(per.held, 0))::int AS pct,
              u.name, u.email, u.email_prefs, u.is_active,
              COALESCE((col.settings->>'student_alerts')::boolean, TRUE) AS college_allows,
              (al.student_id IS NOT NULL) AS already_warned
         FROM per
         JOIN users u ON u.id = per.student_id
         LEFT JOIN colleges col ON col.id = u.college_id
         LEFT JOIN attendance_alerts al ON al.student_id = per.student_id AND al.course_id = per.course_id
        WHERE per.held > 0`,
        );

        // Back above the line: forget the warning so a new drop warns again
        const recovered = rows.filter((r) => r.already_warned && r.pct >= t);
        for (const r of recovered) {
            await pool.query("DELETE FROM attendance_alerts WHERE student_id = $1 AND course_id = $2", [r.student_id, r.course_id]);
        }

        const due = rows.filter(
            (r) =>
                !r.already_warned &&
                r.pct < t &&
                r.held >= minClasses() &&
                r.is_active &&
                r.college_allows &&
                r.email_prefs?.low_attendance !== false,
        );

        let sent = 0;
        for (const r of due.slice(0, maxPerRun())) {
            const result = await sendNotice({
                to: r.email,
                subject: `${r.code}: your attendance is ${r.pct}%`,
                heading: `Your attendance in ${r.code} is below ${t}%`,
                logLabel: "Low-attendance alert",
                paragraphs: [
                    `Hello ${r.name},`,
                    `You've attended ${r.attended} of ${r.held} classes of ${r.code} ${r.title} (${r.faculty_name}). That's ${r.pct}%, below the ${t}% minimum.`,
                    advice(r.attended, r.held, t),
                    "If you were in a class but couldn't mark attendance, open InClass → Attendance and tap “I was in class” on that class (within a few days).",
                ].filter(Boolean),
                button: { label: "See my attendance", url: `${site()}/student/attendance/${r.course_id}` },
                footer: {
                    note: "You get this once per subject when you fall below the minimum.",
                    label: "Stop these emails",
                    url: stopLink(r.student_id, "low_attendance"),
                },
            });
            if (result.success) {
                sent += 1;
                await pool.query(
                    `INSERT INTO attendance_alerts (student_id, course_id, percentage) VALUES ($1, $2, $3)
           ON CONFLICT (student_id, course_id) DO UPDATE SET percentage = EXCLUDED.percentage, sent_at = NOW()`,
                    [r.student_id, r.course_id, r.pct],
                );
            }
        }
        logger.info("Low-attendance alerts done", { due: due.length, sent, recovered: recovered.length });
        return { due: due.length, sent, recovered: recovered.length };
    });
}

// ---------------------------------------------------------------------------
// Weekly faculty summary
// ---------------------------------------------------------------------------
async function runWeeklySummaries({ force = false } = {}) {
    const t = threshold();
    return withLock(918402, async () => {
        const weekStart = (
            await pool.query(`SELECT to_char(date_trunc('week', NOW() AT TIME ZONE '${TZ}'), 'YYYY-MM-DD') AS d`)
        ).rows[0].d;

        const faculty = await pool.query(
            `SELECT u.id, u.name, u.email, u.email_prefs
         FROM users u
        WHERE u.role = 'faculty' AND u.is_active AND u.approval_status = 'approved'
          AND EXISTS (SELECT 1 FROM courses c WHERE c.faculty_id = u.id AND c.is_active)
          AND ($2::boolean OR NOT EXISTS (SELECT 1 FROM weekly_summaries w WHERE w.faculty_id = u.id AND w.week_start = $1::date))`,
            [weekStart, force],
        );

        let sent = 0;
        for (const f of faculty.rows.filter((x) => x.email_prefs?.weekly_summary !== false).slice(0, maxPerRun())) {
            const courses = await pool.query(
                `SELECT c.id, c.code, c.title,
                (SELECT COUNT(*) FROM sessions s WHERE s.course_id = c.id AND s.is_active = FALSE
                   AND s.started_at > NOW() - INTERVAL '7 days')::int AS week_classes,
                (SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE a.status IN ('present','late','excused')) / NULLIF(COUNT(*), 0))
                   FROM attendance a JOIN sessions s ON s.id = a.session_id
                  WHERE s.course_id = c.id AND s.is_active = FALSE AND s.started_at > NOW() - INTERVAL '7 days')::int AS week_pct,
                (SELECT COUNT(*) FROM (
                   SELECT a.student_id,
                          COUNT(*) FILTER (WHERE a.status IN ('present','late','excused'))::float / COUNT(*) AS p
                     FROM attendance a JOIN sessions s ON s.id = a.session_id
                     JOIN registrations r ON r.course_id = c.id AND r.student_id = a.student_id AND r.status = 'approved'
                    WHERE s.course_id = c.id AND s.is_active = FALSE
                    GROUP BY a.student_id) x WHERE x.p * 100 < $2)::int AS low_students,
                (SELECT COUNT(*) FROM registrations r WHERE r.course_id = c.id AND r.status = 'pending')::int AS joins,
                (SELECT COUNT(*) FROM expired_code_reports e JOIN sessions s ON s.id = e.session_id
                  WHERE s.course_id = c.id AND e.status = 'pending')::int AS requests
           FROM courses c WHERE c.faculty_id = $1 AND c.is_active ORDER BY c.code`,
                [f.id, t],
            );
            const list = courses.rows;
            const totalClasses = list.reduce((n, c) => n + c.week_classes, 0);
            const waiting = list.reduce((n, c) => n + c.joins + c.requests, 0);
            if (totalClasses === 0 && waiting === 0 && !force) {
                await pool.query("INSERT INTO weekly_summaries (faculty_id, week_start) VALUES ($1, $2) ON CONFLICT DO NOTHING", [f.id, weekStart]);
                continue; // quiet week: no email
            }

            const result = await sendNotice({
                to: f.email,
                subject: `Your week on InClass: ${totalClasses} class${totalClasses === 1 ? "" : "es"}${waiting ? `, ${waiting} waiting` : ""}`,
                heading: "Your week on InClass",
                logLabel: "Weekly summary",
                paragraphs: [
                    `Hello ${f.name},`,
                    `Last 7 days: ${totalClasses} class${totalClasses === 1 ? "" : "es"} across ${list.length} course${list.length === 1 ? "" : "s"}.`,
                    waiting ? `${waiting} request${waiting === 1 ? " is" : "s are"} waiting for you (students joining, or saying they were in class).` : "",
                ].filter(Boolean),
                table: {
                    head: ["Course", "Classes", "Attendance", `Below ${t}%`],
                    rows: list.map((c) => [
                        `${c.code} ${c.title}`,
                        String(c.week_classes),
                        c.week_pct === null ? "–" : { text: `${c.week_pct}%`, tone: c.week_pct < t ? "bad" : "good" },
                        c.low_students ? { text: String(c.low_students), tone: "bad" } : "0",
                    ]),
                },
                button: waiting
                    ? { label: "Open requests", url: `${site()}/faculty/requests` }
                    : { label: "Open InClass", url: `${site()}/faculty/dashboard` },
                footer: { note: "Sent every Monday.", label: "Stop weekly summaries", url: stopLink(f.id, "weekly_summary") },
            });
            if (result.success) {
                sent += 1;
                await pool.query("INSERT INTO weekly_summaries (faculty_id, week_start) VALUES ($1, $2) ON CONFLICT DO NOTHING", [f.id, weekStart]);
            }
        }
        logger.info("Weekly summaries done", { faculty: faculty.rowCount, sent });
        return { faculty: faculty.rowCount, sent };
    });
}

function startNotificationJobs() {
    if (String(process.env.NOTIFICATIONS || "on").toLowerCase() === "off") {
        logger.info("Scheduled emails are off (NOTIFICATIONS=off)");
        return;
    }
    if (!emailConfigured()) {
        logger.warn("Scheduled emails skipped: email is not configured");
        return;
    }
    const safe = (name, fn) => () =>
        fn().catch((err) => logger.error(`${name} failed: ${err.message}`));
    cron.schedule("30 18 * * *", safe("Low-attendance alerts", runLowAttendanceAlerts), { timezone: TZ });
    cron.schedule("10 8 * * 1", safe("Weekly summaries", runWeeklySummaries), { timezone: TZ });
    logger.info("Scheduled emails on", { lowAttendance: "daily 18:30 IST", weeklySummary: "Mon 08:10 IST" });
}

module.exports = { startNotificationJobs, runLowAttendanceAlerts, runWeeklySummaries };