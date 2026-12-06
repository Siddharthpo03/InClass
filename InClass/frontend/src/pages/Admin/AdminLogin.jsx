import React, { useEffect, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import { adminApi } from "../../config/api";
import { useAuth } from "../../hooks/useAuth";
import { getDeviceToken, saveDeviceToken } from "../../utils/deviceToken";
import fav from "../../assets/favicon.jpg";
import styles from "./AdminLogin.module.css";

const messageOf = (error, fallback) =>
  error?.response?.data?.error?.message || error?.response?.data?.message || fallback;

// Admin sign-in:
//   (optional passphrase screen) -> email + password -> on a new device, the
//   6-digit code emailed to the admin -> admin portal.
const AdminLogin = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [step, setStep] = useState("credentials"); // gate | credentials | code
  const [email, setEmail] = useState(location.state?.email || "");
  const [password, setPassword] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState(null); // { challengeToken, emailHint }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    adminApi
      .get("/inclass/admin/login")
      .then(({ data }) => data?.requiresPassphrase && setStep("gate"))
      .catch(() => { });
  }, []);

  const finish = async (data) => {
    saveDeviceToken(email, data.deviceToken);
    // Update the app's auth state (not just localStorage), otherwise the
    // route guard still sees "logged out" and bounces to /login.
    await login(data.token, "admin", data.user);
    navigate("/admin/dashboard", { replace: true });
  };

  const submitGate = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await adminApi.post("/inclass/admin/login/verify-gate", { passphrase });
      setStep("credentials");
    } catch (err) {
      setError(messageOf(err, "Invalid passphrase."));
    } finally {
      setLoading(false);
    }
  };

  const submitCredentials = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { data, status } = await adminApi.post(
        "/inclass/admin/login",
        { email: email.trim(), password, deviceToken: getDeviceToken(email) },
        { validateStatus: (s) => s < 500 },
      );
      if (status < 400 && data?.token) {
        await finish(data);
        return;
      }
      if (data?.code === "DEVICE_VERIFICATION_REQUIRED" && data.deviceChallenge) {
        setChallenge(data.deviceChallenge);
        setCode("");
        setStep("code");
        return;
      }
      setError(messageOf({ response: { data } }, "Wrong email or password."));
    } catch (err) {
      setError(messageOf(err, "Can't reach the server. Check your connection and try again."));
    } finally {
      setLoading(false);
    }
  };

  const submitCode = async (event) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code from the email.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const { data } = await apiClient.post("/auth/login/verify-device", {
        challengeToken: challenge.challengeToken,
        code,
      });
      await finish(data);
    } catch (err) {
      const errCode = err.response?.data?.code;
      setError(messageOf(err, "That code didn't work."));
      if (errCode === "DEVICE_CHALLENGE_EXPIRED") {
        setStep("credentials");
        setPassword("");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.loginContainer}>
      <div className={styles.loginCard}>
        <div className={styles.loginHeader}>
          <img src={fav} alt="InClass" className={styles.adminLogoImage} />
          <h1>{step === "code" ? "Check your email" : step === "gate" ? "Admin access" : "Admin sign-in"}</h1>
          <p>
            {step === "code"
              ? `New device. We sent a 6-digit code to ${challenge?.emailHint || "your email"}.`
              : step === "gate"
                ? "Enter the passphrase to continue"
                : "For institution and InClass administrators"}
          </p>
        </div>

        {step === "gate" && (
          <form onSubmit={submitGate} className={styles.loginForm}>
            {error && (
              <div className={styles.errorMessage} role="alert">
                {error}
              </div>
            )}
            <div className={styles.formGroup}>
              <label htmlFor="passphrase">Passphrase</label>
              <input
                id="passphrase"
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                required
                autoFocus
              />
            </div>
            <button type="submit" className={styles.submitButton} disabled={loading}>
              {loading ? "Checking…" : "Continue"}
            </button>
          </form>
        )}

        {step === "credentials" && (
          <form onSubmit={submitCredentials} className={styles.loginForm}>
            {error && (
              <div className={styles.errorMessage} role="alert">
                {error}
              </div>
            )}
            <div className={styles.formGroup}>
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                required
                autoFocus
              />
            </div>
            <div className={styles.formGroup}>
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            <button type="submit" className={styles.submitButton} disabled={loading}>
              {loading ? "Signing in…" : "Sign in"}
            </button>
            <Link to="/forgot?from=admin" className={styles.textLink}>
              Forgot password? / Set your password
            </Link>
          </form>
        )}

        {step === "code" && (
          <form onSubmit={submitCode} className={styles.loginForm}>
            {error && (
              <div className={styles.errorMessage} role="alert">
                {error}
              </div>
            )}
            <div className={styles.formGroup}>
              <label htmlFor="device-code">6-digit code</label>
              <input
                id="device-code"
                className={styles.codeInput}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                required
                autoFocus
              />
            </div>
            <button type="submit" className={styles.submitButton} disabled={loading || code.length !== 6}>
              {loading ? "Checking…" : "Verify and sign in"}
            </button>
            <button
              type="button"
              className={styles.textLink}
              onClick={() => {
                setStep("credentials");
                setError("");
                setCode("");
              }}
            >
              Use a different account
            </button>
          </form>
        )}

        <div className={styles.loginFooter}>
          <p>
            <i className="bx bx-lock" aria-hidden="true" />
            {step === "code"
              ? "You won't be asked again on this device."
              : "Admin accounts are created by InClass or your institution."}
          </p>
        </div>
      </div>
    </div>
  );
};

export default AdminLogin;