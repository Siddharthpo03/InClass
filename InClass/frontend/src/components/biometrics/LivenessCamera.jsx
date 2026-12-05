import React, { useCallback, useEffect, useRef, useState } from "react";

import styles from "./LivenessCamera.module.css";

// Guided live-face capture for attendance.
//
//   1. Look straight            -> 1 frame
//   2. Turn to <steps[0]>       -> 3 frames while turning
//   3. Back to the centre
//   4. Turn to <steps[1]>       -> 3 frames
//
// The server picks the order (steps) for every attempt. Frames are sent
// UNMIRRORED (exactly what the camera sees); only the preview is mirrored so
// it feels like a mirror.

const FRAME_WIDTH = 480;
const FRAME_QUALITY = 0.8;
const TURN_CAPTURE_AT_MS = [650, 1100, 1550];
const TURN_DURATION_MS = 1800;
const RETURN_MS = 700;

const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

const LABEL = { left: "LEFT", right: "RIGHT" };

const LivenessCamera = ({
    steps = ["left", "right"],
    busy = false,
    statusMessage = "",
    onComplete,
    onCancel,
}) => {
    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const streamRef = useRef(null);
    const cancelledRef = useRef(false);

    const [phase, setPhase] = useState("starting"); // starting | ready | center | left | right | back | done | error
    const [countdown, setCountdown] = useState(0);
    const [error, setError] = useState("");
    const [progress, setProgress] = useState(0); // 0..3

    // ---- camera ----
    useEffect(() => {
        cancelledRef.current = false;
        let mounted = true;

        (async () => {
            try {
                if (!navigator.mediaDevices?.getUserMedia) {
                    throw new Error("Camera access isn't supported in this browser.");
                }
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
                    audio: false,
                });
                if (!mounted) {
                    stream.getTracks().forEach((track) => track.stop());
                    return;
                }
                streamRef.current = stream;
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    await videoRef.current.play?.();
                }
                setPhase("ready");
            } catch (err) {
                setError(err?.name === "NotAllowedError"
                    ? "Camera permission is blocked. Allow the camera for this site and try again."
                    : err?.message || "The camera couldn't start.");
                setPhase("error");
            }
        })();

        return () => {
            mounted = false;
            cancelledRef.current = true;
            streamRef.current?.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        };
    }, []);

    const grab = useCallback((step) => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || !video.videoWidth) return null;
        const scale = Math.min(1, FRAME_WIDTH / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const context = canvas.getContext("2d");
        context.drawImage(video, 0, 0, canvas.width, canvas.height); // unmirrored
        const dataUrl = canvas.toDataURL("image/jpeg", FRAME_QUALITY);
        return { step, base64: dataUrl.replace(/^data:image\/\w+;base64,/, ""), mimetype: "image/jpeg" };
    }, []);

    const run = useCallback(async () => {
        const frames = [];
        const push = (frame) => frame && frames.push(frame);

        // 1. straight
        setPhase("center");
        for (let n = 3; n >= 1; n -= 1) {
            setCountdown(n);
            await wait(450);
            if (cancelledRef.current) return;
        }
        setCountdown(0);
        push(grab("center"));
        setProgress(1);

        // 2..4 turns
        for (let i = 0; i < steps.length; i += 1) {
            const step = steps[i];
            setPhase(step);
            const started = performance.now();
            for (const at of TURN_CAPTURE_AT_MS) {
                await wait(Math.max(0, at - (performance.now() - started)));
                if (cancelledRef.current) return;
                push(grab(step));
            }
            await wait(Math.max(0, TURN_DURATION_MS - (performance.now() - started)));
            setProgress(2 + i);
            if (i < steps.length - 1) {
                setPhase("back");
                await wait(RETURN_MS);
            }
            if (cancelledRef.current) return;
        }

        setPhase("done");
        if (frames.length < 3) {
            setError("The camera didn't give us enough frames. Try again.");
            setPhase("error");
            return;
        }
        onComplete?.(frames);
    }, [grab, onComplete, steps]);

    const prompt = (() => {
        if (phase === "starting") return { title: "Starting camera…", hint: "" };
        if (phase === "ready") return { title: "Quick live check", hint: `Look at the camera, then turn your head ${LABEL[steps[0]].toLowerCase()} and ${LABEL[steps[1]].toLowerCase()} when asked.` };
        if (phase === "center") return { title: "Look straight at the camera", hint: "Hold still" };
        if (phase === "left" || phase === "right") return { title: `Turn your head to your ${LABEL[phase]}`, hint: "Slowly, like looking over your shoulder" };
        if (phase === "back") return { title: "Back to the centre", hint: "" };
        if (phase === "done") return { title: busy ? "Checking…" : "Done", hint: statusMessage || "Verifying it's really you" };
        return { title: "Camera problem", hint: error };
    })();

    const arrow = phase === "left" ? "left" : phase === "right" ? "right" : null;

    return (
        <div className={styles.wrap}>
            <div className={`${styles.stage} ${arrow ? styles[`turn_${arrow}`] : ""}`}>
                <video ref={videoRef} className={styles.video} playsInline muted autoPlay />
                <canvas ref={canvasRef} hidden />
                <span className={styles.oval} aria-hidden="true" />

                {arrow && (
                    <span className={`${styles.arrow} ${styles[`arrow_${arrow}`]}`} aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="56" height="56">
                            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </span>
                )}

                {phase === "center" && countdown > 0 && (
                    <span className={styles.countdown} aria-hidden="true">{countdown}</span>
                )}

                {(phase === "done" || phase === "starting") && (
                    <span className={styles.busy} aria-hidden="true">
                        <span className={styles.spinner} />
                    </span>
                )}
            </div>

            <div className={styles.copy} role="status" aria-live="assertive">
                <strong>{prompt.title}</strong>
                {prompt.hint && <span>{prompt.hint}</span>}
            </div>

            <div className={styles.pips} aria-hidden="true">
                {[0, 1, 2].map((i) => (
                    <span key={i} className={progress > i ? styles.pipDone : ""} />
                ))}
            </div>

            <div className={styles.actions}>
                <button type="button" className={styles.secondary} onClick={onCancel} disabled={busy}>
                    Back
                </button>
                {phase === "ready" && (
                    <button type="button" className={styles.primary} onClick={() => void run()}>
                        Start
                    </button>
                )}
                {phase === "error" && (
                    <button type="button" className={styles.primary} onClick={() => window.location.reload()}>
                        Reload
                    </button>
                )}
            </div>
        </div>
    );
};

export default LivenessCamera;