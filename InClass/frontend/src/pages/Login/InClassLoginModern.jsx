import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import * as faceapi from "face-api.js";

import { useTheme } from "../../contexts/ThemeContext";
import apiClient from "../../utils/apiClient";
import useDarkMode from "../../hooks/useDarkMode";
import { useAuth } from "../../hooks/useAuth";
import { saveOnboardingSession } from "../../utils/onboardingSession";
import LivenessCamera from "../../components/biometrics/LivenessCamera";
import { getDeviceToken, saveDeviceToken } from "../../utils/deviceToken";
import fav from "../../assets/favicon.jpg";

import styles from "./InClassLoginModern.module.css";

// Decorative classroom for the phone header: lit seats = present, amber = late
const HERO_SEATS = Array.from({ length: 30 }, (_, index) => {
  if (index === 13) return "late";
  return [0, 1, 3, 4, 5, 7, 8, 10, 11, 12, 14, 16, 17, 18, 20, 21, 23, 24, 25, 27, 28].includes(index)
    ? "on"
    : "off";
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const InClassLoginModern = () => {
  useDarkMode();

  const { isDarkMode, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const { login } = useAuth();
  const [searchParams] = useSearchParams();

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const modelsLoadedRef = useRef(false);
  const detectionRunningRef = useRef(false);

  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  const [validationErrors, setValidationErrors] = useState(
    /** @type {any} */({}),
  );
  const [serverError, setServerError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  const [showFaceCapture, setShowFaceCapture] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [capturingFace, setCapturingFace] = useState(false);
  const [faceDetected, setFaceDetected] = useState(false);
  const [faceError, setFaceError] = useState("");

  // Live-face check (head turns). Set when the server sends a challenge;
  // the key remounts the camera for every new attempt.
  const [liveChallenge, setLiveChallenge] = useState(null);
  const [liveKey, setLiveKey] = useState(0);
  const [liveBusy, setLiveBusy] = useState(false);

  // New device (faculty): 6-digit code emailed after password + face
  const [deviceCheck, setDeviceCheck] = useState(null); // { challengeToken, emailHint }
  const [deviceCode, setDeviceCode] = useState("");
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [deviceError, setDeviceError] = useState("");

  const faceStepOpen = showFaceCapture || Boolean(liveChallenge);

  useEffect(() => {
    const rememberedEmail = localStorage.getItem("rememberEmail");

    if (rememberedEmail) {
      setFormData((previous) => ({
        ...previous,
        email: rememberedEmail,
      }));

      setRememberMe(true);
    }
  }, []);

  useEffect(() => {
    if (searchParams.get("registered") === "true") {
      setSuccessMessage("Your account is ready. Sign in to continue.");
    } else if (searchParams.get("resume") === "1") {
      setSuccessMessage(
        "Sign in to finish setting up your account (email and face verification).",
      );
    } else if (searchParams.get("reset") === "1") {
      setSuccessMessage("Password changed. Sign in with your new password.");
    } else if (searchParams.get("signedOut") === "1") {
      setSuccessMessage("You were signed out. Please sign in again.");
    } else if (searchParams.get("disabled") === "1") {
      setServerError("This account has been disabled. Contact your institute.");
    }
  }, [searchParams]);

  const stopCamera = useCallback(() => {
    const stream = videoRef.current?.srcObject;

    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }

    setCameraReady(false);
    setFaceDetected(false);
  }, []);

  const closeFaceVerification = useCallback(() => {
    stopCamera();
    setShowFaceCapture(false);
    setLiveChallenge(null);
    setFaceError("");
  }, [stopCamera]);

  // Verification dialog: Escape closes it and the page behind stops scrolling
  useEffect(() => {
    if (!faceStepOpen) {
      return undefined;
    }

    const onKeyDown = (event) => {
      if (event.key === "Escape" && !capturingFace && !liveBusy) {
        closeFaceVerification();
      }
    };

    document.addEventListener("keydown", onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [faceStepOpen, capturingFace, liveBusy, closeFaceVerification]);

  useEffect(() => {
    const videoEl = videoRef.current;
    return () => {
      const stream = videoEl?.srcObject;

      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const loadFaceModels = useCallback(async () => {
    if (modelsLoadedRef.current) {
      return true;
    }

    setModelsLoading(true);

    try {
      await faceapi.nets.tinyFaceDetector.loadFromUri("/models");

      modelsLoadedRef.current = true;

      return true;
    } catch (error) {
      console.error("Failed to load face detection model:", error);

      setFaceError(
        "Face detection could not be initialized. Please try again.",
      );

      return false;
    } finally {
      setModelsLoading(false);
    }
  }, []);

  const startCamera = useCallback(async () => {
    setCameraReady(false);
    setFaceDetected(false);
    setFaceError("");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access is not supported by this browser.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: {
            ideal: 640,
          },
          height: {
            ideal: 640,
          },
        },
        audio: false,
      });

      if (!videoRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      videoRef.current.srcObject = stream;

      await videoRef.current.play();

      setCameraReady(true);
    } catch (error) {
      console.error("Camera initialization failed:", error);

      if (error.name === "NotAllowedError") {
        setFaceError(
          "Camera permission was denied. Allow camera access and try again.",
        );
      } else if (error.name === "NotFoundError") {
        setFaceError("No camera was detected on this device.");
      } else {
        setFaceError(
          error.message || "Camera could not be started. Please try again.",
        );
      }
    }
  }, []);

  useEffect(() => {
    if (!showFaceCapture) {
      return undefined;
    }

    let cancelled = false;

    const initializeVerification = async () => {
      const modelsReady = await loadFaceModels();

      if (!cancelled && modelsReady) {
        await startCamera();
      }
    };

    initializeVerification();

    return () => {
      cancelled = true;
    };
  }, [showFaceCapture, loadFaceModels, startCamera]);

  useEffect(() => {
    if (!showFaceCapture || !cameraReady || !modelsLoadedRef.current) {
      return undefined;
    }

    const detectFace = async () => {
      if (
        detectionRunningRef.current ||
        !videoRef.current ||
        videoRef.current.readyState < 2
      ) {
        return;
      }

      detectionRunningRef.current = true;

      try {
        const detection = await faceapi.detectSingleFace(
          videoRef.current,
          new faceapi.TinyFaceDetectorOptions({
            inputSize: 224,
            scoreThreshold: 0.5,
          }),
        );

        setFaceDetected(Boolean(detection));
      } catch (error) {
        console.error("Face detection failed:", error);
        setFaceDetected(false);
      } finally {
        detectionRunningRef.current = false;
      }
    };

    detectFace();

    const detectionInterval = window.setInterval(detectFace, 700);

    return () => {
      window.clearInterval(detectionInterval);
      detectionRunningRef.current = false;
    };
  }, [showFaceCapture, cameraReady]);

  const handleInputChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));

    setValidationErrors((previous) => ({
      ...previous,
      [name]: "",
    }));

    setServerError("");
    setSuccessMessage("");
  };

  const validateForm = () => {
    const errors = {};

    const normalizedEmail = formData.email.trim();

    if (!normalizedEmail) {
      errors.email = "Email address is required.";
    } else if (!EMAIL_PATTERN.test(normalizedEmail)) {
      errors.email = "Enter a valid email address.";
    }

    if (!formData.password) {
      errors.password = "Password is required.";
    } else if (formData.password.length < 6) {
      errors.password = "Password must contain at least 6 characters.";
    }

    return errors;
  };

  // Unfinished signup: save the fresh onboarding token and continue setup.
  const resumeOnboarding = (data) => {
    saveOnboardingSession({
      userId: data.userId,
      onboardingToken: data.onboardingToken,
      role: data.role,
      approvalStatus: data.approvalStatus,
      emailVerified: data.emailVerified,
    });
    navigate(`/onboard/biometrics?userId=${data.userId}`);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const errors = validateForm();

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    setLoading(true);
    setServerError("");
    setFaceError("");

    const normalizedEmail = formData.email.trim().toLowerCase();

    try {
      setFormData((previous) => ({
        ...previous,
        email: normalizedEmail,
      }));

      // Step 1: password. The server answers with what comes next: the face
      // check (with a head-turn challenge), onboarding, or approval status.
      const response = await apiClient.post(
        "/auth/login",
        { email: normalizedEmail, password: formData.password, deviceToken: getDeviceToken(normalizedEmail) },
        { validateStatus: (status) => status < 500 },
      );

      if (response.status < 400 && response.data?.token) {
        await finishSignIn(response.data);
        return;
      }

      if (handleAccountRedirect(response.data)) {
        return;
      }

      if (response.data?.requiresFaceVerification) {
        if (response.data.liveness?.challengeToken) {
          setLiveChallenge(response.data.liveness);
          setLiveKey((key) => key + 1);
        } else {
          setShowFaceCapture(true);
        }
        return;
      }

      setServerError(
        response.data?.error?.message ||
        response.data?.message ||
        "Unable to verify your credentials. Check your details and try again.",
      );
    } catch (error) {
      console.error("Credential verification failed:", error);

      const message =
        error.response?.data?.error?.message ||
        error.response?.data?.message ||
        "Unable to continue sign in. Please try again.";

      setServerError(message);
    } finally {
      setLoading(false);
    }
  };

  const captureFaceImage = () => {
    const canvas = canvasRef.current;
    const video = videoRef.current;

    if (!canvas || !video) {
      throw new Error("Camera preview is not ready.");
    }

    const targetSize = 640;

    canvas.width = targetSize;
    canvas.height = targetSize;

    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("Unable to capture camera image.");
    }

    const videoWidth = video.videoWidth;
    const videoHeight = video.videoHeight;

    const sourceSize = Math.min(videoWidth, videoHeight);
    const sourceX = (videoWidth - sourceSize) / 2;
    const sourceY = (videoHeight - sourceSize) / 2;

    context.save();

    context.translate(targetSize, 0);
    context.scale(-1, 1);

    context.drawImage(
      video,
      sourceX,
      sourceY,
      sourceSize,
      sourceSize,
      0,
      0,
      targetSize,
      targetSize,
    );

    context.restore();

    return canvas.toDataURL("image/jpeg", 0.82);
  };

  const navigateByRole = (role) => {
    switch (role) {
      case "faculty":
        navigate("/faculty/dashboard", {
          replace: true,
        });
        break;

      case "admin":
        navigate("/admin/dashboard", {
          replace: true,
        });
        break;

      default:
        navigate("/student/dashboard", {
          replace: true,
        });
    }
  };

  // Accounts that can't sign in yet go where they need to. True = handled.
  const handleAccountRedirect = (data) => {
    if (data?.code === "DEVICE_VERIFICATION_REQUIRED" && data?.deviceChallenge) {
      closeFaceVerification();
      setDeviceCheck(data.deviceChallenge);
      setDeviceCode("");
      setDeviceError("");
      return true;
    }

    if (data?.code === "ACCOUNT_PENDING_APPROVAL" || data?.code === "ACCOUNT_REJECTED") {
      closeFaceVerification();
      navigate(
        data.code === "ACCOUNT_REJECTED" ? "/pending-approval?status=rejected" : "/pending-approval",
        { replace: true },
      );
      return true;
    }

    // Signup was never finished: continue onboarding.
    if (data?.code === "REGISTRATION_INCOMPLETE" && data?.onboardingToken) {
      closeFaceVerification();
      resumeOnboarding(data);
      return true;
    }

    // Account exists but has no face (never finished, or an admin reset it):
    // enroll it again with the onboarding token the server sent.
    if (
      data?.code === "BIOMETRICS_NOT_ENROLLED" ||
      data?.biometricsRequired === true ||
      data?.error?.code === "FACE_ENROLLMENT_REQUIRED"
    ) {
      if (data?.userId && data?.onboardingToken) {
        closeFaceVerification();
        resumeOnboarding(data);
        return true;
      }
      if (data?.userId) {
        closeFaceVerification();
        localStorage.setItem("pendingUserId", String(data.userId));
        navigate(`/onboard/biometrics?userId=${data.userId}`);
        return true;
      }
    }

    return false;
  };

  const finishSignIn = async (data) => {
    const userRole = data?.role ?? data?.user?.role ?? "student";
    saveDeviceToken(formData.email, data?.deviceToken);

    localStorage.setItem("inclass_token", data.token);
    localStorage.setItem("user_role", userRole);
    if (login) {
      await login(data.token, userRole, data.user);
    }

    if (rememberMe) {
      localStorage.setItem("rememberEmail", formData.email.trim().toLowerCase());
    } else {
      localStorage.removeItem("rememberEmail");
    }

    closeFaceVerification();
    navigateByRole(userRole);
  };

  const errorMessage = (data, fallback) =>
    data?.error?.message || data?.message || fallback;

  // Step 2 (current app): head-turn frames + the challenge token
  const submitLiveFrames = async (frames) => {
    if (!liveChallenge || liveBusy) {
      return;
    }

    setLiveBusy(true);
    setFaceError("");
    setServerError("");

    try {
      const response = await apiClient.post(
        "/auth/login",
        {
          email: formData.email.trim().toLowerCase(),
          password: formData.password,
          livenessFrames: frames,
          challengeToken: liveChallenge.challengeToken,
          deviceToken: getDeviceToken(formData.email),
        },
        { validateStatus: (status) => status < 500 },
      );

      if (response.status < 400 && response.data?.token) {
        await finishSignIn(response.data);
        return;
      }

      if (handleAccountRedirect(response.data)) {
        return;
      }

      // Retry: the server sends a fresh challenge with every failed attempt
      if (response.data?.liveness?.challengeToken) {
        setLiveChallenge(response.data.liveness);
      }
      setLiveKey((key) => key + 1);
      setFaceError(errorMessage(response.data, "Identity verification failed. Please try again."));
    } catch (error) {
      console.error("Live face check failed:", error);
      setLiveKey((key) => key + 1);
      setFaceError(
        errorMessage(error.response?.data, "Face check is unavailable. Try again in a moment."),
      );
    } finally {
      setLiveBusy(false);
    }
  };

  // Step 2 (live check turned off on the server): one photo
  const captureAndVerifyFace = async () => {
    if (!faceDetected || capturingFace) {
      return;
    }

    setCapturingFace(true);
    setFaceError("");
    setServerError("");

    try {
      const faceImage = captureFaceImage();

      const response = await apiClient.post(
        "/auth/login",
        {
          email: formData.email.trim().toLowerCase(),
          password: formData.password,
          faceImage,
          deviceToken: getDeviceToken(formData.email),
        },
        { validateStatus: (status) => status < 500 },
      );

      if (response.status < 400 && response.data?.token) {
        await finishSignIn(response.data);
        return;
      }

      if (handleAccountRedirect(response.data)) {
        return;
      }

      // The server now wants the live check (e.g. it was just switched on)
      if (response.data?.liveness?.challengeToken) {
        stopCamera();
        setShowFaceCapture(false);
        setLiveChallenge(response.data.liveness);
        setLiveKey((key) => key + 1);
      }

      setFaceError(errorMessage(response.data, "Identity verification failed. Please try again."));
    } catch (error) {
      console.error("Face verification failed:", error);
      setFaceError(
        errorMessage(error.response?.data, error.message || "Identity verification failed. Please try again."),
      );
    } finally {
      setCapturingFace(false);
    }
  };

  const submitDeviceCode = async (event) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(deviceCode)) {
      setDeviceError("Enter the 6-digit code from the email.");
      return;
    }
    setDeviceBusy(true);
    setDeviceError("");
    try {
      const { data } = await apiClient.post("/auth/login/verify-device", {
        challengeToken: deviceCheck.challengeToken,
        code: deviceCode,
      });
      await finishSignIn(data);
    } catch (error) {
      const code = error.response?.data?.code;
      setDeviceError(errorMessage(error.response?.data, "That code didn't work."));
      if (code === "DEVICE_CHALLENGE_EXPIRED") {
        setDeviceCheck(null);
        setServerError(errorMessage(error.response?.data, "Sign in again to get a new code."));
      }
    } finally {
      setDeviceBusy(false);
    }
  };

  const verificationStatus = modelsLoading
    ? "Preparing verification"
    : !cameraReady
      ? "Connecting to camera"
      : faceDetected
        ? "Face detected"
        : "Position your face in the frame";

  return (
    <div className={`${styles.loginPage} ${isDarkMode ? styles.dark : ""}`}>
      {/* Discreet floating theme toggle - no navbar! */}
      <button
        type="button"
        className={styles.themeToggleFloating}
        onClick={toggleTheme}
        aria-label={
          isDarkMode ? "Switch to light mode" : "Switch to dark mode"
        }
        title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
      >
        <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} aria-hidden="true" />
      </button>

      {/* Phone header (hidden on larger screens) */}
      <header className={styles.hero}>
        <button
          type="button"
          className={styles.heroBrand}
          onClick={() => navigate("/")}
          aria-label="InClass Home"
        >
          <img src={fav} alt="" className={styles.heroLogo} />
          <span>InClass</span>
        </button>

        <p className={styles.heroTitle}>
          No proxy.
          <br />
          <span>Just presence.</span>
        </p>

        <div className={styles.heroSeats} aria-hidden="true">
          {HERO_SEATS.map((state, index) => (
            <span
              key={index}
              className={`${styles.seat} ${state === "on"
                ? styles.seatOn
                : state === "late"
                  ? styles.seatLate
                  : ""
                }`}
              style={{ "--d": `${(index % 9) * 0.35}s` }}
            />
          ))}
        </div>
      </header>

      <div className={styles.loginWrapper}>
        <div className={styles.authCard}>
          <div className={styles.brandHeader}>
            <button
              type="button"
              className={styles.brandLogoBtn}
              onClick={() => navigate("/")}
              aria-label="InClass Home"
            >
              <span className={styles.brandWordmark}>
                InClass<span className={styles.brandDot}>.</span>
              </span>
            </button>
            <h1 className={styles.cardTitle}>Sign in to your account</h1>
            <p className={styles.cardSubtitle}>
              Enter your academic email and password to continue.
            </p>
            <ol className={styles.steps} aria-label="Sign-in steps">
              <li
                className={`${styles.step} ${faceStepOpen ? "" : styles.stepActive
                  }`}
                aria-current={faceStepOpen ? undefined : "step"}
              >
                <span>1</span> Password
              </li>
              <li
                className={`${styles.step} ${faceStepOpen ? styles.stepActive : ""
                  }`}
                aria-current={faceStepOpen ? "step" : undefined}
              >
                <span>2</span> Face check
              </li>
            </ol>
          </div>

          {serverError && (
            <div className={styles.alert} role="alert">
              <i className="bx bx-error-circle" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}

          {successMessage && (
            <div className={styles.successAlert} role="status">
              <i className="bx bx-check-circle" aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
          )}

          {deviceCheck ? (
            <form onSubmit={submitDeviceCode} className={styles.form} noValidate>
              <div className={styles.deviceNote}>
                <i className="bx bx-envelope" aria-hidden="true" />
                <span>
                  <strong>New device.</strong> We emailed a 6-digit code to {deviceCheck.emailHint}. It's valid for
                  10 minutes.
                </span>
              </div>
              {deviceError && (
                <div className={styles.alert} role="alert">
                  <i className="bx bx-error-circle" aria-hidden="true" />
                  <span>{deviceError}</span>
                </div>
              )}
              <div className={styles.formGroup}>
                <label htmlFor="device-code" className={styles.label}>
                  6-digit code
                </label>
                <div className={styles.inputWrapper}>
                  <i className="bx bx-key" aria-hidden="true" />
                  <input
                    id="device-code"
                    className={styles.codeInput}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={deviceCode}
                    onChange={(e) => setDeviceCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    autoFocus
                  />
                </div>
              </div>
              <button type="submit" className={styles.submitButton} disabled={deviceBusy || deviceCode.length !== 6}>
                <span>{deviceBusy ? "Checking…" : "Verify and sign in"}</span>
              </button>
              <button
                type="button"
                className={styles.linkButton}
                onClick={() => {
                  setDeviceCheck(null);
                  setDeviceError("");
                }}
              >
                Back to sign in
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className={styles.form} noValidate>
              <div className={styles.formGroup}>
                <label htmlFor="email" className={styles.label}>
                  Email address
                </label>
                <div
                  className={`${styles.inputWrapper} ${validationErrors.email ? styles.inputWrapperError : ""
                    }`}
                >
                  <i className="bx bx-envelope" aria-hidden="true" />
                  <input
                    id="email"
                    type="email"
                    name="email"
                    placeholder="name@university.edu"
                    value={formData.email}
                    onChange={handleInputChange}
                    disabled={loading}
                    autoComplete="email"
                    inputMode="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-invalid={Boolean(validationErrors.email)}
                    aria-describedby={
                      validationErrors.email ? "email-error" : undefined
                    }
                  />
                </div>
                {validationErrors.email && (
                  <span id="email-error" className={styles.errorText}>
                    {validationErrors.email}
                  </span>
                )}
              </div>

              <div className={styles.formGroup}>
                <div className={styles.labelRow}>
                  <label htmlFor="password" className={styles.label}>
                    Password
                  </label>
                  <button
                    type="button"
                    className={styles.forgotLink}
                    onClick={() => navigate("/forgot")}
                  >
                    Forgot password?
                  </button>
                </div>
                <div
                  className={`${styles.inputWrapper} ${validationErrors.password ? styles.inputWrapperError : ""
                    }`}
                >
                  <i className="bx bx-lock-alt" aria-hidden="true" />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    name="password"
                    placeholder="Enter your password"
                    value={formData.password}
                    onChange={handleInputChange}
                    disabled={loading}
                    autoComplete="current-password"
                    aria-invalid={Boolean(validationErrors.password)}
                    aria-describedby={
                      validationErrors.password ? "password-error" : undefined
                    }
                  />
                  <button
                    type="button"
                    className={styles.passwordToggle}
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    disabled={loading}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {validationErrors.password && (
                  <span id="password-error" className={styles.errorText}>
                    {validationErrors.password}
                  </span>
                )}
              </div>

              <div className={styles.rememberRow}>
                <label className={styles.rememberLabel}>
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(event) => setRememberMe(event.target.checked)}
                    disabled={loading}
                  />
                  <span className={styles.customCheckbox}>
                    <i className="bx bx-check" aria-hidden="true" />
                  </span>
                  <span>Save login info</span>
                </label>
              </div>

              <button
                type="submit"
                className={styles.submitButton}
                disabled={loading || faceStepOpen}
              >
                {loading ? (
                  <>
                    <span className={styles.spinner} />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Log in</span>
                    <i className="bx bx-right-arrow-alt" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>
          )}

          <div className={styles.securityBadge}>
            <i className="bx bx-shield-quarter" aria-hidden="true" />
            <span>Protected by 2-step biometric face verification</span>
          </div>
        </div>

        {/* Instagram / Meta style switch card */}
        <div className={styles.subCard}>
          <span>Don't have an account? </span>
          <button
            type="button"
            className={styles.switchLink}
            onClick={() => navigate("/register")}
            disabled={loading}
          >
            Sign up
          </button>
        </div>

        <footer className={styles.footer}>
          <nav className={styles.footerLinks} aria-label="Site links">
            <button type="button" onClick={() => navigate("/about")}>About</button>
            <button type="button" onClick={() => navigate("/features")}>Features</button>
            <button type="button" onClick={() => navigate("/privacy")}>Privacy</button>
            <button type="button" onClick={() => navigate("/terms")}>Terms</button>
            <button type="button" onClick={() => navigate("/contact")}>Contact</button>
          </nav>
          <p className={styles.copyright}>
            © {new Date().getFullYear()} Siddharth Pulugujja · InClass
          </p>
        </footer>
      </div>

      {liveChallenge && (
        <div
          className={styles.modalOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="live-verification-title"
        >
          <div className={`${styles.modalContent} ${styles.liveModal}`}>
            <div className={styles.modalHeader}>
              <div>
                <span className={styles.modalEyebrow}>IDENTITY CHECK</span>
                <h2 id="live-verification-title">Verify it's you</h2>
                <p>A quick live check so nobody can sign in with your photo.</p>
              </div>

              <button
                type="button"
                className={styles.modalClose}
                onClick={closeFaceVerification}
                disabled={liveBusy}
                aria-label="Close face verification"
              >
                <i className="bx bx-x" aria-hidden="true" />
              </button>
            </div>

            {faceError && (
              <div className={styles.faceError} role="alert">
                <i className="bx bx-error-circle" aria-hidden="true" />
                <span>{faceError}</span>
              </div>
            )}

            <LivenessCamera
              key={liveKey}
              steps={liveChallenge.steps}
              busy={liveBusy}
              statusMessage={liveBusy ? "Verifying it's really you" : ""}
              onComplete={submitLiveFrames}
              onCancel={closeFaceVerification}
            />

            <p className={styles.privacyText}>
              <i className="bx bx-shield-quarter" aria-hidden="true" />
              Your camera images are used only for this check and are not stored.
            </p>
          </div>
        </div>
      )}

      {showFaceCapture && (
        <div
          className={styles.modalOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="face-verification-title"
        >
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <div>
                <span className={styles.modalEyebrow}>IDENTITY CHECK</span>

                <h2 id="face-verification-title">Verify your identity</h2>

                <p>Position your face clearly inside the frame.</p>
              </div>

              <button
                type="button"
                className={styles.modalClose}
                onClick={closeFaceVerification}
                disabled={capturingFace}
                aria-label="Close face verification"
              >
                <i className="bx bx-x" aria-hidden="true" />
              </button>
            </div>

            <div className={styles.cameraArea}>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={styles.videoPreview}
              />

              <div className={styles.cameraShade} />

              <div
                className={`${styles.faceFrame} ${faceDetected ? styles.faceFrameDetected : ""
                  }`}
              >
                <span
                  className={`${styles.frameCorner} ${styles.frameTopLeft}`}
                />
                <span
                  className={`${styles.frameCorner} ${styles.frameTopRight}`}
                />
                <span
                  className={`${styles.frameCorner} ${styles.frameBottomLeft}`}
                />
                <span
                  className={`${styles.frameCorner} ${styles.frameBottomRight}`}
                />
              </div>

              {cameraReady && (
                <div className={styles.liveIndicator}>
                  <span />
                  LIVE
                </div>
              )}

              {modelsLoading && (
                <div className={styles.cameraLoader}>
                  <span className={styles.largeSpinner} />
                  <span>Preparing secure verification</span>
                </div>
              )}

              <canvas ref={canvasRef} className={styles.hiddenCanvas} />
            </div>

            <div
              role="status"
              aria-live="polite"
              className={`${styles.detectionStatus} ${faceDetected ? styles.detectionSuccess : ""
                }`}
            >
              <span className={styles.detectionIcon}>
                <i className={`bx ${faceDetected ? "bx-check" : "bx-scan"}`} aria-hidden="true" />
              </span>

              <div>
                <strong>{verificationStatus}</strong>

                <span>
                  {faceDetected
                    ? "You're ready to continue."
                    : "Keep your face visible and look directly at the camera."}
                </span>
              </div>
            </div>

            {faceError && (
              <div className={styles.faceError} role="alert">
                <i className="bx bx-error-circle" aria-hidden="true" />
                <span>{faceError}</span>
              </div>
            )}

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.cancelButton}
                onClick={closeFaceVerification}
                disabled={capturingFace}
              >
                Cancel
              </button>

              <button
                type="button"
                className={styles.verifyButton}
                onClick={captureAndVerifyFace}
                disabled={capturingFace || !faceDetected || !cameraReady}
              >
                {capturingFace ? (
                  <>
                    <span className={styles.spinner} />
                    <span>Verifying identity</span>
                  </>
                ) : (
                  <>
                    <i className="bx bx-scan" aria-hidden="true" />
                    <span>Verify identity</span>
                  </>
                )}
              </button>
            </div>

            <p className={styles.privacyText}>
              <i className="bx bx-shield-quarter" aria-hidden="true" />
              Your camera image is used only for identity verification.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default InClassLoginModern;