import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { useTheme } from "../../contexts/ThemeContext";
import apiClient from "../../utils/apiClient";
import useDarkMode from "../../hooks/useDarkMode";
import fav from "../../assets/favicon.jpg";

// Same look as the sign-in page
import styles from "../Login/InClassLoginModern.module.css";
import local from "./InClassForgotPass.module.css";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_SECONDS = 60;

const passwordProblem = (password, email) => {
  if (password.length < 8) return "Use at least 8 characters.";
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Use at least one letter and one number.";
  }
  if (email && password.toLowerCase() === email.toLowerCase()) {
    return "Your password can't be your email address.";
  }
  return "";
};

const errorMessage = (error, fallback) =>
  error.response?.data?.error?.message ||
  error.response?.data?.message ||
  (error.response ? fallback : "No connection. Check your internet and try again.");

const InClassForgotPass = () => {
  useDarkMode();
  const { isDarkMode, toggleTheme } = useTheme();
  const navigate = useNavigate();
  // Admins come here from the admin sign-in page and go back there afterwards
  const [searchParams] = useSearchParams();
  const signInPath = searchParams.get("from") === "admin" ? "/inclass/admin/login" : "/login";

  const [step, setStep] = useState("email"); // email -> code -> done
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [cooldown, setCooldown] = useState(0);
  const codeRef = useRef(null);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
  }, [step]);

  const requestCode = async (event) => {
    event?.preventDefault();
    setError("");
    const normalized = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalized)) {
      setFieldErrors({ email: "Enter a valid email address." });
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      const { data } = await apiClient.post("/auth/forgot-password", { email: normalized });
      setEmail(normalized);
      setInfo(data?.message || "If an account exists for that email, we've sent a code to it.");
      setCooldown(RESEND_SECONDS);
      setStep("code");
    } catch (err) {
      setError(errorMessage(err, "Couldn't send the code. Try again in a minute."));
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async (event) => {
    event.preventDefault();
    setError("");

    const errors = {};
    if (!/^\d{6}$/.test(code)) errors.code = "Enter the 6-digit code from the email.";
    const problem = passwordProblem(password, email);
    if (problem) errors.password = problem;
    else if (password !== confirm) errors.confirm = "The passwords don't match.";
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    setLoading(true);
    try {
      await apiClient.post("/auth/reset-password", { email, otp: code, newPassword: password });
      setStep("done");
    } catch (err) {
      setError(errorMessage(err, "Couldn't change the password. Try again."));
      if (/request a new one/i.test(errorMessage(err, ""))) setCode("");
    } finally {
      setLoading(false);
    }
  };

  const titles = {
    email: ["Forgot your password?", "Enter your account email. We'll send you a 6-digit code."],
    code: ["Choose a new password", `Enter the code we sent to ${email} and your new password.`],
    done: ["Password changed", "You've been signed out on every device. Sign in with your new password."],
  };

  return (
    <div className={`${styles.loginPage} ${isDarkMode ? styles.dark : ""}`}>
      <button
        type="button"
        className={styles.themeToggleFloating}
        onClick={toggleTheme}
        aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
      >
        <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} aria-hidden="true" />
      </button>

      <header className={styles.hero}>
        <button type="button" className={styles.heroBrand} onClick={() => navigate("/")} aria-label="InClass Home">
          <img src={fav} alt="" className={styles.heroLogo} />
          <span>InClass</span>
        </button>
        <p className={styles.heroTitle}>
          Locked out?
          <br />
          <span>Back in a minute.</span>
        </p>
      </header>

      <div className={styles.loginWrapper}>
        <div className={styles.authCard}>
          <div className={styles.brandHeader}>
            <button type="button" className={styles.brandLogoBtn} onClick={() => navigate("/")} aria-label="InClass Home">
              <span className={styles.brandWordmark}>
                InClass<span className={styles.brandDot}>.</span>
              </span>
            </button>
            <h1 className={styles.cardTitle}>{titles[step][0]}</h1>
            <p className={styles.cardSubtitle}>{titles[step][1]}</p>
            {step !== "done" && (
              <ol className={styles.steps} aria-label="Reset steps">
                <li className={`${styles.step} ${step === "email" ? styles.stepActive : ""}`}>
                  <span>1</span> Email
                </li>
                <li className={`${styles.step} ${step === "code" ? styles.stepActive : ""}`}>
                  <span>2</span> New password
                </li>
              </ol>
            )}
          </div>

          {error && (
            <div className={styles.alert} role="alert">
              <i className="bx bx-error-circle" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {step === "code" && info && !error && (
            <div className={styles.successAlert} role="status">
              <i className="bx bx-envelope" aria-hidden="true" />
              <span>{info} It expires in 10 minutes.</span>
            </div>
          )}

          {step === "email" && (
            <form onSubmit={requestCode} className={styles.form} noValidate>
              <div className={styles.formGroup}>
                <label htmlFor="email" className={styles.label}>Email address</label>
                <div className={`${styles.inputWrapper} ${fieldErrors.email ? styles.inputWrapperError : ""}`}>
                  <i className="bx bx-envelope" aria-hidden="true" />
                  <input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setFieldErrors((e) => ({ ...e, email: "" }));
                    }}
                    placeholder="name@university.edu"
                    autoComplete="email"
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    disabled={loading}
                    aria-invalid={Boolean(fieldErrors.email)}
                  />
                </div>
                {fieldErrors.email && <span className={styles.errorText}>{fieldErrors.email}</span>}
              </div>

              <button type="submit" className={styles.submitButton} disabled={loading}>
                {loading ? (
                  <>
                    <span className={styles.spinner} />
                    <span>Sending code…</span>
                  </>
                ) : (
                  <>
                    <span>Send code</span>
                    <i className="bx bx-right-arrow-alt" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>
          )}

          {step === "code" && (
            <form onSubmit={resetPassword} className={styles.form} noValidate>
              <div className={styles.formGroup}>
                <label htmlFor="code" className={styles.label}>6-digit code</label>
                <div className={`${styles.inputWrapper} ${fieldErrors.code ? styles.inputWrapperError : ""}`}>
                  <i className="bx bx-key" aria-hidden="true" />
                  <input
                    ref={codeRef}
                    id="code"
                    value={code}
                    onChange={(event) => {
                      setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                      setFieldErrors((e) => ({ ...e, code: "" }));
                    }}
                    placeholder="123456"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    className={local.codeInput}
                    disabled={loading}
                    aria-invalid={Boolean(fieldErrors.code)}
                  />
                </div>
                {fieldErrors.code && <span className={styles.errorText}>{fieldErrors.code}</span>}
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="new-password" className={styles.label}>New password</label>
                <div className={`${styles.inputWrapper} ${fieldErrors.password ? styles.inputWrapperError : ""}`}>
                  <i className="bx bx-lock-alt" aria-hidden="true" />
                  <input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      setFieldErrors((e) => ({ ...e, password: "" }));
                    }}
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
                    disabled={loading}
                    aria-invalid={Boolean(fieldErrors.password)}
                  />
                  <button
                    type="button"
                    className={styles.passwordToggle}
                    onClick={() => setShowPassword((value) => !value)}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {fieldErrors.password ? (
                  <span className={styles.errorText}>{fieldErrors.password}</span>
                ) : (
                  <span className={local.hint}>8+ characters, with a letter and a number.</span>
                )}
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="confirm-password" className={styles.label}>Confirm new password</label>
                <div className={`${styles.inputWrapper} ${fieldErrors.confirm ? styles.inputWrapperError : ""}`}>
                  <i className="bx bx-lock" aria-hidden="true" />
                  <input
                    id="confirm-password"
                    type={showPassword ? "text" : "password"}
                    value={confirm}
                    onChange={(event) => {
                      setConfirm(event.target.value);
                      setFieldErrors((e) => ({ ...e, confirm: "" }));
                    }}
                    autoComplete="new-password"
                    disabled={loading}
                    aria-invalid={Boolean(fieldErrors.confirm)}
                  />
                </div>
                {fieldErrors.confirm && <span className={styles.errorText}>{fieldErrors.confirm}</span>}
              </div>

              <button type="submit" className={styles.submitButton} disabled={loading}>
                {loading ? (
                  <>
                    <span className={styles.spinner} />
                    <span>Saving…</span>
                  </>
                ) : (
                  <>
                    <span>Change password</span>
                    <i className="bx bx-check" aria-hidden="true" />
                  </>
                )}
              </button>

              <div className={local.resendRow}>
                <span>Didn't get it? Check spam, or</span>
                <button
                  type="button"
                  className={styles.switchLink}
                  onClick={() => void requestCode()}
                  disabled={loading || cooldown > 0}
                >
                  {cooldown > 0 ? `resend in ${cooldown}s` : "send a new code"}
                </button>
              </div>
            </form>
          )}

          {step === "done" && (
            <div className={styles.form}>
              <div className={local.doneIcon} aria-hidden="true">
                <i className="bx bx-check" />
              </div>
              <button
                type="button"
                className={styles.submitButton}
                onClick={() => navigate(`${signInPath}?reset=1`, { replace: true })}
              >
                <span>Go to sign in</span>
                <i className="bx bx-right-arrow-alt" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        <div className={styles.subCard}>
          <span>Remembered it? </span>
          <button type="button" className={styles.switchLink} onClick={() => navigate(signInPath)}>
            Back to sign in
          </button>
        </div>
      </div>
    </div>
  );
};

export default InClassForgotPass;