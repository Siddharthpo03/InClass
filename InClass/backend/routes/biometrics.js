// @ts-check
// inclass-backend/routes/biometrics.js
// Complete biometric onboarding and verification routes

const express = require("express");
const router = express.Router();
const { pool } = require("../config/database");
const auth = require("../middleware/auth");
const sendMail = require("../utils/mailer");
const logger = require("../utils/logger");
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require("@simplewebauthn/server");
const {
  isoBase64URL,
} = require("@simplewebauthn/server/helpers");
const { secureLog } = require("../utils/crypto");
const {
  setAuthenticationChallenge,
  getAuthenticationChallenge,
  clearAuthenticationChallenge,
} = require("../middleware/biometricAuth");
const {
  registerFace: registerFaceWithAi,
  recognizeFace: recognizeFaceWithAi,
  verifyFace: verifyFaceWithAi,
  isTimeoutError: isAiTimeoutError,
} = require("../services/aiFaceClient");
const jwt = require("jsonwebtoken");
const { isValidOnboardingToken } = require("../utils/onboardingToken");

function sendAiFaceServiceError(res, err, fallbackMessage) {
  if (err?.response) {
    const status = err.response.status || 500;
    const aiMessage =
      err.response.data?.message ||
      err.response.data?.detail ||
      err.response.data?.error ||
      fallbackMessage;

    return res.status(status).json({
      success: false,
      message: aiMessage,
      error: err.response.data?.error || aiMessage,
    });
  }

  if (
    err?.code === "ECONNREFUSED" ||
    err?.code === "ENOTFOUND" ||
    err?.code === "ETIMEDOUT"
  ) {
    return res.status(503).json({
      success: false,
      message:
        "AI face service is unavailable. Start the backend AI service or set AI_FACE_SERVICE_URL to the running service.",
      error: err.message,
    });
  }

  return res.status(500).json({
    success: false,
    message: fallbackMessage,
    error: err?.message,
  });
}

// WebAuthn configuration - supports separate student/faculty domains
// RP_ID must be explicitly configured for production; in development/tests we
// safely default to "localhost" for convenience.
const NODE_ENV = process.env.NODE_ENV || "development";

let RP_ID;

if (!process.env.WEBAUTHN_RP_ID) {
  if (NODE_ENV === "production") {
    throw new Error(
      "CRITICAL SECURITY ERROR: WEBAUTHN_RP_ID must be set in production.",
    );
  } else {
    RP_ID = "localhost";
  }
} else {
  RP_ID = process.env.WEBAUTHN_RP_ID;
}
const RP_NAME = process.env.WEBAUTHN_RP_NAME || "InClass Attendance System";

// Additional hardening: never allow localhost RP_ID in production
if (NODE_ENV === "production" && RP_ID === "localhost") {
  throw new Error(
    "CRITICAL SECURITY ERROR: WEBAUTHN_RP_ID cannot be 'localhost' in production.",
  );
}

logger.info(`WebAuthn configured for RP_ID: ${RP_ID}`);

// ORIGIN is determined dynamically from request origin
// This allows WebAuthn to work with both student.* and faculty.* subdomains
function getWebAuthnOrigin(req) {
  // Get origin from request headers
  const origin = req.headers.origin || req.headers.referer;

  if (origin) {
    try {
      const originUrl = new URL(origin);
      return origin;
    } catch {
      // Fallback to env vars
    }
  }

  // Fallback to environment variables
  return (
    process.env.WEBAUTHN_ORIGIN ||
    process.env.STUDENT_FRONTEND_URL ||
    process.env.FACULTY_FRONTEND_URL ||
    process.env.FRONTEND_URL ||
    "http://localhost:5173"
  );
}

// In production, strictly enforce that the request Origin header matches the RP_ID.
// Example: RP_ID = "inclass.example.com" => origin must be "https://inclass.example.com".
function validateWebAuthnOrigin(req, res) {
  if (process.env.NODE_ENV !== "production") {
    return true;
  }

  const originHeader = req.headers.origin;
  const expectedOrigin = `https://${RP_ID}`;

  if (!originHeader || originHeader !== expectedOrigin) {
    logger.warn(
      "[WebAuthn] Forbidden WebAuthn origin:",
      "received=",
      originHeader || "none",
      "expected=",
      expectedOrigin,
    );

    res.status(403).json({
      success: false,
      message: "Forbidden WebAuthn origin.",
    });
    return false;
  }

  return true;
}

// Store registration challenges temporarily (in production, use Redis)
const registrationChallenges = new Map();

// Clean up old challenges every 5 minutes (skip in tests to avoid open handles)
if (process.env.NODE_ENV !== "test") {
  setInterval(() => {
    const now = Date.now();
    for (const [key, value] of registrationChallenges.entries()) {
      if (now - value.timestamp > 300000) {
        registrationChallenges.delete(key);
      }
    }
  }, 300000);
}

// @simplewebauthn/server v9 expects the browser JSON shape (base64url strings).
// Accept strings, byte arrays or buffers from the client and normalise them.
const toBase64Url = (v) =>
  v == null
    ? v
    : typeof v === "string"
      ? v
      : Buffer.from(v).toString("base64url");

// ============================================
// WEBAUTHN ROUTES
// ============================================

// @route   POST /api/biometrics/webauthn/register/options
// @desc    Generate WebAuthn registration options
// @access  Public (during onboarding) or Private
router.post("/webauthn/register/options", async (req, res, next) => {
  try {
    const { userId } = req.body;
    const authUser = req.user; // From auth middleware if present

    // Get userId from body or auth token
    const targetUserId = userId || (authUser ? authUser.id : null);
    if (!targetUserId) {
      return res.status(400).json({
        success: false,
        message:
          "User ID is required. Please provide userId in request body or authenticate with a valid token.",
      });
    }

    logger.info(
      `[WebAuthn] Generating registration options for userId: ${targetUserId}`,
    );

    // Get user info
    // SECURE: Parameterized query prevents SQL injection (biometric/webauthn)
    let userResult;
    try {
      userResult = await pool.query(
        "SELECT name, email FROM users WHERE id = $1",
        [targetUserId],
      );
    } catch (dbError) {
      logger.error("[WebAuthn] Database error fetching user:", dbError);
      return res.status(500).json({
        success: false,
        message: `Database error: ${dbError.message}. Check if users table exists.`,
      });
    }

    if (userResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: `User not found with ID: ${targetUserId}`,
      });
    }

    const user = userResult.rows[0];

    // Get existing credentials for this user (handle case where table doesn't exist yet)
    let existingCredentials = { rows: [] };
    try {
      const credResult = await pool.query(
        "SELECT credential_id FROM webauthn_credentials WHERE user_id = $1 AND is_active = TRUE",
        [targetUserId],
      );
      existingCredentials = credResult;
    } catch (dbError) {
      // Table might not exist - log but continue (will create on first enrollment)
      console.warn(
        "[WebAuthn] Could not fetch existing credentials (table may not exist):",
        dbError.message,
      );
      existingCredentials = { rows: [] };
    }

    // Generate registration options
    let options;
    try {
      options = await generateRegistrationOptions({
        rpName: RP_NAME,
        rpID: RP_ID,
        userID: Buffer.from(targetUserId.toString(), "utf8").toString("base64url"),
        userName: user.email || user.name || `user_${targetUserId}`,
        userDisplayName: user.name || `User ${targetUserId}`,
        timeout: 60000,
        attestationType: "none",
        excludeCredentials: existingCredentials.rows.map((cred) => ({
          id: isoBase64URL.toBuffer(cred.credential_id),
          type: "public-key",
          transports: ["internal"],
        })),
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "required",
          requireResidentKey: false,
        },
        supportedAlgorithmIDs: [-7, -257],
      });
    } catch (genError) {
      console.error(
        "[WebAuthn] Error generating registration options:",
        genError.message,
      );
      return res.status(500).json({
        success: false,
        message:
          "Failed to generate registration options. Please contact support if this persists.",
      });
    }

    // Store challenge temporarily (in-memory cache)
    const challengeString =
      typeof options.challenge === "string"
        ? options.challenge
        : isoBase64URL.fromBuffer(options.challenge);

    registrationChallenges.set(targetUserId.toString(), {
      challenge: challengeString,
      timestamp: Date.now(),
    });

    logger.info(`[WebAuthn] Challenge stored for userId: ${targetUserId}`);

    // Serialize options for JSON response (convert ArrayBuffers to base64url strings)
    const serializedOptions = {
      challenge: challengeString,
      rp: {
        id: RP_ID,
        name: RP_NAME,
      },
      user: {
        id: options.user.id,
        name: options.user.name,
        displayName: options.user.displayName,
      },
      pubKeyCredParams: options.pubKeyCredParams || [
        { alg: -7, type: "public-key" },
      ],
      authenticatorSelection: options.authenticatorSelection || {
        authenticatorAttachment: "platform",
        userVerification: "required",
      },
      timeout: options.timeout || 60000,
      attestation: options.attestation || "none",
    };

    if (options.excludeCredentials && options.excludeCredentials.length > 0) {
      serializedOptions.excludeCredentials = options.excludeCredentials.map(
        (cred) => ({
          id: cred.id,
          type: cred.type,
          transports: cred.transports || ["internal"],
        }),
      );
    }

    console.log(
      `[WebAuthn] Returning registration options for userId: ${targetUserId}`,
    );
    res.json(serializedOptions);
  } catch (err) {
    logger.error("[WebAuthn] Registration options error:", err.message);
    // Delegate to centralized error handler
    next(err);
  }
});

// @route   POST /api/biometrics/webauthn/register/complete
// @desc    Complete WebAuthn registration
// @access  Public (during onboarding) or Private
router.post("/webauthn/register/complete", async (req, res, next) => {
  try {
    const { userId, registrationResponse, deviceName } = req.body;
    const authUser = req.user;

    const targetUserId = userId || (authUser ? authUser.id : null);
    if (!targetUserId) {
      return res.status(400).json({
        success: false,
        message: "User ID is required.",
      });
    }

    if (!registrationResponse) {
      return res.status(400).json({
        success: false,
        message: "Registration response is required.",
      });
    }

    // Enforce strict origin/RP_ID binding in production
    if (!validateWebAuthnOrigin(req, res)) {
      return;
    }

    console.log(
      `[WebAuthn] Completing registration for userId: ${targetUserId}`,
    );

    // Get stored challenge
    const storedChallenge = registrationChallenges.get(targetUserId.toString());
    if (!storedChallenge) {
      return res.status(400).json({
        success: false,
        message: "Registration session expired. Please start a new enrollment.",
      });
    }

    // Convert base64url strings from client to ArrayBuffers for verification
    // Client sends: { id, rawId (base64url), response: { clientDataJSON (base64url), attestationObject (base64url) } }
    const response = {
      id: registrationResponse.id,
      rawId: toBase64Url(registrationResponse.rawId) || registrationResponse.id,
      response: {
        clientDataJSON: toBase64Url(registrationResponse.response?.clientDataJSON),
        attestationObject: toBase64Url(
          registrationResponse.response?.attestationObject,
        ),
      },
      clientExtensionResults: registrationResponse.clientExtensionResults || {},
      type: registrationResponse.type || "public-key",
    };

    logger.info(`[WebAuthn] Verifying registration response...`);

    // Get origin for WebAuthn verification
    const dynamicOrigin = getWebAuthnOrigin(req);
    const expectedOrigin = `https://${RP_ID}`;
    const verificationOrigin =
      process.env.NODE_ENV === "production" ? expectedOrigin : dynamicOrigin;

    // Verify registration response
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: response,
        expectedChallenge: storedChallenge.challenge,
        expectedOrigin: verificationOrigin,
        expectedRPID: RP_ID,
        requireUserVerification: true,
      });
    } catch (verifyError) {
      logger.error("[WebAuthn] Verification error:", verifyError.message);
      return res.status(400).json({
        success: false,
        message:
          "Verification failed. Please ensure your device time and origin are correct, then try again.",
      });
    }

    if (!verification.verified || !verification.registrationInfo) {
      console.error(
        "[WebAuthn] Verification failed - not verified or missing registration info",
      );
      return res.status(400).json({
        success: false,
        message: "Registration verification failed. Please try again.",
      });
    }

    const { credentialID, credentialPublicKey, counter } =
      verification.registrationInfo;

    logger.info(`[WebAuthn] Verification successful, storing credential...`);

    // Store credential in database
    const credentialIdString = isoBase64URL.fromBuffer(credentialID);
    try {
      await pool.query(
        `INSERT INTO webauthn_credentials (user_id, credential_id, public_key, device_name, counter, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)`,
        [
          targetUserId,
          credentialIdString,
          isoBase64URL.fromBuffer(credentialPublicKey),
          deviceName || "Unknown Device",
          counter || 0,
        ],
      );
    } catch (dbError) {
      logger.error("[WebAuthn] Database error storing credential:", dbError);
      if (dbError.code === "23505") {
        return res.status(400).json({
          success: false,
          message: "This biometric is already enrolled.",
        });
      }
      // Check if table doesn't exist
      if (dbError.code === "42P01") {
        return res.status(500).json({
          success: false,
          message: `Database table 'webauthn_credentials' does not exist. Please run the schema.sql migration.`,
        });
      }
      throw dbError;
    }

    // Clean up challenge
    registrationChallenges.delete(targetUserId.toString());

    console.log(
      `[WebAuthn] Registration completed successfully for userId: ${targetUserId}`,
    );

    const responseData = {
      success: true,
      message: "Device biometric enrolled successfully.",
      credentialId: credentialIdString,
    };

    res.status(201).json(responseData);
  } catch (err) {
    logger.error("[WebAuthn] Registration complete error:", err.message);
    // Delegate to centralized error handler
    next(err);
  }
});

// @route   POST /api/biometrics/webauthn/auth/options
// @desc    Generate WebAuthn authentication options
// @access  Public (during onboarding) or Private
router.post("/webauthn/auth/options", async (req, res) => {
  try {
    const { userId } = req.body;
    const authUser = req.user;

    const targetUserId = userId || (authUser ? authUser.id : null);
    if (!targetUserId) {
      return res.status(400).json({ message: "User ID is required." });
    }

    // Get user's enrolled credentials
    const credentials = await pool.query(
      "SELECT credential_id FROM webauthn_credentials WHERE user_id = $1 AND is_active = TRUE",
      [targetUserId],
    );

    if (credentials.rowCount === 0) {
      return res.status(404).json({
        message:
          "No biometric enrollment found. Please enroll your biometric first.",
        enrolled: false,
      });
    }

    // Enforce strict origin/RP_ID binding in production
    if (!validateWebAuthnOrigin(req, res)) {
      return;
    }

    // Generate authentication options
    const options = await generateAuthenticationOptions({
      rpID: RP_ID,
      allowCredentials: credentials.rows.map((cred) => ({
        id: isoBase64URL.toBuffer(cred.credential_id),
        type: "public-key",
        transports: ["internal"],
      })),
      userVerification: "required",
      timeout: 60000,
    });

    // Store challenge using middleware helper
    setAuthenticationChallenge(targetUserId, options.challenge);

    // Serialize for JSON
    const serializedOptions = {
      challenge: options.challenge,
      allowCredentials: options.allowCredentials.map((cred) => ({
        id: cred.id,
        type: cred.type,
        transports: cred.transports,
      })),
      timeout: options.timeout,
      userVerification: options.userVerification,
    };

    res.json(serializedOptions);
  } catch (err) {
    logger.error("WebAuthn authentication options error:", err);
    res
      .status(500)
      .json({ error: "Server error generating authentication options." });
  }
});

// @route   POST /api/biometrics/webauthn/auth/complete
// @desc    Complete WebAuthn authentication
// @access  Public (during onboarding) or Private
router.post("/webauthn/auth/complete", async (req, res) => {
  try {
    const { userId, authenticationResponse } = req.body;
    const authUser = req.user;

    const targetUserId = userId || (authUser ? authUser.id : null);
    if (!targetUserId) {
      return res.status(400).json({ message: "User ID is required." });
    }

    if (!authenticationResponse) {
      return res
        .status(400)
        .json({ message: "Authentication response is required." });
    }

    // Get stored challenge
    const storedChallenge = getAuthenticationChallenge(targetUserId);
    if (!storedChallenge) {
      return res.status(400).json({
        message:
          "Authentication session expired. Please start a new verification.",
      });
    }

    // Get credential from database
    const credentialId = authenticationResponse.id;
    const credentialResult = await pool.query(
      "SELECT credential_id, public_key, counter FROM webauthn_credentials WHERE credential_id = $1 AND user_id = $2 AND is_active = TRUE",
      [credentialId, targetUserId],
    );

    if (credentialResult.rowCount === 0) {
      return res.status(404).json({ message: "Credential not found." });
    }

    const credential = credentialResult.rows[0];

    // Convert authentication response to proper format
    const response = {
      id: authenticationResponse.id,
      rawId: toBase64Url(authenticationResponse.rawId) || authenticationResponse.id,
      response: {
        clientDataJSON: toBase64Url(authenticationResponse.response.clientDataJSON),
        authenticatorData: toBase64Url(
          authenticationResponse.response.authenticatorData,
        ),
        signature: toBase64Url(authenticationResponse.response.signature),
        userHandle: toBase64Url(authenticationResponse.response.userHandle) || undefined,
      },
      clientExtensionResults: authenticationResponse.clientExtensionResults || {},
      type: authenticationResponse.type || "public-key",
    };

    // Enforce strict origin/RP_ID binding in production
    if (!validateWebAuthnOrigin(req, res)) {
      return;
    }

    // Get origin for WebAuthn verification
    const dynamicOrigin = getWebAuthnOrigin(req);
    const expectedOrigin = `https://${RP_ID}`;
    const verificationOrigin =
      process.env.NODE_ENV === "production" ? expectedOrigin : dynamicOrigin;

    // Verify authentication response
    const verification = await verifyAuthenticationResponse({
      response: response,
      expectedChallenge: storedChallenge.challenge,
      expectedOrigin: verificationOrigin,
      expectedRPID: RP_ID,
      authenticator: {
        credentialID: isoBase64URL.toBuffer(credential.credential_id),
        credentialPublicKey: isoBase64URL.toBuffer(credential.public_key),
        counter: Number(credential.counter) || 0,
      },
      requireUserVerification: true,
    });

    if (!verification.verified) {
      return res.status(400).json({
        message: "Biometric verification failed.",
        verified: false,
      });
    }

    // Update counter and last used timestamp
    await pool.query(
      "UPDATE webauthn_credentials SET counter = $1, last_used_at = CURRENT_TIMESTAMP WHERE credential_id = $2",
      [verification.authenticationInfo.newCounter, credentialId],
    );

    // Clean up challenge
    clearAuthenticationChallenge(targetUserId);

    res.json({
      verified: true,
      message: "Biometric verified successfully.",
      credentialId: credentialId,
    });
  } catch (err) {
    logger.error("WebAuthn authentication complete error:", err);
    res.status(500).json({ error: "Server error completing authentication." });
  }
});

// ============================================
// FACE RECOGNITION ROUTES
// ============================================

// ---------------------------------------------------------------------------
// Face enrollment = the last step of signup.
//
// The account only becomes active (can sign in) when this succeeds:
//   1. caller proves it owns the signup (onboarding token from /auth/register
//      or /auth/login, or a normal login token for the same user),
//   2. email OTP was verified,
//   3. the AI service stores the face  ->  registration_completed_at = NOW().
//
// Retrying is safe: while the signup is unfinished the face can be captured
// again, and if an earlier attempt timed out on our side but the AI service
// finished anyway, the retry just completes the signup.
// ---------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function bearerUserId(req) {
  const header = req.headers?.authorization || "";
  if (!header.startsWith("Bearer ") || !process.env.JWT_SECRET) return null;
  try {
    const payload = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    return payload?.role ? payload.id ?? null : null; // login tokens only
  } catch {
    return null;
  }
}

async function loadSignupState(userId) {
  const { rows } = await pool.query(
    `SELECT id, role, approval_status, registration_completed_at, email_verified_at,
            (face_enrolled = TRUE OR embedding IS NOT NULL) AS has_face
       FROM users WHERE id = $1`,
    [userId],
  );
  return rows[0] || null;
}

const nextStepFor = (user) =>
  user.approval_status === "pending" ? "pending_approval" : "login";

async function completeSignup(req, userId) {
  const { rows } = await pool.query(
    `UPDATE users
        SET registration_completed_at = COALESCE(registration_completed_at, NOW()),
            email_verified_at = COALESCE(email_verified_at, NOW()),
            face_enrolled = TRUE
      WHERE id = $1
      RETURNING id, role, approval_status`,
    [userId],
  );
  const user = rows[0];
  await pool
    .query(
      `INSERT INTO audit_logs (actor_id, action, target_type, target_id, ip_address)
       VALUES ($1, 'user.signup_complete', 'user', $1, $2)`,
      [userId, String(req.ip || "").slice(0, 64)],
    )
    .catch(() => { });
  logger.info(`[Signup] user ${userId} (${user.role}) finished onboarding`);
  return user;
}

function sendSignupComplete(res, user, status = 201) {
  const nextStep = nextStepFor(user);
  return res.status(status).json({
    success: true,
    message:
      nextStep === "pending_approval"
        ? "Your account is set up. Your institute will approve it shortly."
        : "Your account is set up. You can sign in now.",
    nextStep,
    role: user.role,
    approvalStatus: user.approval_status,
  });
}

// @route   POST /api/biometrics/face/enroll
// @desc    Enroll the face (final signup step)
// @access  Onboarding token (body.onboardingToken) or login token
router.post("/face/enroll", async (req, res) => {
  const { userId, images, image, onboardingToken } = req.body || {};
  const targetUserId = Number(userId || bearerUserId(req));

  try {
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return res.status(400).json({ success: false, message: "User ID is required." });
    }

    const allowed =
      isValidOnboardingToken(onboardingToken, targetUserId) ||
      String(bearerUserId(req)) === String(targetUserId);
    if (!allowed) {
      return res.status(401).json({
        success: false,
        code: "ONBOARDING_SESSION_EXPIRED",
        message: "Your signup session has expired. Sign in to continue setting up.",
      });
    }

    const user = await loadSignupState(targetUserId);
    if (!user) {
      return res.status(404).json({
        success: false,
        code: "SIGNUP_NOT_FOUND",
        message: "This signup no longer exists. Please register again.",
      });
    }

    // Already active: never let a public route replace an active face.
    // `!== null` keeps accounts working if migration 003 isn't applied yet.
    if (user.registration_completed_at !== null && user.has_face) {
      return res.status(409).json({
        success: false,
        code: "REGISTRATION_ALREADY_COMPLETE",
        message: "Your face is already set up. Please sign in.",
        nextStep: nextStepFor(user),
        approvalStatus: user.approval_status,
      });
    }

    if (user.registration_completed_at === null && !user.email_verified_at) {
      return res.status(400).json({
        success: false,
        code: "EMAIL_NOT_VERIFIED",
        message: "Verify your email before setting up your face.",
      });
    }

    // An earlier attempt timed out for the browser but the AI service finished
    // it (the face stored belongs to this same unfinished signup): just finish.
    if (user.has_face) {
      return sendSignupComplete(res, await completeSignup(req, targetUserId));
    }

    let registrationResult;
    try {
      registrationResult = await registerFaceWithAi({
        userId: targetUserId,
        images: Array.isArray(images) ? images.slice(0, 6) : [],
        image: image || null,
      });
    } catch (err) {
      if (!isAiTimeoutError(err)) throw err;

      // Our request gave up, but the AI service may still finish. Wait a bit.
      for (let i = 0; i < 4; i += 1) {
        await sleep(2000);
        const again = await loadSignupState(targetUserId);
        if (again?.has_face) {
          return sendSignupComplete(res, await completeSignup(req, targetUserId));
        }
      }
      return res.status(504).json({
        success: false,
        code: "ENROLL_STILL_PROCESSING",
        message:
          "The server is still processing your photos. Wait a few seconds and tap Try again.",
      });
    }

    if (!registrationResult?.success) {
      return res.status(400).json({
        success: false,
        code: "FACE_NOT_ACCEPTED",
        message: registrationResult?.message || "Face enrollment failed. Please try again.",
      });
    }

    return sendSignupComplete(res, await completeSignup(req, targetUserId));
  } catch (err) {
    secureLog("Face enrollment error", {
      operationStatus: "error",
      userId: targetUserId,
    });
    return sendAiFaceServiceError(
      res,
      err,
      "An error occurred during face enrollment. Please try again.",
    );
  }
});

// @route   POST /api/biometrics/face/verify
// @desc    Verify user's face against stored enrollment using the AI service
// @access  Public (during onboarding) or Private
router.post("/face/verify", async (req, res) => {
  try {
    const { userId, image } = req.body;
    const authUser = req.user;

    const targetUserId = userId || (authUser ? authUser.id : null);
    if (!targetUserId) {
      return res.status(400).json({ message: "User ID is required." });
    }

    const verification = await verifyFaceWithAi({
      userId: targetUserId,
      image,
    });

    res.json(verification);
  } catch (err) {
    secureLog("Face verification error", {
      operationStatus: "error",
      userId: req.body?.userId || req.user?.id,
    });
    return sendAiFaceServiceError(
      res,
      err,
      "Server error during face verification.",
    );
  }
});

// @route   POST /api/biometrics/face/verify-at-login
// @desc    Verify user's face during login (returns 401 on mismatch)
// @access  Public (during login)
router.post("/face/verify-at-login", async (req, res) => {
  try {
    const { userId, image } = req.body;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "User ID is required.",
      });
    }

    const verification = await verifyFaceWithAi({
      userId,
      image,
    });

    if (!verification.verified) {
      return res.status(401).json({
        success: false,
        verified: false,
        score: verification.confidence,
        threshold: verification.threshold,
        message:
          verification.instruction ||
          "Face mismatch – identity could not be verified.",
      });
    }

    res.json({
      success: true,
      verified: true,
      score: verification.confidence,
      threshold: verification.threshold,
      message: verification.instruction || "Face verified successfully.",
    });
  } catch (err) {
    secureLog("Face verification at login error", { operationStatus: "error" });
    res.status(500).json({
      success: false,
      error: "Server error during face verification.",
    });
  }
});

// @route   POST /api/biometrics/face/recognize
// @desc    Recognize the most likely user from a face image
// @access  Public
router.post("/face/recognize", async (req, res) => {
  try {
    const { image } = req.body;
    const result = await recognizeFaceWithAi({ image });
    res.json(result);
  } catch (err) {
    secureLog("Face recognition error", { operationStatus: "error" });
    return sendAiFaceServiceError(
      res,
      err,
      "Server error during face recognition.",
    );
  }
});

// ============================================
// CONSENT ROUTES
// ============================================

// @route   POST /api/biometrics/consent
// @desc    Record biometric consent
// @access  Public (during onboarding) or Private
router.post("/consent", async (req, res) => {
  try {
    const { userId, method, ip, userAgent } = req.body;
    const authUser = req.user;

    const targetUserId = userId || (authUser ? authUser.id : null);
    if (!targetUserId) {
      return res.status(400).json({ message: "User ID is required." });
    }

    // Check if consent already exists
    const existingCheck = await pool.query(
      "SELECT id FROM biometric_consent WHERE user_id = $1",
      [targetUserId],
    );

    if (existingCheck.rowCount > 0) {
      // Update existing consent
      await pool.query(
        `UPDATE biometric_consent 
         SET method = $1, ip_address = $2, user_agent = $3, consented_at = CURRENT_TIMESTAMP, is_active = TRUE
         WHERE user_id = $4`,
        [
          method || "both",
          ip || req.ip,
          userAgent || req.get("user-agent"),
          targetUserId,
        ],
      );
    } else {
      // Create new consent
      await pool.query(
        `INSERT INTO biometric_consent (user_id, method, ip_address, user_agent, is_active)
         VALUES ($1, $2, $3, $4, TRUE)`,
        [
          targetUserId,
          method || "both",
          ip || req.ip,
          userAgent || req.get("user-agent"),
        ],
      );
    }

    res.json({
      success: true,
      message: "Biometric consent recorded successfully.",
    });
  } catch (err) {
    secureLog("Consent recording error", {
      operationStatus: "error",
      userId: req.body?.userId || req.user?.id,
    });
    res.status(500).json({ error: "Server error recording consent." });
  }
});

// ============================================
// STATUS ROUTES
// ============================================

// @route   GET /api/biometrics/status
// @desc    Get user's biometric enrollment status
// @access  Public (during onboarding) or Private
router.get("/status", async (req, res) => {
  try {
    const { userId } = req.query;
    const authUser = req.user;

    const targetUserId = userId || (authUser ? authUser.id : null);
    if (!targetUserId) {
      return res.status(400).json({ message: "User ID is required." });
    }

    // Check WebAuthn enrollment
    const webauthnCheck = await pool.query(
      "SELECT id FROM webauthn_credentials WHERE user_id = $1 AND is_active = TRUE LIMIT 1",
      [targetUserId],
    );

    // Check face enrollment
    const faceCheck = await pool.query(
      "SELECT id FROM users WHERE id = $1 AND (face_enrolled = TRUE OR embedding IS NOT NULL) LIMIT 1",
      [targetUserId],
    );

    // Check consent
    const consentCheck = await pool.query(
      "SELECT id, method, consented_at FROM biometric_consent WHERE user_id = $1 AND is_active = TRUE LIMIT 1",
      [targetUserId],
    );

    res.json({
      webauthn: webauthnCheck.rowCount > 0,
      face: faceCheck.rowCount > 0,
      consent: consentCheck.rowCount > 0,
      consentMethod:
        consentCheck.rowCount > 0 ? consentCheck.rows[0].method : null,
      consentedAt:
        consentCheck.rowCount > 0 ? consentCheck.rows[0].consented_at : null,
    });
  } catch (err) {
    secureLog("Biometric status error", {
      operationStatus: "error",
      userId: req.query?.userId || req.user?.id,
    });
    res.status(500).json({ error: "Server error checking biometric status." });
  }
});

module.exports = router;