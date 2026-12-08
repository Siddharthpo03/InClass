// inclass-backend/routes/auth.js

const express = require("express");
const router = express.Router();
const pool = require("../db");
const auth = require("../middleware/auth");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const {
  asyncHandler,
  ValidationError,
  AuthenticationError,
  NotFoundError,
  ConflictError,
  validateRequired,
  validateEmail,
  validateRole,
} = require("../utils/errorHandler");
const {
  authLimiter,
  loginLimiter,
  otpSendLimiter,
  otpVerifyLimiter,
} = require("../middleware/rateLimiter");
const { sendOtpEmail } = require("../utils/email");
const {
  verifyFace: verifyFaceWithAi,
  verifyLiveness: verifyLivenessWithAi,
} = require("../services/aiFaceClient");
const { issueChallenge, readChallenge, livenessMode } = require("../utils/livenessChallenge");
const logger = require("../utils/logger");
const upload = require("../middleware/upload");
const { issueOnboardingToken, isValidOnboardingToken } = require("../utils/onboardingToken");
const { issueLoginToken, revokeAllSessions } = require("../utils/sessionGuard");
const { signMediaUrl } = require("../utils/mediaUrl");

// Login token (24 h). Carries the user's token_version so a password change
// or "sign out of all devices" cancels it everywhere.
const generateToken = (user) => issueLoginToken(user, "24h");
const { finishSignIn, verifyDeviceCode, recordSignIn, issueDeviceToken } = require("../utils/signInGuard");

// New passwords: 8+ characters with at least one letter and one number.
function validateNewPassword(password, email) {
  const value = String(password || "");
  if (value.length < 8) {
    throw new ValidationError("Use at least 8 characters for your password.");
  }
  if (value.length > 128) {
    throw new ValidationError("That password is too long (128 characters max).");
  }
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    throw new ValidationError("Use at least one letter and one number in your password.");
  }
  if (email && value.toLowerCase() === String(email).toLowerCase()) {
    throw new ValidationError("Your password can't be your email address.");
  }
}

const MAX_OTP_ATTEMPTS = 5;

const allowedEmailDomains = (process.env.ALLOWED_EMAIL_DOMAINS || "")
  .split(",")
  .map((entry) => entry.trim().toLowerCase())
  .filter(Boolean)
  .map((entry) => entry.replace(/^@/, ""));

function getEmailDomain(email) {
  if (!email || typeof email !== "string") {
    return "";
  }

  const parts = email.trim().toLowerCase().split("@");
  return parts.length === 2 ? parts[1] : "";
}

function isAllowedEmailDomain(email) {
  if (allowedEmailDomains.length === 0) {
    return true;
  }

  const domain = getEmailDomain(email);
  if (!domain) {
    return false;
  }

  return allowedEmailDomains.some(
    (allowedDomain) =>
      domain === allowedDomain || domain.endsWith(`.${allowedDomain}`),
  );
}

const facultyAutoApproveDomains = (process.env.FACULTY_AUTO_APPROVE_DOMAINS || "")
  .split(",")
  .map((entry) => entry.trim().toLowerCase())
  .filter(Boolean)
  .map((entry) => entry.replace(/^@/, ""));

function isAutoApprovedFacultyEmail(email) {
  if (facultyAutoApproveDomains.length === 0) {
    return false;
  }
  const domain = getEmailDomain(email);
  return facultyAutoApproveDomains.some(
    (allowed) => domain === allowed || domain.endsWith(`.${allowed}`),
  );
}

function normalizeOtpPhoneKey(mobileNumber, countryCode) {
  const raw = `${countryCode || ""}${mobileNumber || ""}`
    .replace(/\D/g, "")
    .trim();

  if (!raw) {
    return null;
  }

  return raw.slice(0, 15);
}

function generateOtpCode() {
  return crypto.randomInt(0, 1000000).toString().padStart(6, "0");
}

function hashOtpCode(otp) {
  return crypto.createHash("sha256").update(String(otp)).digest("hex");
}

function timingSafeEquals(a, b) {
  const bufferA = Buffer.from(String(a || ""), "hex");
  const bufferB = Buffer.from(String(b || ""), "hex");

  if (bufferA.length !== bufferB.length || bufferA.length === 0) {
    return false;
  }

  return crypto.timingSafeEqual(bufferA, bufferB);
}

function maskEmail(email) {
  if (!email || typeof email !== "string" || !email.includes("@")) {
    return "your college email";
  }

  const [localPart, domainPart] = email.split("@");
  const maskedLocal =
    localPart.length <= 2
      ? `${localPart[0] || "*"}*`
      : `${localPart.slice(0, 2)}***`;
  const domainPieces = domainPart.split(".");
  const maskedDomain = domainPieces
    .map((piece, index) => {
      if (index === domainPieces.length - 1) {
        return piece;
      }
      return piece.length <= 2
        ? `${piece[0] || "*"}*`
        : `${piece.slice(0, 2)}***`;
    })
    .join(".");

  return `${maskedLocal}@${maskedDomain}`;
}

async function loadOtpRecipientByUserId(userId) {
  const userResult = await pool.query(
    "SELECT id, name, email, mobile_number, country_code FROM users WHERE id = $1",
    [userId],
  );

  if (userResult.rowCount === 0) {
    throw new NotFoundError("User not found.");
  }

  const user = userResult.rows[0];

  if (!user.email) {
    throw new ValidationError(
      "Email is required. Please update your profile with a valid college email.",
    );
  }

  if (!isAllowedEmailDomain(user.email)) {
    throw new ValidationError(
      "Email domain is not allowed. Please use your approved college email address.",
    );
  }

  const phoneKey = normalizeOtpPhoneKey(user.mobile_number, user.country_code);
  if (!phoneKey) {
    throw new ValidationError(
      "Mobile number is required for OTP compatibility. Please update your profile.",
    );
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phoneKey,
  };
}

async function resolveOtpRecipient(req, res, next) {
  try {
    const authUser = req.user;
    const targetUserId = req.body.userId || (authUser ? authUser.id : null);

    // Only the browser that created this signup may ask for its code
    if (!authUser && !isValidOnboardingToken(req.body.onboardingToken, targetUserId)) {
      throw new AuthenticationError("Your signup session expired. Sign in to continue.");
    }

    if (!targetUserId) {
      throw new ValidationError(
        "User ID is required. Please provide userId in request body or authenticate with a valid token.",
      );
    }

    const recipient = await loadOtpRecipientByUserId(targetUserId);
    req.otpRecipient = recipient;
    req.otpRecipientEmail = recipient.email;
    return next();
  } catch (error) {
    return next(error);
  }
}

// @route   GET /api/auth/check-email
// @desc    Check if email exists and return role (for admin auto-detection)
// @access  Public
// IMPORTANT: This route must be defined BEFORE other routes to avoid conflicts
router.get(
  "/check-email",
  asyncHandler(async (req, res) => {
    const { email } = req.query;

    if (!email) {
      return res.json({ exists: false, role: null });
    }

    // SECURE: Parameterized query prevents SQL injection
    const result = await pool.query(
      `SELECT role, registration_completed_at FROM users
        WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [String(email).trim()],
    );

    if (result.rowCount === 0) {
      return res.json({ exists: false, role: null });
    }

    res.json({
      exists: true,
      // Signup not finished (email/face not verified): the login page skips
      // the face scan and lets /login send the user back to onboarding.
      setupIncomplete: result.rows[0].registration_completed_at === null,
      role: result.rows[0].role,
    });
  }),
);


// ---------------------------------------------------------------------------
// Profile helpers
// ---------------------------------------------------------------------------
const SECTION_PATTERN = /^[A-Z0-9]{1,3}$/;

/** "Sem 3" | "Semester 3" | 3 -> 3, "2nd Year" -> 3 (first sem of that year). */
function parseSemester(value) {
  if (value === undefined || value === null || value === "") return null;
  const text = String(value).trim().toLowerCase();
  const number = parseInt(text.replace(/[^0-9]/g, ""), 10);
  if (!Number.isInteger(number)) return null;
  const semester = text.includes("year") ? number * 2 - 1 : number;
  return semester >= 1 && semester <= 10 ? semester : null;
}

function cleanText(value, maxLength) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text ? text.slice(0, maxLength) : null;
}

function cleanSection(value) {
  const section = cleanText(value, 10);
  if (!section) return null;
  const upper = section.toUpperCase().replace(/^SECTION\s*/, "");
  if (!SECTION_PATTERN.test(upper)) {
    throw new ValidationError("Section should be a letter or short code, like A or B2.");
  }
  return upper;
}

/** Academic year that is running now, e.g. "2026-27" (starts in July). */
function currentAcademicYear(date = new Date()) {
  const year = date.getFullYear();
  const start = date.getMonth() >= 6 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

const PROFILE_SELECT = `
  SELECT u.id, u.name, u.email, u.role, u.roll_no, u.employee_id, u.designation,
         u.mobile_number, u.country_code, u.passport_photo_url,
         u.section, u.semester, u.college_id_number,
         u.college_id, u.department_id, u.approval_status, u.created_at,
         (u.face_enrolled = TRUE OR u.embedding IS NOT NULL) AS face_enrolled,
         COALESCE(c.name, NULLIF(u.college, '')) AS college_name,
         COALESCE(d.name, NULLIF(u.department, '')) AS department_name,
         d.code AS department_code
    FROM users u
    LEFT JOIN colleges c ON c.id = u.college_id
    LEFT JOIN departments d ON d.id = u.department_id
   WHERE u.id = $1`;

function serialiseProfile(user) {
  const semester = user.semester ? Number(user.semester) : null;
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,

    // NOTE: kept for older pages, `id` is the roll number, not the user id
    id: user.roll_no,
    studentId: user.roll_no,
    roll_no: user.roll_no,
    college_id_number: user.college_id_number,
    employee_id: user.employee_id,
    designation: user.designation,

    phone: user.mobile_number,
    mobile_number: user.mobile_number,
    country_code: user.country_code,

    passportPhotoUrl: signMediaUrl(user.passport_photo_url),
    passport_photo_url: signMediaUrl(user.passport_photo_url),

    college: user.college_name || null,
    department: user.department_name || null,
    department_code: user.department_code || null,
    college_id: user.college_id,
    department_id: user.department_id,

    section: user.section || null,
    semester,
    year: semester ? Math.ceil(semester / 2) : null,
    academic_year: currentAcademicYear(),

    approval_status: user.approval_status,
    member_since: user.created_at,

    biometric_registered: Boolean(user.face_enrolled),
    biometric_enrolled: Boolean(user.face_enrolled),
    face_enrolled: Boolean(user.face_enrolled),
  };
}

async function loadProfile(userId) {
  const result = await pool.query(PROFILE_SELECT, [userId]);
  if (result.rowCount === 0) throw new NotFoundError("User profile");
  return serialiseProfile(result.rows[0]);
}

// @route   GET /api/auth/profile
// @desc    Signed-in user's profile (real college/department names, section,
//          semester ... everything entered at sign-up)
// @access  Private
router.get(
  "/profile",
  auth(),
  asyncHandler(async (req, res) => {
    res.json(await loadProfile(req.user.id));
  }),
);

// @route   PUT /api/auth/profile
// @desc    Update the editable parts of the profile.
//          Everyone: name, phone. Students: section, semester, department.
//          Faculty: designation, department.
//          Email, roll number and college are fixed (identity).
// @access  Private
router.put(
  "/profile",
  auth(),
  asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const role = req.user.role;
    const body = req.body || {};

    const name = cleanText(body.name, 255);
    if (!name) throw new ValidationError("Name is required.");

    let phone = null;
    if (body.phone !== undefined && body.phone !== null && String(body.phone).trim() !== "") {
      phone = String(body.phone).replace(/[\s-]/g, "");
      if (!/^\d{10,15}$/.test(phone)) {
        throw new ValidationError("Enter a valid mobile number (10 to 15 digits).");
      }
    }

    const sets = ["name = $1", "mobile_number = $2"];
    const params = [name, phone];
    const add = (column, value) => {
      params.push(value);
      sets.push(`${column} = $${params.length}`);
    };

    if (role === "student") {
      if (body.section !== undefined) add("section", cleanSection(body.section));
      if (body.semester !== undefined) {
        const semester = parseSemester(body.semester);
        if (body.semester !== null && body.semester !== "" && semester === null) {
          throw new ValidationError("Semester must be between 1 and 10.");
        }
        add("semester", semester);
      }
    }

    if (role === "faculty" && body.designation !== undefined) {
      add("designation", cleanText(body.designation, 100));
    }

    if ((role === "student" || role === "faculty") && body.department_id !== undefined) {
      const departmentId = Number(body.department_id);
      const dept = await pool.query(
        "SELECT id, name FROM departments WHERE id = $1 AND is_active = TRUE",
        [departmentId],
      );
      if (dept.rowCount === 0) throw new ValidationError("Choose a department from the list.");
      add("department_id", dept.rows[0].id);
      add("department", dept.rows[0].name);
    }

    params.push(userId);
    await pool.query(
      `UPDATE users SET ${sets.join(", ")} WHERE id = $${params.length}`,
      params,
    );

    const profile = await loadProfile(userId);
    res.json({ success: true, message: "Profile updated.", profile });
  }),
);

// @route   PUT /api/auth/profile/photo
// @desc    Update authenticated user's profile photo
// @access  Private
router.put(
  "/profile/photo",
  auth(),
  upload.single("profilePhoto"),
  asyncHandler(async (req, res) => {
    const userId = req.user.id;

    if (!req.file) {
      throw new ValidationError("Profile photo is required.");
    }

    const profilePhotoUrl = `/uploads/${req.file.filename}`;

    // Remove the previous photo file so uploads don't pile up
    const previous = await pool.query(
      "SELECT passport_photo_url FROM users WHERE id = $1",
      [userId],
    );
    const oldUrl = previous.rows[0]?.passport_photo_url;
    if (oldUrl && oldUrl.startsWith("/uploads/photo-")) {
      const oldFile = require("path").join(__dirname, "..", oldUrl);
      require("fs").promises.unlink(oldFile).catch(() => { });
    }

    const result = await pool.query(
      `UPDATE users
       SET passport_photo_url = $1
       WHERE id = $2
       RETURNING
         id,
         name,
         passport_photo_url`,
      [profilePhotoUrl, userId],
    );

    if (result.rowCount === 0) {
      throw new NotFoundError("User profile");
    }

    res.json({
      success: true,
      message: "Profile photo updated.",
      profile: await loadProfile(userId),
    });
  }),
);

// @route   POST /api/auth/register
// @desc    Register User (with file upload support)

// Make multer optional: only run it when Content-Type is multipart/form-data
function optionalMultipartFields(fields) {
  return (req, res, next) => {
    const contentType = (req.headers["content-type"] || "").toLowerCase();
    if (contentType.startsWith("multipart/form-data")) {
      return upload.fields(fields)(req, res, next);
    }
    // Ensure req.body is at least an empty object for downstream code
    if (!req.body) req.body = {};
    return next();
  };
}

router.post(
  "/register",
  authLimiter,
  optionalMultipartFields([
    { name: "passportPhoto", maxCount: 1 },
    { name: "faceImage", maxCount: 1 },
  ]), // Handle multiple file uploads when present
  asyncHandler(async (req, res) => {
    if (!req.body || typeof req.body !== "object") {
      throw new ValidationError(
        "Request body is missing. Please ensure the form is submitted correctly.",
      );
    }

    // Frontend sends name, email, password, role, roll_no, mobile_number,
    // country_code, college(_id), department(_id) and optional passportPhoto.
    // (Never log req.body: it contains the password.)
    const name = typeof req.body.name === "string" ? req.body.name.trim() : req.body.name;
    const email =
      typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : req.body.email;
    const password = req.body.password;
    const role =
      typeof req.body.role === "string"
        ? req.body.role.trim().toLowerCase()
        : req.body.role;
    const roll_no =
      typeof req.body.roll_no === "string" ? req.body.roll_no.trim() : req.body.roll_no;
    const mobile_number = req.body.mobile_number;
    const country_code = req.body.country_code;
    const college = req.body.college;
    const department = req.body.department;
    const college_id = req.body.college_id;
    const department_id = req.body.department_id;

    if (!name || !email || !password || !role) {
      throw new ValidationError(
        "Missing required fields: name, email, password, and role are required.",
      );
    }

    validateEmail(email);
    validateRole(role);

    // Only students and faculty can self-register. Admin accounts are created
    // by InClass directly in the database, never through this public route.
    if (role !== "student" && role !== "faculty") {
      throw new ValidationError("Only student and faculty accounts can be registered.");
    }

    validateNewPassword(password, email);

    // Students are active once onboarding is done. Faculty must also be
    // approved by an admin (unless their domain is auto-approved).
    const approvalStatus =
      role === "faculty" && !isAutoApprovedFacultyEmail(email)
        ? "pending"
        : "approved";

    if (
      mobile_number &&
      !/^\d{10,15}$/.test(String(mobile_number).replace(/\s/g, ""))
    ) {
      throw new ValidationError("Invalid mobile number format");
    }

    // ---- College & department must be real rows (names come from them) ----
    const collegeRow = college_id
      ? (await pool.query("SELECT id, name FROM colleges WHERE id = $1", [Number(college_id)])).rows[0]
      : null;
    const departmentRow = department_id
      ? (await pool.query("SELECT id, name FROM departments WHERE id = $1", [Number(department_id)])).rows[0]
      : null;
    if (college_id && !collegeRow) {
      throw new ValidationError("Choose your college from the list.");
    }
    if (department_id && !departmentRow) {
      throw new ValidationError("Choose your department from the list.");
    }

    // Everything else from the sign-up form
    const section = role === "student" ? cleanSection(req.body.section) : null;
    const semester =
      role === "student" ? parseSemester(req.body.semester ?? req.body.year_semester) : null;
    const collegeIdNumber =
      role === "student" ? cleanText(req.body.college_id_number, 50) : null;
    const employeeId = role === "faculty" ? cleanText(req.body.employee_id, 50) : null;
    const designation = role === "faculty" ? cleanText(req.body.designation, 100) : null;

    // ---- Is this email / roll number already taken? ----
    // A COMPLETED account blocks the signup. An UNFINISHED signup (user closed
    // the tab before verifying their face) is simply replaced, the same way
    // Instagram & co. let you start over.
    const existing = await pool.query(
      `SELECT id, registration_completed_at,
              (LOWER(email) = $1) AS email_match
         FROM users
        WHERE LOWER(email) = $1
           OR ($2::varchar IS NOT NULL AND $3::int IS NOT NULL
               AND roll_no = $2::varchar AND college_id = $3::int)`,
      [email, roll_no || null, college_id ? Number(college_id) : null],
    );

    const completed = existing.rows.filter((r) => r.registration_completed_at !== null);
    if (completed.length > 0) {
      if (completed.some((r) => r.email_match)) {
        throw new ConflictError(
          "An account with this email already exists. Please sign in instead.",
        );
      }
      throw new ConflictError(
        `Roll number ${roll_no} already exists in this college. Please check it or contact your institute.`,
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const passportPhotoUrl = req.files?.passportPhoto?.[0]
      ? `/uploads/${req.files.passportPhoto[0].filename}`
      : null;

    const client = await pool.connect();
    let user;
    try {
      await client.query("BEGIN");

      // Remove unfinished signups that clash with this one
      const staleIds = existing.rows.map((r) => r.id);
      if (staleIds.length > 0) {
        await client.query(
          "DELETE FROM users WHERE id = ANY($1::int[]) AND registration_completed_at IS NULL",
          [staleIds],
        );
      }

      const result = await client.query(
        `INSERT INTO users (name, email, password, role, roll_no, mobile_number, country_code,
                            passport_photo_url, college, department, college_id, department_id,
                            approval_status, section, semester, college_id_number,
                            employee_id, designation, registration_completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
                 $14, $15, $16, $17, $18, NULL)
         RETURNING id, name, role, mobile_number, country_code, passport_photo_url,
                   college, department, college_id, department_id, approval_status`,
        [
          name,
          email,
          hashedPassword,
          role,
          roll_no || null,
          mobile_number ? String(mobile_number).replace(/\s/g, "") : null,
          country_code || "+91",
          passportPhotoUrl,
          collegeRow?.name || cleanText(college, 255),
          departmentRow?.name || cleanText(department, 255),
          collegeRow?.id || null,
          departmentRow?.id || null,
          approvalStatus,
          section,
          semester,
          collegeIdNumber,
          employeeId,
          designation,
        ],
      );
      await client.query("COMMIT");
      user = result.rows[0];
    } catch (dbError) {
      await client.query("ROLLBACK").catch(() => { });
      if (dbError.code === "23505") {
        // unique violation (two signups racing, or legacy duplicate)
        throw new ConflictError(
          "An account with these details already exists. Please sign in instead.",
        );
      }
      console.error("[Register] database error:", dbError.code, dbError.message);
      throw dbError;
    } finally {
      client.release();
    }

    console.log(`[Register] signup started for user ${user.id} (${user.role})`);

    res.status(201).json({
      success: true,
      message: "Account created. Verify your email and face to finish signing up.",
      user,
      // Not a login token. The account can't sign in until onboarding
      // (email OTP + face) is finished; this token only unlocks onboarding.
      userId: user.id,
      role: user.role,
      approvalStatus: user.approval_status,
      onboardingToken: issueOnboardingToken(user.id),
      nextStep: "onboarding",
    });
  }),
);

// @route   POST /api/auth/login
// @desc    Authenticate User
router.post(
  "/login",
  loginLimiter,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body; // Frontend sends email as 'username'

    // Validate required fields (role is optional; infer from DB if omitted)
    validateRequired(["email", "password"], req.body);
    validateEmail(email);

    // SECURE: Parameterized query prevents SQL injection (login)
    const result = await pool.query(
      "SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1",
      [String(email).trim()],
    );

    if (result.rowCount === 0) {
      throw new AuthenticationError("Invalid email or password.");
    }

    const user = result.rows[0];

    // Also block if user is admin (even if they didn't select admin role)
    if (user.role === "admin") {
      throw new AuthenticationError(
        "Admin accounts must use the admin login page at /inclass/admin/login",
      );
    }

    // If role was provided by the client, validate it; otherwise infer from DB
    let role =
      typeof req.body.role === "string"
        ? req.body.role.trim().toLowerCase()
        : req.body.role;
    if (role) validateRole(role);

    // If client didn't provide a role, use the stored user role
    role = role || user.role;

    // Ensure client-provided role (if any) matches stored role
    if (role && user.role !== role) {
      throw new AuthenticationError(
        "Role mismatch. Please select the correct role.",
        { expected: role, actual: user.role },
      );
    }

    // BLOCK ADMIN LOGIN FROM REGULAR ENDPOINT
    // Admins must use the separate /inclass/admin/login endpoint
    if (role === "admin") {
      throw new AuthenticationError(
        "Admin accounts must use the admin login page at /inclass/admin/login",
      );
    }

    // Verify password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      throw new AuthenticationError("Invalid email or password.");
    }

    if (user.is_active === false) {
      const message = "This account has been disabled. Contact your institute.";
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_DISABLED",
        message,
        error: { message, code: "ACCOUNT_DISABLED" },
      });
    }

    // ============================================
    // UNFINISHED SIGNUP: the account isn't active until email + face are
    // verified. Send the user back to onboarding (with a fresh signup token).
    // Strict null check: before migration 003 the column is undefined, and
    // existing accounts must keep working.
    // ============================================
    if (user.registration_completed_at === null) {
      // Restart the 24 h clean-up clock: they're actively finishing it.
      await pool.query("UPDATE users SET updated_at = NOW() WHERE id = $1", [user.id]);
      const message = "Finish setting up your account: verify your email and face.";
      return res.status(403).json({
        success: false,
        code: "REGISTRATION_INCOMPLETE",
        message,
        error: { message, code: "REGISTRATION_INCOMPLETE" },
        requiresFaceEnrollment: true,
        userId: user.id,
        role: user.role,
        approvalStatus: user.approval_status,
        emailVerified: Boolean(user.email_verified_at),
        onboardingToken: issueOnboardingToken(user.id),
      });
    }

    // ============================================
    // FIRST-LOGIN FACE ENROLLMENT CHECK (students AND faculty)
    // ============================================
    // If face is not enrolled, block JWT issuance
    if (user.role === "student" || user.role === "faculty") {
      const faceCheck = await pool.query(
        `SELECT
           bf.id AS biometric_face_id,
           bf.encrypted_embedding,
           u.embedding AS legacy_embedding,
           u.face_enrolled
         FROM users u
         LEFT JOIN biometric_face bf
           ON bf.user_id = u.id AND bf.is_active = TRUE
         WHERE u.id = $1
         LIMIT 1`,
        [user.id],
      );

      const faceRecord = faceCheck.rows[0] || null;
      const hasFace = Boolean(
        faceRecord?.biometric_face_id ||
        faceRecord?.encrypted_embedding ||
        faceRecord?.legacy_embedding ||
        faceRecord?.face_enrolled,
      );

      // If no face enrollment, block login
      if (!hasFace) {
        return res.status(403).json({
          success: false,
          code: "BIOMETRICS_NOT_ENROLLED",
          biometricsRequired: true,
          message:
            "Face enrollment required. Please enroll your face to continue.",
          error: {
            message:
              "Face enrollment required. Please enroll your face to continue.",
            code: "FACE_ENROLLMENT_REQUIRED",
          },
          requiresFaceEnrollment: true,
          userId: user.id,
          // password is proven: let the onboarding page enroll the face again
          // (e.g. after an admin reset it)
          onboardingToken: issueOnboardingToken(user.id),
          role: user.role,
          approvalStatus: user.approval_status,
          emailVerified: true,
        });
      }

    }

    // Face verification for students and faculty (only if face is enrolled).
    //   New app: 1st call (password only) -> 400 with a head-turn challenge,
    //            2nd call with livenessFrames + challengeToken -> /verify-liveness
    //   Old app: one photo (faceImage) -> /verify-face
    if (user.role === "student" || user.role === "faculty") {
      const faceCheck = await pool.query(
        `SELECT id, embedding, face_enrolled
         FROM users
         WHERE id = $1
         LIMIT 1`,
        [user.id],
      );

      const faceRecord = faceCheck.rows[0] || null;
      const hasFace = Boolean(
        faceRecord?.face_enrolled || faceRecord?.embedding,
      );

      if (hasFace) {
        const mode = livenessMode("login");
        const { faceImage, livenessFrames, challengeToken } = req.body;
        const frames = Array.isArray(livenessFrames) ? livenessFrames.slice(0, 12) : [];

        const faceRequired = (code, message, extra = {}, status = 400) => {
          const body = {
            success: false,
            code,
            message,
            error: { message, code },
            requiresFaceVerification: true,
            ...extra,
          };
          if (mode !== "off") {
            const challenge = issueChallenge(user.id, "login");
            body.liveness = {
              steps: challenge.steps,
              challengeToken: challenge.token,
              expiresIn: challenge.expiresIn,
              mode,
            };
          }
          return res.status(status).json(body);
        };

        // Password is right, no face yet: ask for the face (with a challenge).
        if (!frames.length && !faceImage) {
          return faceRequired(
            "FACE_VERIFICATION_REQUIRED",
            "Face verification required. Please capture your face.",
          );
        }

        const steps = frames.length ? readChallenge(challengeToken, user.id, "login") : null;
        if (frames.length && !steps) {
          return faceRequired(
            "CHALLENGE_EXPIRED",
            "This check took too long. Start the face check again.",
            { retry: true },
          );
        }
        if (!frames.length && mode === "block") {
          return faceRequired(
            "LIVENESS_REQUIRED",
            "Please refresh the page to get the latest version of InClass, then try again.",
          );
        }

        let liveness = null;
        try {
          if (frames.length) {
            liveness = await verifyLivenessWithAi({ userId: user.id, frames, challenge: steps });
          }
        } catch (faceError) {
          logger.error("Login liveness error", { userId: user.id, error: faceError.message });
          const detail = faceError.response?.data?.detail;
          if (faceError.response?.status === 400 && detail) {
            return faceRequired("FACE_CHECK_FAILED", String(detail), { retry: true });
          }
          const message = "Face check is unavailable. Try again in a moment.";
          return res.status(503).json({ success: false, message, error: { message } });
        }

        if (liveness) {
          if (!liveness.verified) {
            return faceRequired(
              "FACE_MISMATCH",
              liveness.instruction || "Face did not match your account. Face the camera in good light and try again.",
              { retry: true },
            );
          }
          if (!liveness.live && mode !== "off") {
            logger.warn("Login liveness check failed", {
              userId: user.id,
              role: user.role,
              mode,
              reasons: liveness.reasons,
              realScore: liveness.real_score,
              yaw: liveness.yaw,
            });
            if (mode === "block") {
              return faceRequired(
                "LIVENESS_FAILED",
                liveness.instruction || "We couldn't confirm a live face. Try again.",
                { reasons: liveness.reasons, retry: true },
                422,
              );
            }
          }
        } else {
          const verification = await verifyFaceWithAi({
            userId: user.id,
            image: faceImage,
          });

          if (!verification.verified) {
            throw new AuthenticationError(
              verification.instruction ||
              "Face mismatch – identity could not be verified.",
            );
          }
          if (mode === "flag") {
            logger.warn("Login without live-face check (old app)", { userId: user.id });
          }
        }
      }
    }

    // Faculty accounts must be approved by an admin before they can sign in.
    // (Checked after face verification so identity is proven first.)
    if (user.approval_status === "pending" || user.approval_status === "rejected") {
      const code =
        user.approval_status === "rejected"
          ? "ACCOUNT_REJECTED"
          : "ACCOUNT_PENDING_APPROVAL";
      const message =
        user.approval_status === "rejected"
          ? "Your account was not approved. Contact your department administrator."
          : "Your account is waiting for approval by your institute.";
      return res.status(403).json({
        success: false,
        code,
        message,
        error: { message, code },
      });
    }

    // New device? Faculty get an emailed code; students get an alert email.
    return finishSignIn(req, res, user, {
      issueToken: generateToken,
      body: { user: { id: user.id, name: user.name, role: user.role }, role: user.role },
    });
  }),
);

// @route   POST /api/auth/login/verify-device
// @desc    Finish signing in on a new device with the emailed 6-digit code.
//          body: { challengeToken, code }. Used by faculty and admin sign-in.
// @access  Public (the challenge token proves the password step passed)
router.post(
  "/login/verify-device",
  otpVerifyLimiter,
  asyncHandler(async (req, res) => {
    let user;
    try {
      user = await verifyDeviceCode(req.body?.challengeToken, req.body?.code);
    } catch (err) {
      const message = err.message || "Couldn't check the code.";
      return res.status(err.status || 400).json({ success: false, code: err.code, message, error: { message, code: err.code } });
    }

    await recordSignIn(user, req, { newDevice: true, method: "device_code" });
    const token = user.role === "admin" ? issueLoginToken(user, "12h") : generateToken(user);
    res.json({
      success: true,
      message: "Login successful.",
      token,
      deviceToken: issueDeviceToken(user),
      role: user.role,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  }),
);

// ---------------------------------------------------------------------------
// Email settings
//   low_attendance  student: warning when a subject drops below the minimum
//   weekly_summary  faculty: Monday summary of the last 7 days
// (missing = on). Sign-in and security emails can't be turned off.
// ---------------------------------------------------------------------------
const EMAIL_KINDS = ["low_attendance", "weekly_summary"];
const readPrefs = (prefs) => Object.fromEntries(EMAIL_KINDS.map((k) => [k, prefs?.[k] !== false]));

// @route   GET /api/auth/email-settings
router.get(
  "/email-settings",
  auth(),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query("SELECT email_prefs FROM users WHERE id = $1", [req.user.id]);
    res.json({ success: true, settings: readPrefs(rows[0]?.email_prefs) });
  }),
);

// @route   PUT /api/auth/email-settings   { low_attendance?, weekly_summary? }
router.put(
  "/email-settings",
  auth(),
  asyncHandler(async (req, res) => {
    const changes = {};
    EMAIL_KINDS.forEach((k) => {
      if (typeof req.body?.[k] === "boolean") changes[k] = req.body[k];
    });
    if (!Object.keys(changes).length) throw new ValidationError("Nothing to change.");
    const { rows } = await pool.query(
      "UPDATE users SET email_prefs = COALESCE(email_prefs, '{}'::jsonb) || $2::jsonb WHERE id = $1 RETURNING email_prefs",
      [req.user.id, JSON.stringify(changes)],
    );
    res.json({ success: true, settings: readPrefs(rows[0]?.email_prefs) });
  }),
);

// @route   POST /api/auth/email-settings/unsubscribe   { token }
// @desc    "Stop these emails" link from an email; works without signing in.
router.post(
  "/email-settings/unsubscribe",
  authLimiter,
  asyncHandler(async (req, res) => {
    let payload;
    try {
      payload = jwt.verify(String(req.body?.token || ""), process.env.JWT_SECRET);
    } catch {
      throw new ValidationError("This link isn't valid. Change your email settings from your profile instead.");
    }
    if (payload?.purpose !== "unsubscribe" || !EMAIL_KINDS.includes(payload.kind)) {
      throw new ValidationError("This link isn't valid. Change your email settings from your profile instead.");
    }
    const { rows } = await pool.query(
      `UPDATE users SET email_prefs = COALESCE(email_prefs, '{}'::jsonb) || jsonb_build_object($2::text, false)
        WHERE id = $1 RETURNING name`,
      [Number(payload.sub), payload.kind],
    );
    if (!rows[0]) throw new NotFoundError("Account");
    res.json({ success: true, kind: payload.kind, name: rows[0].name });
  }),
);

// @route   GET /api/auth/sign-ins
// @desc    Your last 10 sign-ins (device, network, when)
// @access  Private
router.get(
  "/sign-ins",
  auth(),
  asyncHandler(async (req, res) => {
    const result = await pool.query(
      `SELECT device, ip_address, new_device, method, created_at
         FROM login_events WHERE user_id = $1
        ORDER BY created_at DESC LIMIT 10`,
      [req.user.id],
    );
    res.json({ success: true, signIns: result.rows });
  }),
);

// @route   GET /api/auth/colleges
// @desc    Get list of all active colleges/universities
// @access  Public
router.get(
  "/colleges",
  asyncHandler(async (req, res) => {
    const { search } = req.query;

    let query =
      "SELECT id, name, country, state, city, type FROM colleges WHERE is_active = true";
    const params = [];

    if (search && search.trim().length > 0) {
      query += " AND name ILIKE $1";
      params.push(`%${search.trim()}%`);
    }

    query += " ORDER BY name ASC";

    // SECURE: Parameterized query (search in params) prevents SQL injection
    const result = await pool.query(query, params);

    res.json({
      colleges: result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        country: row.country,
        state: row.state,
        city: row.city,
        type: row.type,
      })),
    });
  }),
);

// @route   GET /api/auth/departments
// @desc    Get list of all active departments
// @access  Public
router.get(
  "/departments",
  asyncHandler(async (req, res) => {
    const { search } = req.query;

    let query =
      "SELECT id, name, code, description FROM departments WHERE is_active = true";
    const params = [];

    if (search && search.trim().length > 0) {
      query += " AND (name ILIKE $1 OR code ILIKE $1)";
      params.push(`%${search.trim()}%`);
    }

    query += " ORDER BY name ASC";

    // SECURE: Parameterized query (search in params) prevents SQL injection
    const result = await pool.query(query, params);

    res.json({
      departments: result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        code: row.code,
        description: row.description,
      })),
    });
  }),
);

// @route   POST /api/auth/send-otp
// @desc    Send OTP to user's college email
// @access  Public (during onboarding) or Private
router.post(
  "/send-otp",
  resolveOtpRecipient,
  otpSendLimiter,
  asyncHandler(async (req, res) => {
    const { id: targetUserId, name, email, phoneKey } = req.otpRecipient;

    const otp = generateOtpCode();
    const otpHash = hashOtpCode(otp);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await pool.query(
      `INSERT INTO otps (user_id, email, otp_hash, expires_at, purpose, attempts)
 VALUES ($1, $2, $3, $4, 'verify', 0)
 ON CONFLICT (user_id)
 DO UPDATE SET email = EXCLUDED.email,
               otp_hash = EXCLUDED.otp_hash,
               expires_at = EXCLUDED.expires_at,
               purpose = 'verify',
               attempts = 0,
               created_at = CURRENT_TIMESTAMP`,
      [targetUserId, email, otpHash, expiresAt],
    );

    const { success, error, messageId } = await sendOtpEmail({
      to: email,
      name,
      otp,
      expiresInMinutes: 10,
    });

    if (!success) {
      throw new ValidationError(
        error || "Failed to send OTP via email. Please try again.",
      );
    }

    res.json({
      success: true,
      message: "OTP sent successfully to your college email.",
      expiresIn: 600,
      maskedEmail: maskEmail(email),
      deliveryMethod: "email",
      messageId,
      userId: targetUserId,
    });
  }),
);

// @route   POST /api/auth/verify-otp
// @desc    Verify email OTP
// @access  Public (during onboarding) or Private
router.post(
  "/verify-otp",
  otpVerifyLimiter,
  asyncHandler(async (req, res) => {
    const { userId, otp } = req.body;
    const authUser = req.user;

    const targetUserId = userId || (authUser ? authUser.id : null);
    if (!targetUserId) {
      throw new ValidationError("User ID is required.");
    }

    if (!authUser && !isValidOnboardingToken(req.body.onboardingToken, targetUserId)) {
      throw new AuthenticationError("Your signup session expired. Sign in to continue.");
    }

    if (!/^[0-9]{6}$/.test(String(otp || ""))) {
      throw new ValidationError("Valid 6-digit OTP code is required.");
    }

    const recipient = await loadOtpRecipientByUserId(targetUserId);
    const otpResult = await pool.query(
      `SELECT user_id, email, otp_hash, expires_at, attempts FROM otps
        WHERE user_id = $1 AND email = $2 AND purpose = 'verify' LIMIT 1`,
      [targetUserId, recipient.email],
    );

    if (otpResult.rowCount === 0) {
      throw new AuthenticationError(
        "Invalid or expired OTP. Please request a new one.",
      );
    }

    const record = otpResult.rows[0];
    const expiresAt = new Date(record.expires_at);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() < Date.now()) {
      await pool.query("DELETE FROM otps WHERE user_id = $1 AND email = $2", [
        targetUserId,
        recipient.email,
      ]);
      throw new AuthenticationError(
        "Invalid or expired OTP. Please request a new one.",
      );
    }

    const hashedInput = hashOtpCode(otp);
    if (!timingSafeEquals(record.otp_hash, hashedInput)) {
      // 5 wrong guesses destroy the code
      const used = Number(record.attempts || 0) + 1;
      if (used >= MAX_OTP_ATTEMPTS) {
        await pool.query("DELETE FROM otps WHERE user_id = $1", [targetUserId]);
        throw new AuthenticationError("Too many wrong codes. Request a new one.");
      }
      await pool.query("UPDATE otps SET attempts = $2 WHERE user_id = $1", [targetUserId, used]);
      throw new AuthenticationError(
        `That code is wrong. ${MAX_OTP_ATTEMPTS - used} attempt${MAX_OTP_ATTEMPTS - used === 1 ? "" : "s"} left.`,
      );
    }

    // Single-use OTP: delete immediately after successful verification
    await pool.query("DELETE FROM otps WHERE user_id = $1 AND email = $2", [
      targetUserId,
      recipient.email,
    ]);

    // Remember that this email is verified (needed before face enrollment).
    // Ignore failure if migration 003 hasn't been run yet.
    await pool
      .query(
        "UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = $1",
        [targetUserId],
      )
      .catch(() => { });

    res.json({
      success: true,
      message: "OTP verified successfully.",
    });
  }),
);

// ---------------------------------------------------------------------------
// Password reset (forgot password)  - email code, 10 minutes, 5 attempts
// ---------------------------------------------------------------------------
const GENERIC_RESET_MESSAGE =
  "If an account exists for that email, we've sent a 6-digit code to it.";

// @route   POST /api/auth/forgot-password
// @desc    Email a password-reset code. Same answer whether or not the
//          account exists (so it can't be used to find accounts).
// @access  Public
router.post(
  "/forgot-password",
  authLimiter,
  otpSendLimiter,
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    validateEmail(email);

    const result = await pool.query(
      `SELECT id, name, email FROM users
        WHERE LOWER(email) = $1 AND role IN ('student', 'faculty', 'admin')
          -- admins made from the terminal or the portal have no signup step
          AND (registration_completed_at IS NOT NULL OR role = 'admin') AND is_active = TRUE
        LIMIT 1`,
      [email],
    );

    if (result.rowCount > 0) {
      const user = result.rows[0];

      // At most one code per minute per account
      const recent = await pool.query(
        `SELECT 1 FROM otps WHERE user_id = $1 AND purpose = 'reset'
            AND created_at > NOW() - INTERVAL '60 seconds'`,
        [user.id],
      );

      if (recent.rowCount === 0) {
        const otp = generateOtpCode();
        await pool.query(
          `INSERT INTO otps (user_id, email, otp_hash, expires_at, purpose, attempts)
           VALUES ($1, $2, $3, NOW() + INTERVAL '10 minutes', 'reset', 0)
           ON CONFLICT (user_id) DO UPDATE
             SET email = EXCLUDED.email, otp_hash = EXCLUDED.otp_hash,
                 expires_at = EXCLUDED.expires_at, purpose = 'reset',
                 attempts = 0, created_at = CURRENT_TIMESTAMP`,
          [user.id, user.email, hashOtpCode(otp)],
        );

        const sent = await sendOtpEmail({
          to: user.email,
          name: user.name,
          otp,
          expiresInMinutes: 10,
          purpose: "reset",
        });
        if (!sent.success) {
          console.error("[ForgotPassword] email failed for user", user.id);
        }
      }
    }

    res.json({ success: true, message: GENERIC_RESET_MESSAGE, expiresIn: 600 });
  }),
);

// @route   POST /api/auth/reset-password
// @desc    Check the code and set a new password. Signs out every device.
// @access  Public
router.post(
  "/reset-password",
  otpVerifyLimiter,
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const otp = String(req.body?.otp || "").trim();
    const newPassword = req.body?.newPassword;

    validateEmail(email);
    if (!/^[0-9]{6}$/.test(otp)) {
      throw new ValidationError("Enter the 6-digit code from the email.");
    }
    validateNewPassword(newPassword, email);

    const found = await pool.query(
      `SELECT u.id, u.password, o.otp_hash, o.expires_at, o.attempts
         FROM users u
         JOIN otps o ON o.user_id = u.id AND o.purpose = 'reset'
        WHERE LOWER(u.email) = $1
        LIMIT 1`,
      [email],
    );

    const invalid = () => new AuthenticationError("That code is wrong or has expired. Request a new one.");
    if (found.rowCount === 0) throw invalid();

    const record = found.rows[0];
    if (new Date(record.expires_at).getTime() < Date.now()) {
      await pool.query("DELETE FROM otps WHERE user_id = $1", [record.id]);
      throw invalid();
    }

    if (!timingSafeEquals(record.otp_hash, hashOtpCode(otp))) {
      const used = Number(record.attempts || 0) + 1;
      if (used >= MAX_OTP_ATTEMPTS) {
        await pool.query("DELETE FROM otps WHERE user_id = $1", [record.id]);
        throw new AuthenticationError("Too many wrong codes. Request a new one.");
      }
      await pool.query("UPDATE otps SET attempts = $2 WHERE user_id = $1", [record.id, used]);
      throw new AuthenticationError(
        `That code is wrong. ${MAX_OTP_ATTEMPTS - used} attempt${MAX_OTP_ATTEMPTS - used === 1 ? "" : "s"} left.`,
      );
    }

    if (record.password && (await bcrypt.compare(String(newPassword), record.password))) {
      throw new ValidationError("Choose a password you haven't used for this account.");
    }

    const hashed = await bcrypt.hash(String(newPassword), 12);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE users SET password = $2, password_changed_at = NOW() WHERE id = $1",
        [record.id, hashed],
      );
      await revokeAllSessions(record.id, client);
      await client.query("DELETE FROM otps WHERE user_id = $1", [record.id]);
      await client.query(
        `INSERT INTO audit_logs (actor_id, action, target_type, target_id, ip_address)
         VALUES ($1, 'user.password_reset', 'user', $1, $2)`,
        [record.id, String(req.ip || "").slice(0, 64)],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => { });
      throw error;
    } finally {
      client.release();
    }

    res.json({ success: true, message: "Password changed. Sign in with your new password." });
  }),
);

// @route   POST /api/auth/change-password
// @desc    Change password while signed in. Other devices are signed out;
//          this device gets a fresh token.
// @access  Private
// Accounts with a registered face also prove it's them (head-turn check)
// before the password changes, so someone who only knows the password
// can't lock the owner out.
const passwordNeedsFace = (user) => Boolean(user.face_enrolled) && livenessMode("password") !== "off";

// @route   POST /api/auth/change-password/challenge
// @desc    Head-turn challenge for changing the password ({ liveness:false } if not needed)
// @access  Private
router.post(
  "/change-password/challenge",
  auth(),
  asyncHandler(async (req, res) => {
    const found = await pool.query("SELECT id, face_enrolled FROM users WHERE id = $1", [req.user.id]);
    if (found.rowCount === 0) throw new NotFoundError("User");
    if (!passwordNeedsFace(found.rows[0])) return res.json({ success: true, liveness: false });
    const challenge = issueChallenge(req.user.id, "password");
    res.json({
      success: true,
      liveness: true,
      steps: challenge.steps,
      challengeToken: challenge.token,
      expiresIn: challenge.expiresIn,
    });
  }),
);

router.post(
  "/change-password",
  auth(),
  authLimiter,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    const found = await pool.query(
      "SELECT id, email, role, password, token_version, face_enrolled FROM users WHERE id = $1",
      [req.user.id],
    );
    if (found.rowCount === 0) throw new NotFoundError("User");
    const user = found.rows[0];

    if (!currentPassword || !(await bcrypt.compare(String(currentPassword), user.password || ""))) {
      throw new AuthenticationError("Your current password is wrong.");
    }
    validateNewPassword(newPassword, user.email);
    if (await bcrypt.compare(String(newPassword), user.password || "")) {
      throw new ValidationError("The new password must be different from the current one.");
    }

    if (passwordNeedsFace(user)) {
      const frames = Array.isArray(req.body.livenessFrames) ? req.body.livenessFrames.slice(0, 12) : [];
      const steps = frames.length ? readChallenge(req.body.challengeToken, user.id, "password") : null;
      if (!frames.length || !steps) {
        const message = frames.length
          ? "The face check took too long. Try again."
          : "Confirm it's you with a quick face check first.";
        return res.status(400).json({
          success: false,
          code: "FACE_CHECK_REQUIRED",
          message,
          error: { message, code: "FACE_CHECK_REQUIRED" },
        });
      }
      let check;
      try {
        check = await verifyLivenessWithAi({ userId: user.id, frames, challenge: steps });
      } catch (faceError) {
        logger.error("Password face check error", { userId: user.id, error: faceError.message });
        const message = "Face check is unavailable. Try again in a moment.";
        return res.status(503).json({ success: false, message, error: { message } });
      }
      const mode = livenessMode("password");
      if (!check.verified || (!check.live && mode === "block")) {
        const message = !check.verified
          ? "Your face didn't match this account, so the password wasn't changed."
          : check.instruction || "We couldn't confirm a live face. Try again.";
        return res.status(403).json({
          success: false,
          code: "FACE_CHECK_FAILED",
          message,
          error: { message, code: "FACE_CHECK_FAILED" },
        });
      }
      if (!check.live) {
        logger.warn("Password change: live-face check unclear", { userId: user.id, reasons: check.reasons });
      }
    }

    const hashed = await bcrypt.hash(String(newPassword), 12);
    await pool.query(
      "UPDATE users SET password = $2, password_changed_at = NOW() WHERE id = $1",
      [user.id, hashed],
    );
    const version = await revokeAllSessions(user.id);
    await pool
      .query(
        `INSERT INTO audit_logs (actor_id, action, target_type, target_id, ip_address)
         VALUES ($1, 'user.password_changed', 'user', $1, $2)`,
        [user.id, String(req.ip || "").slice(0, 64)],
      )
      .catch(() => { });

    res.json({
      success: true,
      message: "Password changed. Other devices have been signed out.",
      token: generateToken({ ...user, token_version: version }),
      // this device stays recognised
      deviceToken: issueDeviceToken({ ...user, token_version: version }),
    });
  }),
);

// @route   POST /api/auth/logout-all
// @desc    Sign out of every device (including this one)
// @access  Private
router.post(
  "/logout-all",
  auth(),
  asyncHandler(async (req, res) => {
    await revokeAllSessions(req.user.id);
    res.json({ success: true, message: "Signed out of all devices." });
  }),
);

// @route   POST /api/auth/logout
// @desc    Logout user (JWT is stateless - just returns success confirmation)
// @access  Public
router.post("/logout", (req, res) => {
  res.json({ success: true, message: "Logged out successfully." });
});

module.exports = router;