import React, { useEffect, useState } from "react";

import apiClient from "../../utils/apiClient";
import { saveDeviceToken } from "../../utils/deviceToken";
import LivenessCamera from "../biometrics/LivenessCamera";
import styles from "../../pages/Student/InClassProfile.module.css";

const errorMessage = (error, fallback) =>
    error?.response?.data?.error?.message || error?.response?.data?.message || fallback;

const when = (value) =>
    new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * Password & sign-in security. Used on the student/faculty profile and the
 * admin Account page. (Not a <form>: it can sit inside another form.)
 *
 * Accounts with a registered face confirm it's them with the head-turn check
 * before the password changes, so a stolen password can't lock them out.
 */
const SecurityCard = ({ email, onToast, onSignedOutEverywhere }) => {
    const [open, setOpen] = useState(false);
    const [current, setCurrent] = useState("");
    const [next, setNext] = useState("");
    const [confirm, setConfirm] = useState("");
    const [show, setShow] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [face, setFace] = useState(null); // { steps, challengeToken } while the camera is open
    const [faceKey, setFaceKey] = useState(0);
    const [faceError, setFaceError] = useState("");
    const [signIns, setSignIns] = useState([]);

    useEffect(() => {
        apiClient
            .get("/auth/sign-ins")
            .then(({ data }) => setSignIns(data?.signIns || []))
            .catch(() => { });
    }, []);

    const reset = () => {
        setCurrent("");
        setNext("");
        setConfirm("");
        setError("");
    };

    const submit = async (extra = {}) => {
        const { data } = await apiClient.post("/auth/change-password", {
            currentPassword: current,
            newPassword: next,
            ...extra,
        });
        if (data?.token) localStorage.setItem("inclass_token", data.token);
        if (data?.deviceToken) saveDeviceToken(email, data.deviceToken);
        reset();
        setOpen(false);
        setFace(null);
        onToast(data?.message || "Password changed.", "success");
    };

    const change = async () => {
        setError("");
        if (!current) return setError("Enter your current password.");
        if (next.length < 8) return setError("Use at least 8 characters for the new password.");
        if (!/[A-Za-z]/.test(next) || !/[0-9]/.test(next)) {
            return setError("Use at least one letter and one number.");
        }
        if (next !== confirm) return setError("The new passwords don't match.");

        setBusy(true);
        try {
            const { data: challenge } = await apiClient.post("/auth/change-password/challenge", {});
            if (challenge?.liveness) {
                // camera first, then the password is changed with the frames
                setFaceError("");
                setFace({ steps: challenge.steps, challengeToken: challenge.challengeToken });
                setFaceKey((k) => k + 1);
            } else {
                await submit();
            }
        } catch (err) {
            setError(errorMessage(err, "Couldn't change your password."));
        } finally {
            setBusy(false);
        }
        return undefined;
    };

    const onFrames = async (frames) => {
        setBusy(true);
        setFaceError("");
        try {
            await submit({ livenessFrames: frames, challengeToken: face.challengeToken });
        } catch (err) {
            const code = err.response?.data?.code || err.response?.data?.error?.code;
            const message = errorMessage(err, "Couldn't change your password.");
            if (code === "FACE_CHECK_FAILED" || code === "FACE_CHECK_REQUIRED") {
                // new challenge, try again
                try {
                    const { data: challenge } = await apiClient.post("/auth/change-password/challenge", {});
                    setFace({ steps: challenge.steps, challengeToken: challenge.challengeToken });
                } catch {
                    /* keep the old one */
                }
                setFaceKey((k) => k + 1);
                setFaceError(message);
            } else {
                // e.g. wrong current password: back to the form
                setFace(null);
                setError(message);
            }
        } finally {
            setBusy(false);
        }
    };

    const signOutEverywhere = async () => {
        if (!window.confirm("Sign out of InClass on every device, including this one?")) return;
        setBusy(true);
        try {
            await apiClient.post("/auth/logout-all");
        } catch {
            /* signing out locally anyway */
        }
        onSignedOutEverywhere();
    };

    return (
        <section className={styles.card}>
            <div className={styles.cardHead}>
                <div>
                    <span className={styles.sectionLabel}>Security</span>
                    <h2>Password &amp; sign-in</h2>
                </div>
            </div>

            {!open ? (
                <div className={styles.securityActions}>
                    <button type="button" className={styles.secondaryButton} onClick={() => setOpen(true)}>
                        <i className="bx bx-key" aria-hidden="true" />
                        Change password
                    </button>
                    <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={() => void signOutEverywhere()}
                        disabled={busy}
                    >
                        <i className="bx bx-devices" aria-hidden="true" />
                        Sign out of all devices
                    </button>
                </div>
            ) : (
                <div className={styles.passwordForm}>
                    <input type="text" name="username" autoComplete="username" value={email || ""} readOnly hidden />
                    {error && (
                        <p className={styles.passwordError} role="alert">
                            {error}
                        </p>
                    )}
                    {[
                        ["Current password", current, setCurrent, "current-password"],
                        ["New password", next, setNext, "new-password"],
                        ["Confirm new password", confirm, setConfirm, "new-password"],
                    ].map(([label, value, setter, auto]) => (
                        <label key={label} className={styles.field}>
                            <span>{label}</span>
                            <div className={styles.input}>
                                <i className="bx bx-lock-alt" aria-hidden="true" />
                                <input
                                    type={show ? "text" : "password"}
                                    value={value}
                                    onChange={(event) => setter(event.target.value)}
                                    autoComplete={auto}
                                    disabled={busy}
                                    onKeyDown={(event) => {
                                        if (event.key === "Enter") {
                                            event.preventDefault();
                                            void change();
                                        }
                                    }}
                                />
                            </div>
                        </label>
                    ))}
                    <label className={styles.showToggle}>
                        <input type="checkbox" checked={show} onChange={(event) => setShow(event.target.checked)} />
                        Show passwords
                    </label>
                    <p className={styles.fieldNote}>
                        <i className="bx bx-info-circle" aria-hidden="true" />
                        8+ characters with a letter and a number. Your other devices will be signed out.
                    </p>
                    <div className={styles.securityActions}>
                        <button
                            type="button"
                            className={styles.cancelButton}
                            onClick={() => {
                                reset();
                                setOpen(false);
                            }}
                            disabled={busy}
                        >
                            Cancel
                        </button>
                        <button type="button" className={styles.saveButton} onClick={() => void change()} disabled={busy}>
                            {busy ? "Checking…" : "Change password"}
                        </button>
                    </div>
                </div>
            )}

            {signIns.length > 0 && (
                <div className={styles.signIns}>
                    <span className={styles.sectionLabel}>Recent sign-ins</span>
                    <ul>
                        {signIns.slice(0, 5).map((s, i) => (
                            <li key={i}>
                                <span>
                                    <strong>{s.device}</strong>
                                    {i === 0 ? " · this one" : s.new_device ? " · new device" : ""}
                                </span>
                                <small>{when(s.created_at)}</small>
                            </li>
                        ))}
                    </ul>
                    <p className={styles.fieldNote}>
                        <i className="bx bx-shield-quarter" aria-hidden="true" />
                        Don't recognise one? Change your password: every other device is signed out.
                    </p>
                </div>
            )}

            {face && (
                <div className={styles.faceOverlay} role="dialog" aria-modal="true" aria-labelledby="pw-face-title">
                    <div className={styles.faceSheet}>
                        <h3 id="pw-face-title">Confirm it's you</h3>
                        <p>A quick face check before your password changes.</p>
                        {faceError && (
                            <p className={styles.passwordError} role="alert">
                                {faceError}
                            </p>
                        )}
                        <LivenessCamera
                            key={faceKey}
                            steps={face.steps}
                            busy={busy}
                            statusMessage={busy ? "Checking it's you" : ""}
                            onComplete={onFrames}
                            onCancel={() => {
                                setFace(null);
                                setFaceError("");
                            }}
                        />
                    </div>
                </div>
            )}
        </section>
    );
};

export default SecurityCard;