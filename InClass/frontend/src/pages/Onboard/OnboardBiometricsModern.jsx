import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import * as faceapi from "face-api.js";

import apiClient from "../../utils/apiClient";
import Navigation from "../../components/Navigation";
import Footer from "../../components/Footer";
import useDarkMode from "../../hooks/useDarkMode";
import { registerFace } from "../../services/biometricsApi";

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

const OnboardBiometricsModern = () => {
  useDarkMode();

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [userId, setUserId] = useState(null);
  const [step, setStep] = useState("consent");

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

  useEffect(() => {
    const userIdFromParams = searchParams.get("userId");

    if (userIdFromParams) {
      setUserId(userIdFromParams);
      return;
    }

    const storedUserId =
      localStorage.getItem("pendingUserId") || localStorage.getItem("userId");

    if (storedUserId) {
      setUserId(storedUserId);
      return;
    }

    const token = localStorage.getItem("inclass_token");

    if (!token) {
      navigate("/login");
    }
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
      });

      setSuccessMessage("Identity verified successfully.");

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

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      context.save();
      context.scale(-1, 1);
      context.drawImage(video, -canvas.width, 0, canvas.width, canvas.height);
      context.restore();

      const imageDataUrl = canvas.toDataURL("image/jpeg", 0.9);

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

  const handleEnrollFace = async () => {
    if (!userId || capturedImages.length !== FACE_POSES.length) {
      setErrorMessage("Complete all four face captures before enrolling.");
      return;
    }

    clearMessages();
    setIsEnrolling(true);

    try {
      const response = await registerFace({
        userId,
        images: capturedImages,
      });

      if (!response?.success && !response?.message) {
        throw new Error("Face enrollment failed.");
      }

      stopCamera();
      setStep("complete");
    } catch (error) {
      console.error("Face enrollment error:", error);

      setErrorMessage(
        error.response?.data?.message ||
          error.message ||
          "Failed to enroll your face. Please try again.",
      );
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleContinueToLogin = () => {
    stopCamera();

    localStorage.removeItem("inclass_token");
    localStorage.removeItem("inclass_user");
    localStorage.removeItem("inclass_role");
    localStorage.removeItem("registrationData");
    localStorage.removeItem("userId");
    localStorage.removeItem("pendingUserId");

    sessionStorage.clear();

    navigate("/login?registered=true");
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

  const renderProgress = () => {
    const progressItems = [
      {
        id: "account",
        label: "Account created",
        complete: true,
        active: false,
      },
      {
        id: "verification",
        label: "Email verification",
        complete: step === "face" || step === "complete",
        active: step === "otp",
      },
      {
        id: "biometrics",
        label: "Face enrollment",
        complete: step === "complete",
        active: step === "face",
      },
      {
        id: "complete",
        label: "Setup complete",
        complete: step === "complete",
        active: step === "complete",
      },
    ];

    return (
      <div className={styles.progressList}>
        {progressItems.map((item) => (
          <div
            className={`${styles.progressItem} ${
              item.active ? styles.progressItemActive : ""
            }`}
            key={item.id}
          >
            <div
              className={`${styles.progressIndicator} ${
                item.complete ? styles.progressComplete : ""
              } ${item.active ? styles.progressActive : ""}`}
            >
              {item.complete ? <i className="bx bx-check" /> : <span />}
            </div>

            <span>{item.label}</span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className={styles.page}>
      <Navigation />

      <main className={styles.main}>
        <div className={styles.workspace}>
          <aside className={styles.sidebar}>
            <div className={styles.brandMark}>
              <i className="bx bx-scan" />
            </div>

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
                <i className="bx bx-shield-quarter" />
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
                <div className={styles.mobileStep}>
                  <span>Step 1 of 3</span>
                  <strong>Biometric consent</strong>
                </div>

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
                      <i className="bx bx-file" />
                    </div>

                    <div>
                      <h3>Biometric data agreement</h3>
                      <p>Review how your biometric information is used.</p>
                    </div>
                  </div>

                  <div className={styles.privacyGrid}>
                    <div className={styles.privacyItem}>
                      <i className="bx bx-fingerprint" />
                      <div>
                        <strong>Biometric processing</strong>
                        <span>
                          Face captures are used to create a biometric
                          representation.
                        </span>
                      </div>
                    </div>

                    <div className={styles.privacyItem}>
                      <i className="bx bx-lock-alt" />
                      <div>
                        <strong>Protected storage</strong>
                        <span>
                          Biometric identity data is protected and restricted to
                          authentication use.
                        </span>
                      </div>
                    </div>

                    <div className={styles.privacyItem}>
                      <i className="bx bx-user-check" />
                      <div>
                        <strong>Identity verification</strong>
                        <span>
                          Used to verify your identity during secure InClass
                          actions.
                        </span>
                      </div>
                    </div>

                    <div className={styles.privacyItem}>
                      <i className="bx bx-block" />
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
                    onChange={(event) =>
                      setConsentChecked(event.target.checked)
                    }
                  />

                  <span className={styles.customCheckbox}>
                    <i className="bx bx-check" />
                  </span>

                  <span>
                    I consent to biometric data processing for identity
                    verification and attendance security.
                  </span>
                </label>

                <div className={styles.panelActions}>
                  <button
                    type="button"
                    className={styles.textButton}
                    onClick={() => navigate("/student/dashboard")}
                  >
                    Skip for now
                  </button>

                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={!consentChecked}
                    onClick={() => {
                      clearMessages();
                      setStep("otp");
                    }}
                  >
                    Continue
                    <i className="bx bx-right-arrow-alt" />
                  </button>
                </div>
              </div>
            )}

            {step === "otp" && (
              <div className={styles.stepContent}>
                <div className={styles.mobileStep}>
                  <span>Step 2 of 3</span>
                  <strong>Email verification</strong>
                </div>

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
                    <i className="bx bx-envelope" />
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
                            <i className="bx bx-send" />
                            Send verification code
                          </>
                        )}
                      </button>
                    </>
                  ) : (
                    <>
                      <h3>Enter verification code</h3>
                      <p>
                        Enter the code sent to your registered college email.
                      </p>

                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={8}
                        value={otpCode}
                        className={styles.otpInput}
                        placeholder="000000"
                        disabled={verifyingOtp}
                        onChange={(event) =>
                          setOtpCode(event.target.value.replace(/\D/g, ""))
                        }
                        onKeyDown={(event) => {
                          if (
                            event.key === "Enter" &&
                            otpCode &&
                            !verifyingOtp
                          ) {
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
                    <i className="bx bx-left-arrow-alt" />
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
                          <i className="bx bx-right-arrow-alt" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}

            {step === "face" && (
              <div className={styles.faceStep}>
                <div className={styles.mobileStep}>
                  <span>Step 3 of 3</span>
                  <strong>Face enrollment</strong>
                </div>

                <div className={styles.faceHeader}>
                  <div>
                    <span className={styles.sectionLabel}>
                      Biometric capture
                    </span>
                    <h2>Enroll your face</h2>
                  </div>

                  <div className={styles.captureCount}>
                    <strong>{capturedImages.length}</strong>
                    <span>/ {FACE_POSES.length} captured</span>
                  </div>
                </div>

                {renderAlert()}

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
                        className={`${styles.faceGuide} ${
                          faceDetected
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
                          className={`${styles.detectionStatus} ${
                            faceDetected
                              ? styles.detectedStatus
                              : styles.waitingStatus
                          }`}
                        >
                          <span />
                          {faceDetected
                            ? "Face detected"
                            : cameraReady
                              ? "Position your face"
                              : "Starting camera"}
                        </div>
                      </div>

                      {!cameraReady && (
                        <div className={styles.cameraLoader}>
                          <span className={styles.largeSpinner} />
                          <p>Preparing secure camera</p>
                        </div>
                      )}
                    </div>

                    <div className={styles.posePrompt}>
                      <div className={styles.posePromptIcon}>
                        <i
                          className={`bx ${
                            allPosesCaptured
                              ? "bx-check"
                              : currentPoseConfig.icon
                          }`}
                        />
                      </div>

                      <div>
                        <span>
                          {allPosesCaptured
                            ? "Capture complete"
                            : `Pose ${capturedImages.length + 1} of ${
                                FACE_POSES.length
                              }`}
                        </span>

                        <h3>
                          {allPosesCaptured
                            ? "All biometric angles captured"
                            : currentPoseConfig.instruction}
                        </h3>

                        <p>
                          {allPosesCaptured
                            ? "Review your captures and complete biometric enrollment."
                            : currentPoseConfig.description}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className={styles.posePanel}>
                    <div className={styles.posePanelHeader}>
                      <div>
                        <span>Capture sequence</span>
                        <h3>Face positions</h3>
                      </div>

                      <i className="bx bx-face" />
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
                            className={`${styles.poseItem} ${
                              completed ? styles.poseCompleted : ""
                            } ${active ? styles.poseActive : ""}`}
                          >
                            <div className={styles.poseNumber}>
                              {completed ? (
                                <i className="bx bx-check" />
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
                                <i className="bx bx-refresh" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className={styles.captureTips}>
                      <i className="bx bx-bulb" />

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
                    <i className="bx bx-left-arrow-alt" />
                    Back
                  </button>

                  {!allPosesCaptured ? (
                    <button
                      type="button"
                      className={styles.captureButton}
                      onClick={captureFaceImage}
                      disabled={
                        !faceDetected ||
                        !cameraReady ||
                        !modelsReady ||
                        isEnrolling
                      }
                    >
                      {isEnrolling ? (
                        <>
                          <span className={styles.spinner} />
                          Capturing
                        </>
                      ) : (
                        <>
                          <i className="bx bx-scan" />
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
                          Enrolling biometric
                        </>
                      ) : (
                        <>
                          Complete enrollment
                          <i className="bx bx-right-arrow-alt" />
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
                    <i className="bx bx-check" />
                  </div>
                </div>

                <span className={styles.sectionLabel}>Enrollment complete</span>

                <h2>Your biometric identity is ready</h2>

                <p className={styles.completeDescription}>
                  Face recognition has been successfully enrolled for your
                  InClass account.
                </p>

                <div className={styles.enrolledMethod}>
                  <div className={styles.enrolledIcon}>
                    <i className="bx bx-face" />
                  </div>

                  <div>
                    <span>Biometric method</span>
                    <strong>Face recognition</strong>
                  </div>

                  <div className={styles.enrolledBadge}>
                    <i className="bx bx-check" />
                    Enrolled
                  </div>
                </div>

                <div className={styles.enabledFeatures}>
                  <div>
                    <i className="bx bx-log-in-circle" />
                    <span>Secure account verification</span>
                  </div>

                  <div>
                    <i className="bx bx-calendar-check" />
                    <span>Protected attendance marking</span>
                  </div>

                  <div>
                    <i className="bx bx-shield-quarter" />
                    <span>Biometric identity protection</span>
                  </div>
                </div>

                <button
                  type="button"
                  className={styles.completeButton}
                  onClick={handleContinueToLogin}
                >
                  Proceed to login
                  <i className="bx bx-right-arrow-alt" />
                </button>
              </div>
            )}
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default OnboardBiometricsModern;
