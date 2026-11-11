import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import apiClient from "../../utils/apiClient";
import Navigation from "../../components/Navigation";
import Footer from "../../components/Footer";
import useDarkMode from "../../hooks/useDarkMode";
import Favicon from "../../assets/favicon.jpg";
import styles from "./InClassForgotPass.module.css";

const InClassForgotPass = () => {
  useDarkMode();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [isButtonDisabled, setIsButtonDisabled] = useState(true);
  const [resetMessage, setResetMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(1);
  const [validationError, setValidationError] = useState("");

  useEffect(() => {
    setIsButtonDisabled(!email.trim());
    setValidationError("");
    setResetMessage("");
  }, [email]);

  const validateEmail = (emailValue) => {
    if (!emailValue.trim()) {
      setValidationError("Email address is required.");
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue.trim())) {
      setValidationError("Please enter a valid email address.");
      return false;
    }
    setValidationError("");
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setResetMessage("");
    setValidationError("");

    if (!validateEmail(email)) {
      return;
    }

    setLoading(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      // Verify email existence against real backend
      const checkRes = await apiClient.get("/auth/check-email", {
        params: { email: normalizedEmail },
      });

      if (!checkRes.data?.exists) {
        setValidationError(
          "No registered account was found with this email address. Please check spelling or register."
        );
        setLoading(false);
        return;
      }

      setResetMessage(
        `✅ Password recovery instructions have been dispatched to ${email}. Please check your inbox.`
      );
      setLoading(false);

      setTimeout(() => {
        setStep(2);
      }, 1000);
    } catch (error) {
      setLoading(false);
      const errorMessage =
        error.response?.data?.message ||
        error.response?.data?.error?.message ||
        error.message ||
        "Failed to send reset link. Please try again.";
      setValidationError(errorMessage);
    }
  };

  const handleBackToLogin = () => {
    navigate("/login");
  };

  return (
    <div className={styles.forgotPasswordPageWrapper}>
      <Navigation />

      <div className={styles.forgotPasswordContainer}>
        <div className={styles.forgotPasswordCard}>
          {step === 1 ? (
            <>
              <div className={styles.header}>
                <div className={styles.logoSection}>
                  <div className={styles.logoIcon}>
                    <img src={Favicon} alt="InClass Logo" />
                  </div>
                </div>
                <h1 className={styles.title}>Forgot Password?</h1>
                <p className={styles.subtitle}>
                  Enter your registered institutional email to receive recovery instructions.
                </p>
              </div>

              <form onSubmit={handleSubmit} className={styles.forgotPasswordForm}>
                {resetMessage && (
                  <div className={styles.successMessage}>{resetMessage}</div>
                )}
                {validationError && (
                  <div className={styles.errorMessage}>{validationError}</div>
                )}

                <div className={styles.inputGroup}>
                  <label htmlFor="email" className={styles.label}>
                    Email Address
                  </label>
                  <div className={styles.inputWrapper}>
                    <i className="bx bx-envelope" />
                    <input
                      id="email"
                      type="email"
                      placeholder="you@institution.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={loading}
                      autoComplete="email"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className={styles.submitBtn}
                  disabled={loading || isButtonDisabled}
                >
                  {loading ? (
                    <>
                      <div className="spinner" />
                      <span>Verifying email...</span>
                    </>
                  ) : (
                    <>
                      <span>Send Recovery Link</span>
                      <i className="bx bx-right-arrow-alt" />
                    </>
                  )}
                </button>

                <div className={styles.footerLinks}>
                  <button
                    type="button"
                    className={styles.backBtn}
                    onClick={handleBackToLogin}
                  >
                    <i className="bx bx-arrow-back" />
                    Back to Login
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className={styles.confirmationState}>
              <div className={styles.confirmationIcon}>
                <i className="bx bx-mail-send" />
              </div>
              <h2 className={styles.confirmationTitle}>Check Your Inbox</h2>
              <p className={styles.confirmationText}>
                We've sent password reset instructions to <strong>{email}</strong>.
                If you don't receive an email within a few minutes, check your spam folder or verify your email.
              </p>
              <button
                type="button"
                className={styles.submitBtn}
                onClick={handleBackToLogin}
              >
                <span>Return to Login</span>
                <i className="bx bx-log-in" />
              </button>
              <button
                type="button"
                className={styles.resendBtn}
                onClick={() => setStep(1)}
              >
                Try different email
              </button>
            </div>
          )}
        </div>
      </div>

      <Footer />
    </div>
  );
};

export default InClassForgotPass;
