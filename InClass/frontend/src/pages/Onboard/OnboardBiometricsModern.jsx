import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import * as faceapi from "face-api.js";

import apiClient from "../../utils/apiClient";
import useDarkMode from "../../hooks/useDarkMode";
import { useTheme } from "../../contexts/ThemeContext";
import { registerFace } from "../../services/biometricsApi";
import {
  clearOnboardingSession,
  loadOnboardingSession,
  updateOnboardingSession,
} from "../../utils/onboardingSession";
import fav from "../../assets/favicon.jpg";

import styles from "./OnboardBiometricsModern.module.css";

const FACE_POSES = ["front", "left", "right", "up"];

const POSE_CONFIG = {
  front: {
    label: "Front",
    instruction: "Look straight ahead",
    description: "Keep your head centered and look directly at the camera.",
    icon: "bx-user",
  },
  left: {
    label: "Left",
    instruction: "Turn slightly to your left",
    description: "Slowly turn your face to the left while staying in frame.",
    icon: "bx-left-arrow-alt",
  },
  right: {
    label: "Right",
    instruction: "Turn slightly to your right",
    description: "Slowly turn your face to the right while staying in frame.",
    icon: "bx-right-arrow-alt",
  },
  up: {
    label: "Up",
    instruction: "Tilt your face upward",
    description: "Gently raise your chin while keeping your face visible.",
    icon: "bx-up-arrow-alt",
  },
};

// Photos are sent at most this size: plenty for face recognition, and ~10x
// smaller than a full camera frame (much faster upload + processing).
const CAPTURE_MAX_SIDE = 640;
const CAPTURE_QUALITY = 0.85;

const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

const STEP_META = [
  { id: "consent", label: "Consent" },
  { id: "otp", label: "Email verification" },
  { id: "face", label: "Face enrollment" },
  { id: "complete", label: "Setup complete" },
];

const OnboardBiometricsModern = () => {
  useDarkMode();
  const { isDarkMode, toggleTheme } = useTheme();

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [userId, setUserId] = useState(null);
  const [session, setSession] = useState(null);
  const [step, setStep] = useState("consent");
  const [enrollStatus, setEnrollStatus] = useState("");
  const [completion, setCompletion] = useState(null); // { nextStep, approvalStatus }

  const [consentChecked, setConsentChecked] = useState(false);

  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [capturedImages, setCapturedImages] = useState([]);
  const [faceDetected, setFaceDetected] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [modelsReady, setModelsReady] = useState(false);
  const [isEnrolling, setIsEnrolling] = useState(false);

  const [errorMessage, setErrorMessage] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const detectionRunningRef = useRef(false);
  const modelsLoadedRef = useRef(false);

  const currentPoseIndex = Math.min(
    capturedImages.length,
    FACE_POSES.length - 1,
  );

  const currentPose = FACE_POSES[currentPoseIndex];
  const currentPoseConfig = POSE_CONFIG[currentPose];

  const allPosesCaptured = capturedImages.length >= FACE_POSES.length;
  const stepIndex = Math.max(
    0,
    STEP_META.findIndex((item) => item.id === step),
  );

  // The signup in progress must belong to this tab (onboarding token from
  // register / login). Without it, sign in again to continue.
  useEffect(() => {
    const saved = loadOnboardingSession();
    const userIdFromParams = searchParams.get("userId");

    if (!saved || (userIdFromParams && String(userIdFromParams) !== String(saved.userId))) {
      navigate("/login?resume=1", { replace: true });
      return;
    }

    setSession(saved);
    setUserId(saved.userId);
  }, [searchParams, navigate]);

  useEffect(() => {
    if (resendCooldown <= 0) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setResendCooldown((previous) => {
        if (previous <= 1) {
          window.clearInterval(timer);
          return 0;
        }

        return previous - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (step !== "face") {
      return undefined;
    }

    let cancelled = false;

    const prepareFaceEnrollment = async () => {
      setErrorMessage(null);

      try {
        if (!modelsLoadedRef.current) {
          await faceapi.nets.tinyFaceDetector.loadFromUri("/models");
          modelsLoadedRef.current = true;
        }

        if (!cancelled) {
          setModelsReady(true);
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 720 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;

          await videoRef.current.play();

          if (!cancelled) {
            setCameraReady(true);
          }
        }
      } catch (error) {
        console.error("Face enrollment preparation error:", error);

        if (!cancelled) {
          setCameraReady(false);
          setFaceDetected(false);

          if (
            error?.name === "NotAllowedError" ||
            error?.name === "PermissionDeniedError"
          ) {
            setErrorMessage(
              "Camera permission was denied. Allow camera access and try again.",
            );
          } else {
            setErrorMessage(
              "Unable to start biometric capture. Check your camera and try again.",
            );
          }
        }
      }
    };

    prepareFaceEnrollment();

    return () => {
      cancelled = true;
      detectionRunningRef.current = false;

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      setCameraReady(false);
      setFaceDetected(false);
    };
  }, [step]);

  useEffect(() => {
    if (step !== "face" || !cameraReady || !modelsReady || allPosesCaptured) {
      return undefined;
    }

    const detectionInterval = window.setInterval(async () => {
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
            scoreThreshold: 0.35,
          }),
        );

        setFaceDetected(Boolean(detection));
      } catch (error) {
        console.error("Face detection error:", error);
        setFaceDetected(false);
      } finally {
        detectionRunningRef.current = false;
      }
    }, 450);

    return () => {
      window.clearInterval(detectionInterval);
      detectionRunningRef.current = false;
    };
  }, [step, cameraReady, modelsReady, allPosesCaptured]);

  const clearMessages = () => {
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    setCameraReady(false);
    setFaceDetected(false);
  };

  const handleSendOtp = async () => {
    if (!userId) {
      setErrorMessage("User ID was not found. Please restart registration.");
      return;
    }

    if (sendingOtp || resendCooldown > 0) {
      return;
    }

    clearMessages();
    setSendingOtp(true);

    try {
      const response = await apiClient.post("/auth/send-otp", {
        userId,
        onboardingToken: session?.token,
      });

      const deliveryAddress =
        response.data?.maskedEmail ||
        response.data?.email ||
        "your college email";

      setOtpSent(true);
      setResendCooldown(60);
      setSuccessMessage(`OTP sent to ${deliveryAddress}.`);
    } catch (error) {
      console.error("Send OTP error:", error);

      if (error.response?.status === 404) {
        // Unfinished signups are removed after 24 hours.
        clearOnboardingSession();
        setErrorMessage("This signup has expired. Please register again.");
        window.setTimeout(() => navigate("/register", { replace: true }), 2500);
        return;
      }

      setErrorMessage(
        error.response?.data?.message ||
        "Failed to send the OTP. Please try again.",
      );
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!/^\d{4,8}$/.test(otpCode)) {
      setErrorMessage("Enter a valid OTP code.");
      return;
    }

    if (!userId) {
      setErrorMessage("User ID was not found. Please restart registration.");
      return;
    }

    clearMessages();
    setVerifyingOtp(true);

    try {
      await apiClient.post("/auth/verify-otp", {
        userId,
        otp: otpCode,
        onboardingToken: session?.token,
      });

      setSession(updateOnboardingSession({ emailVerified: true }));
      setSuccessMessage("Email verified.");

      window.setTimeout(() => {
        clearMessages();
        setCapturedImages([]);
        setStep("face");
      }, 700);
    } catch (error) {
      console.error("Verify OTP error:", error);

      setOtpCode("");

      setErrorMessage(
        error.response?.data?.message ||
        "The OTP is invalid or expired. Please try again.",
      );
    } finally {
      setVerifyingOtp(false);
    }
  };

  const captureFaceImage = async () => {
    if (
      !faceDetected ||
      !videoRef.current ||
      !canvasRef.current ||
      allPosesCaptured ||
      isEnrolling
    ) {
      return;
    }

    clearMessages();
    setIsEnrolling(true);

    try {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const context = canvas.getContext("2d");

      if (!context || !video.videoWidth || !video.videoHeight) {
        throw new Error("Camera frame is not ready.");
      }

      const scale = Math.min(
        1,
        CAPTURE_MAX_SIDE / Math.max(video.videoWidth, video.videoHeight),
      );
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);

      context.save();
      context.scale(-1, 1);
      context.drawImage(video, -canvas.width, 0, canvas.width, canvas.height);
      context.restore();

      const imageDataUrl = canvas.toDataURL("image/jpeg", CAPTURE_QUALITY);

      setCapturedImages((previous) => [...previous, imageDataUrl]);

      setFaceDetected(false);
    } catch (error) {
      console.error("Capture error:", error);

      setErrorMessage(
        error.message || "Unable to capture your face. Please try again.",
      );
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleRetakePose = (index) => {
    if (isEnrolling) {
      return;
    }

    clearMessages();

    setCapturedImages((previous) =>
      previous.filter((_, imageIndex) => imageIndex !== index),
    );
  };

  const finishOnboarding = (data) => {
    stopCamera();
    setCompletion({
      nextStep: data?.nextStep || "login",
      approvalStatus: data?.approvalStatus || session?.approvalStatus || null,
    });
    setStep("complete");
  };

  const handleEnrollFace = async () => {
    if (!userId || !session?.token || capturedImages.length !== FACE_POSES.length) {
      setErrorMessage("Complete all four face captures before enrolling.");
      return;
    }

    clearMessages();
    setIsEnrolling(true);
    setEnrollStatus("Checking your photos…");

    const slowTimer = window.setTimeout(
      () => setEnrollStatus("Still working. This can take up to a minute, please keep this page open."),
      12000,
    );

    // A slow server can time out while it still finishes the job. The server
    // treats a retry as "finish if the face is already stored", so retry a
    // couple of times automatically before showing an error.
    const MAX_ATTEMPTS = 3;

    try {
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
        try {
          const data = await registerFace({
            userId,
            onboardingToken: session.token,
            images: capturedImages,
          });
          finishOnboarding(data);
          return;
        } catch (error) {
          const status = error.response?.status;
          const data = error.response?.data || {};
          const code = data.code;

          if (code === "REGISTRATION_ALREADY_COMPLETE") {
            finishOnboarding(data);
            return;
          }

          if (code === "ONBOARDING_SESSION_EXPIRED" || code === "SIGNUP_NOT_FOUND") {
            clearOnboardingSession();
            setErrorMessage(data.message);
            await wait(2500);
            navigate(code === "SIGNUP_NOT_FOUND" ? "/register" : "/login?resume=1", {
              replace: true,
            });
            return;
          }

          if (code === "EMAIL_NOT_VERIFIED") {
            setSession(updateOnboardingSession({ emailVerified: false }));
            stopCamera();
            setStep("otp");
            setErrorMessage(data.message);
            return;
          }

          const retryable =
            !error.response || // network drop / browser timeout
            status === 502 ||
            status === 503 ||
            status === 504 ||
            code === "ENROLL_STILL_PROCESSING";

          if (retryable && attempt < MAX_ATTEMPTS) {
            setEnrollStatus("Almost there. Finishing up…");
            await wait(4000);
            continue;
          }

          setErrorMessage(
            data.message ||
            data.error?.message ||
            (retryable
              ? "The server is taking too long. Please tap Complete enrollment again."
              : "We couldn't use these photos. Retake them in good light and try again."),
          );
          return;
        }
      }
    } finally {
      window.clearTimeout(slowTimer);
      setEnrollStatus("");
      setIsEnrolling(false);
    }
  };

  const handleContinueToLogin = () => {
    stopCamera();

    localStorage.removeItem("inclass_token");
    localStorage.removeItem("inclass_user");
    localStorage.removeItem("inclass_role");
    clearOnboardingSession();

    if (completion?.nextStep === "pending_approval") {
      navigate("/pending-approval", { replace: true });
      return;
    }

    navigate("/login?registered=true", { replace: true });
  };

  const renderAlert = () => {
    if (errorMessage) {
      return (
        <div className={styles.errorAlert} role="alert">
          <i className="bx bx-error-circle" />
          <span>{errorMessage}</span>
        </div>
      );
    }

    if (successMessage) {
      return (
        <div className={styles.successAlert} role="status">
          <i className="bx bx-check-circle" />
          <span>{successMessage}</span>
        </div>
      );
    }

    return null;
  };

  const renderProgress = () => (
    <ol className={styles.progressList} aria-label="Enrollment progress">
      {STEP_META.map((item, index) => {
        const complete = index < stepIndex || step === "complete";
        const active = index === stepIndex && step !== "complete";

        return (
          <li
            key={item.id}
            className={`${styles.progressItem} ${active ? styles.progressItemActive : ""
              } ${complete ? styles.progressItemDone : ""}`}
            aria-current={active ? "step" : undefined}
          >
            <span className={styles.progressIndicator}>
              {complete ? (
                <i className="bx bx-check" aria-hidden="true" />
              ) : (
                index + 1
              )}
            </span>
            <span>{item.label}</span>
          </li>
        );
      })}
    </ol>
  );

  return (
    <div className={`${styles.page} ${isDarkMode ? styles.dark : ""}`}>
      <button
        type="button"
        className={styles.themeToggle}
        onClick={toggleTheme}
        aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
        title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
      >
        <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} aria-hidden="true" />
      </button>

      <div className={styles.workspace}>
        <header className={styles.mobileHero}>
          <span className={styles.mobileBrand}>
            <img src={fav} alt="" className={styles.brandLogo} />
            InClass
          </span>

          <ol className={styles.mobileSteps} aria-hidden="true">
            {STEP_META.map((item, index) => (
              <li
                key={item.id}
                className={
                  index < stepIndex || step === "complete"
                    ? styles.barDone
                    : index === stepIndex
                      ? styles.barActive
                      : ""
                }
              />
            ))}
          </ol>

          <p className={styles.mobileKicker}>
            {step === "complete" ? (
              <strong>All set</strong>
            ) : (
              <>
                <strong>
                  Step {stepIndex + 1} of {STEP_META.length - 1}
                </strong>{" "}
                · {STEP_META[stepIndex].label}
              </>
            )}
          </p>
        </header>

        <aside className={styles.sidebar}>
          <span className={styles.brand}>
            <img src={fav} alt="" className={styles.brandLogo} />
            InClass
          </span>

          <div className={styles.sidebarHeading}>
            <span className={styles.eyebrow}>Secure enrollment</span>
            <h1>Biometric identity</h1>
            <p>
              Complete identity verification to enable secure attendance and
              account protection.
            </p>
          </div>

          {renderProgress()}

          <div className={styles.securityNote}>
            <div className={styles.securityIcon}>
              <i className="bx bx-shield-quarter" aria-hidden="true" />
            </div>

            <div>
              <strong>Privacy protected</strong>
              <p>
                Face data is processed for identity verification and stored as
                a biometric representation.
              </p>
            </div>
          </div>
        </aside>

        <section className={styles.enrollmentPanel}>
          {step === "consent" && (
            <div className={styles.stepContent}>
              <div className={styles.panelHeader}>
                <span className={styles.sectionLabel}>Before you begin</span>
                <h2>Secure your InClass identity</h2>
                <p>
                  Face recognition helps verify that attendance and protected
                  account actions are performed by you.
                </p>
              </div>

              {renderAlert()}

              <div className={styles.consentCard}>
                <div className={styles.consentHeader}>
                  <div className={styles.documentIcon}>
                    <i className="bx bx-file" aria-hidden="true" />
                  </div>

                  <div>
                    <h3>Biometric data agreement</h3>
                    <p>Review how your biometric information is used.</p>
                  </div>
                </div>

                <div className={styles.privacyGrid}>
                  <div className={styles.privacyItem}>
                    <i className="bx bx-fingerprint" aria-hidden="true" />
                    <div>
                      <strong>Biometric processing</strong>
                      <span>
                        Face captures are used to create a biometric
                        representation.
                      </span>
                    </div>
                  </div>

                  <div className={styles.privacyItem}>
                    <i className="bx bx-lock-alt" aria-hidden="true" />
                    <div>
                      <strong>Protected storage</strong>
                      <span>
                        Biometric identity data is protected and restricted to
                        authentication use.
                      </span>
                    </div>
                  </div>

                  <div className={styles.privacyItem}>
                    <i className="bx bx-user-check" aria-hidden="true" />
                    <div>
                      <strong>Identity verification</strong>
                      <span>
                        Used to verify your identity during secure InClass
                        actions.
                      </span>
                    </div>
                  </div>

                  <div className={styles.privacyItem}>
                    <i className="bx bx-block" aria-hidden="true" />
                    <div>
                      <strong>No third-party sharing</strong>
                      <span>
                        Biometric data is not shared for advertising or
                        unrelated services.
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <label className={styles.consentCheckbox}>
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(event) => setConsentChecked(event.target.checked)}
                />

                <span className={styles.customCheckbox}>
                  <i className="bx bx-check" aria-hidden="true" />
                </span>

                <span>
                  I consent to biometric data processing for identity
                  verification and attendance security.
                </span>
              </label>

              <div className={styles.panelActions}>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={!consentChecked}
                  onClick={() => {
                    clearMessages();
                    setCapturedImages([]);
                    setStep(session?.emailVerified ? "face" : "otp");
                  }}
                >
                  Continue
                  <i className="bx bx-right-arrow-alt" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {step === "otp" && (
            <div className={styles.stepContent}>
              <div className={styles.panelHeader}>
                <span className={styles.sectionLabel}>
                  Identity verification
                </span>
                <h2>Verify your college email</h2>
                <p>
                  Confirm your identity before biometric enrollment. We will
                  send a one-time verification code to your registered email.
                </p>
              </div>

              {renderAlert()}

              <div className={styles.verificationCard}>
                <div className={styles.mailVisual}>
                  <i className="bx bx-envelope" aria-hidden="true" />
                </div>

                {!otpSent ? (
                  <>
                    <h3>Ready to verify?</h3>
                    <p>
                      Request a secure verification code to continue with face
                      enrollment.
                    </p>

                    <button
                      type="button"
                      className={styles.otpRequestButton}
                      onClick={handleSendOtp}
                      disabled={sendingOtp}
                    >
                      {sendingOtp ? (
                        <>
                          <span className={styles.spinner} />
                          Sending code
                        </>
                      ) : (
                        <>
                          <i className="bx bx-send" aria-hidden="true" />
                          Send verification code
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <>
                    <h3>Enter verification code</h3>
                    <p>Enter the code sent to your registered college email.</p>

                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      aria-label="Verification code"
                      maxLength={8}
                      value={otpCode}
                      className={styles.otpInput}
                      placeholder="000000"
                      disabled={verifyingOtp}
                      onChange={(event) =>
                        setOtpCode(event.target.value.replace(/\D/g, ""))
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && otpCode && !verifyingOtp) {
                          handleVerifyOtp();
                        }
                      }}
                    />

                    <div className={styles.resendRow}>
                      <span>Didn't receive the code?</span>

                      <button
                        type="button"
                        onClick={handleSendOtp}
                        disabled={sendingOtp || resendCooldown > 0}
                      >
                        {resendCooldown > 0
                          ? `Resend in ${resendCooldown}s`
                          : "Resend code"}
                      </button>
                    </div>
                  </>
                )}
              </div>

              <div className={styles.panelActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => {
                    clearMessages();
                    setStep("consent");
                  }}
                >
                  <i className="bx bx-left-arrow-alt" aria-hidden="true" />
                  Back
                </button>

                {otpSent && (
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={handleVerifyOtp}
                    disabled={!otpCode || verifyingOtp}
                  >
                    {verifyingOtp ? (
                      <>
                        <span className={styles.spinner} />
                        Verifying
                      </>
                    ) : (
                      <>
                        Verify identity
                        <i className="bx bx-right-arrow-alt" aria-hidden="true" />
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}

          {step === "face" && (
            <div className={styles.faceStep}>
              <div className={styles.faceHeader}>
                <div>
                  <span className={styles.sectionLabel}>Biometric capture</span>
                  <h2>Enroll your face</h2>
                </div>

                <div className={styles.captureCount} aria-live="polite">
                  <strong>{capturedImages.length}</strong>
                  <span>/ {FACE_POSES.length}</span>
                </div>
              </div>

              {renderAlert()}

              {isEnrolling && enrollStatus && (
                <div className={styles.successAlert} role="status" aria-live="polite">
                  <span className={styles.spinner} />
                  <span>{enrollStatus}</span>
                </div>
              )}

              <div className={styles.cameraWorkspace}>
                <div className={styles.cameraPanel}>
                  <div className={styles.cameraViewport}>
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className={styles.video}
                    />

                    <canvas ref={canvasRef} className={styles.hiddenCanvas} />

                    <div className={styles.cameraShade} />

                    <div
                      className={`${styles.faceGuide} ${faceDetected
                        ? styles.faceGuideDetected
                        : styles.faceGuideWaiting
                        }`}
                    >
                      <span className={styles.guideTopLeft} />
                      <span className={styles.guideTopRight} />
                      <span className={styles.guideBottomLeft} />
                      <span className={styles.guideBottomRight} />
                    </div>

                    <div className={styles.cameraTopBar}>
                      <div
                        className={`${styles.detectionStatus} ${faceDetected
                          ? styles.detectedStatus
                          : styles.waitingStatus
                          }`}
                        role="status"
                      >
                        <span />
                        {faceDetected
                          ? "Face detected"
                          : cameraReady
                            ? "Position your face"
                            : "Starting camera"}
                      </div>
                    </div>

                    <div className={styles.posePrompt}>
                      <div className={styles.posePromptIcon}>
                        <i
                          className={`bx ${allPosesCaptured ? "bx-check" : currentPoseConfig.icon
                            }`}
                          aria-hidden="true"
                        />
                      </div>

                      <div>
                        <span>
                          {allPosesCaptured
                            ? "Capture complete"
                            : `Pose ${capturedImages.length + 1} of ${FACE_POSES.length}`}
                        </span>

                        <h3>
                          {allPosesCaptured
                            ? "All angles captured"
                            : currentPoseConfig.instruction}
                        </h3>
                      </div>
                    </div>

                    {!cameraReady && (
                      <div className={styles.cameraLoader}>
                        <span className={styles.largeSpinner} />
                        <p>Preparing secure camera</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className={styles.posePanel}>
                  <div className={styles.posePanelHeader}>
                    <div>
                      <span>Capture sequence</span>
                      <h3>Face positions</h3>
                    </div>

                    <i className="bx bx-face" aria-hidden="true" />
                  </div>

                  <div className={styles.poseList}>
                    {FACE_POSES.map((pose, index) => {
                      const poseConfig = POSE_CONFIG[pose];
                      const completed = index < capturedImages.length;
                      const active =
                        index === capturedImages.length && !allPosesCaptured;

                      return (
                        <div
                          key={pose}
                          className={`${styles.poseItem} ${completed ? styles.poseCompleted : ""
                            } ${active ? styles.poseActive : ""}`}
                        >
                          <div className={styles.poseNumber}>
                            {completed ? (
                              <i className="bx bx-check" aria-hidden="true" />
                            ) : (
                              index + 1
                            )}
                          </div>

                          <div className={styles.poseDetails}>
                            <strong>{poseConfig.label}</strong>
                            <span>
                              {completed
                                ? "Captured"
                                : active
                                  ? "Current position"
                                  : "Pending"}
                            </span>
                          </div>

                          {completed && (
                            <button
                              type="button"
                              className={styles.retakeButton}
                              onClick={() => handleRetakePose(index)}
                              aria-label={`Retake ${poseConfig.label} pose`}
                            >
                              <i className="bx bx-refresh" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className={styles.captureTips}>
                    <i className="bx bx-bulb" aria-hidden="true" />

                    <div>
                      <strong>Capture tips</strong>
                      <p>
                        Use even lighting, remove sunglasses, and keep your
                        entire face visible.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className={styles.faceActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => {
                    stopCamera();
                    clearMessages();
                    setStep("otp");
                  }}
                  disabled={isEnrolling}
                >
                  <i className="bx bx-left-arrow-alt" aria-hidden="true" />
                  Back
                </button>

                {!allPosesCaptured ? (
                  <button
                    type="button"
                    className={styles.captureButton}
                    onClick={captureFaceImage}
                    disabled={
                      !faceDetected || !cameraReady || !modelsReady || isEnrolling
                    }
                  >
                    {isEnrolling ? (
                      <>
                        <span className={styles.spinner} />
                        Capturing
                      </>
                    ) : (
                      <>
                        <i className="bx bx-scan" aria-hidden="true" />
                        Capture {currentPoseConfig.label.toLowerCase()} pose
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={handleEnrollFace}
                    disabled={isEnrolling}
                  >
                    {isEnrolling ? (
                      <>
                        <span className={styles.spinner} />
                        Setting up your face
                      </>
                    ) : (
                      <>
                        Complete enrollment
                        <i className="bx bx-right-arrow-alt" aria-hidden="true" />
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}

          {step === "complete" && (
            <div className={styles.completeStep}>
              <div className={styles.successVisual}>
                <div className={styles.successRing}>
                  <i className="bx bx-check" aria-hidden="true" />
                </div>
              </div>

              <span className={styles.sectionLabel}>Signup complete</span>

              <h2>Your InClass account is ready</h2>

              <p className={styles.completeDescription}>
                Your email and face are verified. From now on you sign in with
                your password and a quick face scan.
              </p>

              {completion?.nextStep === "pending_approval" && (
                <p className={styles.completeDescription}>
                  <strong>One more step:</strong> your institute must approve
                  your faculty account before you can sign in. You will be able
                  to log in as soon as it is approved.
                </p>
              )}

              <div className={styles.enrolledMethod}>
                <div className={styles.enrolledIcon}>
                  <i className="bx bx-face" aria-hidden="true" />
                </div>

                <div>
                  <span>Biometric method</span>
                  <strong>Face recognition</strong>
                </div>

                <div className={styles.enrolledBadge}>
                  <i className="bx bx-check" aria-hidden="true" />
                  Enrolled
                </div>
              </div>

              <div className={styles.enabledFeatures}>
                <div>
                  <i className="bx bx-log-in-circle" aria-hidden="true" />
                  <span>Secure account verification</span>
                </div>

                <div>
                  <i className="bx bx-calendar-check" aria-hidden="true" />
                  <span>Protected attendance marking</span>
                </div>

                <div>
                  <i className="bx bx-shield-quarter" aria-hidden="true" />
                  <span>Biometric identity protection</span>
                </div>
              </div>

              <button
                type="button"
                className={styles.completeButton}
                onClick={handleContinueToLogin}
              >
                {completion?.nextStep === "pending_approval" ? "Continue" : "Proceed to login"}
                <i className="bx bx-right-arrow-alt" aria-hidden="true" />
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default OnboardBiometricsModern;