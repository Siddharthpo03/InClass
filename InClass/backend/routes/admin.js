// inclass-backend/routes/admin.js
// Admin routes - secret URL access only

const express = require("express");
const router = express.Router();
const pool = require("../db");
const auth = require("../middleware/auth");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const logger = require("../utils/logger");
const { signMediaUrl } = require("../utils/mediaUrl");
const {
  asyncHandler,
  ValidationError,
  AuthenticationError,
} = require("../utils/errorHandler");

// Pre-gate passphrase (optional UX layer - not security)
// In production, this should be in .env
const ADMIN_GATE_PASSPHRASE = process.env.ADMIN_GATE_PASSPHRASE || null;

// Utility to generate JWT
// admins sign in again every day; tv lets "sign out everywhere" cancel it
const { issueLoginToken } = require("../utils/sessionGuard");
const generateToken = (user) => issueLoginToken(user, "12h");

// @route   GET /inclass/admin/login
// @desc    Secret admin login page (no backend rewrite, just route)
// @access  Public (but secret URL)
router.get("/login", async (req, res) => {
  try {
    // Check if any admin accounts exist (for debugging)
    const adminCount = await pool.query(
      "SELECT COUNT(*) as count FROM users WHERE role = 'admin'",
    );

    res.json({
      success: true,
      message: "Admin login endpoint accessible",
      requiresPassphrase: !!ADMIN_GATE_PASSPHRASE,
      adminAccountsExist: parseInt(adminCount.rows[0].count) > 0,
      adminCount: parseInt(adminCount.rows[0].count),
    });
  } catch (error) {
    res.json({
      success: true,
      message: "Admin login endpoint accessible",
      requiresPassphrase: !!ADMIN_GATE_PASSPHRASE,
      error: "Could not check admin accounts",
    });
  }
});

// @route   POST /inclass/admin/login/verify-gate
// @desc    Verify pre-gate passphrase (optional UX layer)
// @access  Public
router.post(
  "/login/verify-gate",
  asyncHandler(async (req, res) => {
    if (!ADMIN_GATE_PASSPHRASE) {
      // No passphrase configured - allow access
      return res.json({
        success: true,
        message: "Gate passphrase not configured. Access granted.",
      });
    }

    const { passphrase } = req.body;

    if (!passphrase) {
      throw new ValidationError("Passphrase is required.");
    }

    if (passphrase !== ADMIN_GATE_PASSPHRASE) {
      throw new AuthenticationError("Invalid passphrase.");
    }

    res.json({
      success: true,
      message: "Gate passphrase verified.",
    });
  }),
);

// @route   POST /inclass/admin/login
// @desc    Admin login (after gate verification if configured)
// @access  Public
router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
      throw new ValidationError("Email and password are required.");
    }

    // Find admin user - check both email and role
    logger.debug("Admin login attempt for email: " + email);

    // SECURE: Parameterized query prevents SQL injection (admin login)
    const emailCheck = await pool.query(
      "SELECT id, email, role FROM users WHERE LOWER(email) = LOWER($1)",
      [email],
    );

    logger.debug(
      "Admin login email check: " +
      emailCheck.rowCount +
      " user(s) found with this email",
    );

    if (emailCheck.rowCount === 0) {
      throw new AuthenticationError(
        "No account found with this email. Admin accounts can only be created by InClass.",
      );
    }

    const emailUser = emailCheck.rows[0];
    logger.debug("Admin account exists. Role: " + emailUser.role);

    // Check if it's an admin
    if (emailUser.role !== "admin") {
      throw new AuthenticationError(
        `This email is registered as ${emailUser.role}, not admin. Admin accounts can only be created by InClass.`,
      );
    }

    // Now get full user data for password verification
    const result = await pool.query(
      "SELECT * FROM users WHERE id = $1 AND role = 'admin'",
      [emailUser.id],
    );

    logger.debug("Admin query result: " + result.rowCount + " admin(s) found");

    if (result.rowCount === 0) {
      throw new AuthenticationError(
        "Admin account verification failed. Please contact InClass support.",
      );
    }

    const user = result.rows[0];

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      throw new AuthenticationError(
        "Invalid password. Please check your credentials.",
      );
    }

    // Generate token
    const token = generateToken(user);

    res.json({
      success: true,
      message: "Admin login successful.",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  }),
);

// @route   GET /inclass/admin/dashboard
// @desc    Get admin dashboard stats
// @access  Private (Admin only)
const adminOnly = auth(["admin"]);

router.get(
  "/dashboard",
  adminOnly,
  asyncHandler(async (req, res) => {
    // Get admin dashboard data
    const stats = await pool.query(`
    SELECT 
      (SELECT COUNT(*) FROM users WHERE role = 'student' AND registration_completed_at IS NOT NULL) as total_students,
      (SELECT COUNT(*) FROM users WHERE role = 'faculty' AND registration_completed_at IS NOT NULL) as total_faculty,
      (SELECT COUNT(*) FROM users WHERE role = 'admin') as total_admins,
      (SELECT COUNT(*) FROM courses) as total_classes,
      (SELECT COUNT(*) FROM sessions
        WHERE is_active = TRUE AND (code_expires_at IS NULL OR code_expires_at > NOW())) as active_sessions,
      (SELECT COUNT(*) FROM users WHERE role = 'faculty' AND approval_status = 'pending' AND registration_completed_at IS NOT NULL) as pending_faculty
  `);

    res.json({
      success: true,
      stats: stats.rows[0],
    });
  }),
);

// @route   GET /inclass/admin/approvals?status=pending|approved|rejected
// @desc    Faculty accounts by approval status, plus counts for each status
// @access  Private (Admin only)
router.get(
  "/approvals",
  adminOnly,
  asyncHandler(async (req, res) => {
    const status = ["pending", "approved", "rejected"].includes(req.query.status)
      ? req.query.status
      : "pending";

    const [list, counts] = await Promise.all([
      pool.query(
        `SELECT u.id, u.name, u.email, u.mobile_number, u.country_code,
                u.college, u.department, u.employee_id, u.designation,
                u.passport_photo_url, u.approval_status, u.face_enrolled,
                u.rejection_reason, u.approved_at, u.created_at,
                a.name AS approved_by_name
           FROM users u
           LEFT JOIN users a ON a.id = u.approved_by
          WHERE u.role = 'faculty' AND u.approval_status = $1
            AND u.registration_completed_at IS NOT NULL
          ORDER BY u.created_at DESC
          LIMIT 500`,
        [status],
      ),
      pool.query(
        `SELECT approval_status, COUNT(*)::int AS n
           FROM users WHERE role = 'faculty' AND registration_completed_at IS NOT NULL GROUP BY approval_status`,
      ),
    ]);

    const byStatus = { pending: 0, approved: 0, rejected: 0 };
    counts.rows.forEach((r) => {
      byStatus[r.approval_status] = r.n;
    });

    const users = list.rows.map((u) => ({
      ...u,
      passport_photo_url: signMediaUrl(u.passport_photo_url),
    }));

    res.json({ success: true, status, users, count: list.rowCount, counts: byStatus });
  }),
);

// @route   PATCH /inclass/admin/users/:id/approval
// @desc    Approve or reject a faculty account. body: { status, reason? }
// @access  Private (Admin only)
router.patch(
  "/users/:id/approval",
  adminOnly,
  asyncHandler(async (req, res) => {
    const { status } = req.body;
    const reason = req.body.reason ? String(req.body.reason).trim().slice(0, 300) : null;

    if (!["approved", "rejected"].includes(status)) {
      throw new ValidationError("Status must be 'approved' or 'rejected'.");
    }

    const result = await pool.query(
      `UPDATE users
          SET approval_status = $1::varchar,
              approved_by      = CASE WHEN $1::varchar = 'approved' THEN $3::int ELSE NULL END,
              approved_at      = CASE WHEN $1::varchar = 'approved' THEN CURRENT_TIMESTAMP ELSE NULL END,
              rejection_reason = CASE WHEN $1::varchar = 'rejected' THEN $4::text ELSE NULL END,
              updated_at       = CURRENT_TIMESTAMP
        WHERE id = $2 AND role = 'faculty' AND registration_completed_at IS NOT NULL
        RETURNING id, name, email, approval_status, approved_at, rejection_reason`,
      [status, req.params.id, req.user.id, reason],
    );

    if (result.rowCount === 0) {
      throw new ValidationError("Faculty account not found.");
    }

    await pool
      .query(
        `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata, ip_address)
         VALUES ($1, $2, 'user', $3, $4, $5)`,
        [
          req.user.id,
          status === "approved" ? "faculty.approve" : "faculty.reject",
          Number(req.params.id),
          JSON.stringify({ email: result.rows[0].email, reason }),
          req.ip,
        ],
      )
      .catch((e) => logger.warn("audit log failed: " + e.message));

    logger.info(`Admin ${req.user.id} set faculty ${req.params.id} to ${status}`);

    res.json({ success: true, user: result.rows[0] });
  }),
);

module.exports = router;