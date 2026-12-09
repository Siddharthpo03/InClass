import React, { useCallback, useEffect, useRef, useState } from "react";

import styles from "./LivenessCamera.module.css";

// Guided live-face check (sign-in, password change, attendance).
//
//   1. Look straight            -> 1 frame, once the face is centred and still
//   2. Turn to <steps[0]>       -> 3 frames, only once the head has really turned
//   3. Back to the centre       -> waits until the head is straight again
//   4. Turn to <steps[1]>       -> 3 frames
//
// The phone watches the head with a small face-landmark model (face-api.js,
// ~270 KB, already used on the sign-in page) and only moves on when the head
// actually turns the way the arrow asks. The server then checks the same
// frames again (identity, turn, order, anti-spoofing) and has the final say.
//
// Every step gives feedback as it happens: the ring around the oval fills as
// the head turns, turns green with a tick when the step is done, and a step
// that isn't done in time fails right there with its own message.
//
// Frames are sent UNMIRRORED (exactly what the camera sees); only the preview
// is mirrored so it feels like a mirror.

const FRAME_WIDTH = 480;
const FRAME_QUALITY = 0.8;
const MODEL_URL = "/models";

// Head turn = (nose_x - eye_mid_x) / eye_distance, same formula as the server.
// > 0 means turned to the person's LEFT on an unmirrored frame.
const CENTER_MAX = 0.14; // "looking straight"
const CENTER_STEADY = 3; // straight detections in a row before the first photo
const TURN_TARGET = 0.24; // how far past the straight position counts as a turn
const TURN_MIN_ABS = 0.17; // and how far from dead centre (server needs 0.15)
const TURN_FRAMES = 3;
const BACK_MAX = 0.12; // close enough to straight again
const WRONG_WAY = 0.16;

const CENTER_TIMEOUT_MS = 15000;
const TURN_TIMEOUT_MS = 10000;
const BACK_TIMEOUT_MS = 6000;
const PREPARE_TIMEOUT_MS = 15000;
const STEP_DONE_MS = 650; // the green tick between steps

const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
const LABEL = { left: "LEFT", right: "RIGHT" };

// face-api.js loads once per page, shared by every LivenessCamera
let trackerPromise = null;
function loadTracker() {
    if (!trackerPromise) {
        trackerPromise = (async () => {
            const faceapi = await import("face-api.js");
            await Promise.all([
                faceapi.nets.tinyFaceDetector.isLoaded || faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
                faceapi.nets.faceLandmark68TinyNet.isLoaded || faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL),
            ]);
            const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 });
            return async (canvas) => {
                const result = await faceapi.detectSingleFace(canvas, options).withFaceLandmarks(true);
                if (!result) return null;
                const points = result.landmarks.positions;
                const mean = (from, to) => {
                    let x = 0;
                    for (let i = from; i <= to; i += 1) x += points[i].x;
                    return x / (to - from + 1);
                };
                const eyeA = mean(36, 41);
                const eyeB = mean(42, 47);
                const nose = points[30].x;
                const box = result.detection.box;
                return {
                    yaw: (nose - (eyeA + eyeB) / 2) / Math.max(1e-6, Math.abs(eyeB - eyeA)),
                    // face should fill a fair part of the frame
                    small: box.width < canvas.width * 0.2,
                };
            };
        })().catch((error) => {
            trackerPromise = null; // let a later attempt try again
            throw error;
        });
    }
    return trackerPromise;
}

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
    const trackerRef = useRef(null);
    const runningRef = useRef(false);

    // starting | preparing | ready | center | left | right | back | done | failed | error
    const [phase, setPhase] = useState("starting");
    const [hint, setHint] = useState("");
    const [level, setLevel] = useState(0); // 0..1, how far the head has turned / how steady
    const [face, setFace] = useState("none"); // none | adjust | good  (oval colour)
    const [stepDone, setStepDone] = useState(false); // green tick
    const [error, setError] = useState("");
    const [progress, setProgress] = useState(0); // 0..3

    // ---- camera + landmark model ----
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
            } catch (err) {
                if (!mounted) return;
                setError(err?.name === "NotAllowedError"
                    ? "Camera permission is blocked. Allow the camera for this site and try again."
                    : err?.message || "The camera couldn't start.");
                setPhase("error");
                return;
            }

            if (mounted) await prepareRef.current();
        })();

        return () => {
            mounted = false;
            cancelledRef.current = true;
            streamRef.current?.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        };
    }, []);

    // Loads the head tracker. Without it there is no live check (a timed
    // capture can't tell whether the head really turned).
    const prepareRef = useRef(null);
    prepareRef.current = async () => {
        setPhase("preparing");
        setError("");
        try {
            const tracker = await Promise.race([
                loadTracker(),
                wait(PREPARE_TIMEOUT_MS).then(() => {
                    throw new Error("timeout");
                }),
            ]);
            // first run warms up the GPU; do it now so the check starts smoothly
            const canvas = canvasRef.current;
            const video = videoRef.current;
            if (canvas && video?.videoWidth) {
                canvas.width = Math.round(video.videoWidth * Math.min(1, FRAME_WIDTH / video.videoWidth));
                canvas.height = Math.round(video.videoHeight * Math.min(1, FRAME_WIDTH / video.videoWidth));
                canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
                await tracker(canvas).catch(() => null);
            }
            trackerRef.current = tracker;
            if (!cancelledRef.current) setPhase("ready");
        } catch {
            trackerRef.current = null;
            if (cancelledRef.current) return;
            setError("The live check couldn't load. Check your internet connection and try again.");
            setPhase("unavailable");
        }
    };

    /** Draws the current camera picture to the canvas. Returns the canvas. */
    const snap = useCallback(() => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || !video.videoWidth) return null;
        const scale = Math.min(1, FRAME_WIDTH / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height); // unmirrored
        return canvas;
    }, []);

    const frameFrom = (canvas, step) => ({
        step,
        base64: canvas.toDataURL("image/jpeg", FRAME_QUALITY).replace(/^data:image\/\w+;base64,/, ""),
        mimetype: "image/jpeg",
    });

    // ---- guided check, following the head ----
    const runTracked = useCallback(async (tracker) => {
        const frames = [];
        const look = async () => {
            const canvas = snap();
            if (!canvas) {
                await wait(100);
                return { canvas: null, face: null };
            }
            const face = await tracker(canvas).catch(() => null);
            return { canvas, face };
        };
        const fail = (message) => {
            setHint("");
            setLevel(0);
            setFace("none");
            setError(message);
            setPhase("failed");
            return null;
        };

        // 1. straight, steady, then one photo
        setPhase("center");
        setHint("Fit your face inside the oval");
        const done = async () => {
            setStepDone(true);
            setLevel(1);
            setFace("good");
            navigator.vibrate?.(35);
            await wait(STEP_DONE_MS);
            setStepDone(false);
        };

        let steady = 0;
        let centerYaw = 0;
        let started = performance.now();
        for (; ;) {
            if (cancelledRef.current) return null;
            if (performance.now() - started > CENTER_TIMEOUT_MS) {
                return fail("We couldn't see your face clearly. Face the camera in good light and try again.");
            }
            const { canvas, face } = await look();
            if (!face) {
                steady = 0;
                setLevel(0);
                setFace("none");
                setHint("Fit your face inside the oval");
                continue;
            }
            if (face.small) {
                steady = 0;
                setLevel(0);
                setFace("adjust");
                setHint("Come a little closer");
                continue;
            }
            if (Math.abs(face.yaw) > CENTER_MAX) {
                steady = 0;
                setLevel(0);
                setFace("adjust");
                setHint("Look straight at the camera");
                continue;
            }
            steady += 1;
            setFace("good");
            setLevel(steady / CENTER_STEADY);
            setHint("Hold still");
            if (steady >= CENTER_STEADY) {
                centerYaw = face.yaw;
                frames.push(frameFrom(canvas, "center"));
                break;
            }
        }
        setProgress(1);
        await done();

        // 2..4 turns
        for (let i = 0; i < steps.length; i += 1) {
            const step = steps[i];
            const sign = step === "left" ? 1 : -1;
            const other = LABEL[step === "left" ? "right" : "left"];
            setPhase(step);
            setHint("Slowly, like looking over your shoulder");
            setLevel(0);
            setFace("adjust");
            let got = 0;
            started = performance.now();
            while (got < TURN_FRAMES) {
                if (cancelledRef.current) return null;
                if (performance.now() - started > TURN_TIMEOUT_MS) {
                    return fail(`We didn't see your head turn to your ${LABEL[step].toLowerCase()}. Try again, and turn a little further.`);
                }
                const { canvas, face } = await look();
                if (!face) {
                    // a strong turn can lose the face for a moment; keep the frames we have
                    setFace(got ? "good" : "none");
                    setHint(got ? "Hold it there" : "Keep your face in view");
                    continue;
                }
                const turned = sign * (face.yaw - centerYaw);
                if (turned <= -WRONG_WAY) {
                    setLevel(0);
                    setFace("wrong");
                    setHint(`Other way: turn to your ${LABEL[step]}, not ${other}`);
                    continue;
                }
                setLevel(Math.max(0, Math.min(1, turned / TURN_TARGET)));
                if (turned >= TURN_TARGET && sign * face.yaw >= TURN_MIN_ABS) {
                    frames.push(frameFrom(canvas, step));
                    got += 1;
                    setFace("good");
                    setHint("Hold it there");
                } else {
                    setFace("adjust");
                    setHint(turned > TURN_TARGET * 0.4 ? "A little more…" : "Slowly, like looking over your shoulder");
                }
            }
            setProgress(2 + i);
            await done();

            if (i < steps.length - 1) {
                setPhase("back");
                setHint("");
                setLevel(0);
                setFace("adjust");
                started = performance.now();
                for (; ;) {
                    if (cancelledRef.current) return null;
                    if (performance.now() - started > BACK_TIMEOUT_MS) break; // the server checks order anyway
                    const { face } = await look();
                    if (face && Math.abs(face.yaw - centerYaw) <= BACK_MAX) break;
                }
            }
        }
        return frames;
    }, [snap, steps]);

    const run = useCallback(async () => {
        if (runningRef.current) return;
        runningRef.current = true;
        setError("");
        setProgress(0);
        setLevel(0);
        try {
            if (!trackerRef.current) return;
            const frames = await runTracked(trackerRef.current);
            if (!frames || cancelledRef.current) return;
            setPhase("done");
            setHint("");
            setLevel(0);
            if (frames.length < 3) {
                setError("The camera didn't give us enough frames. Try again.");
                setPhase("failed");
                return;
            }
            onComplete?.(frames);
        } finally {
            runningRef.current = false;
        }
    }, [onComplete, runTracked]);

    const prompt = (() => {
        if (phase === "starting") return { title: "Starting camera…", hint: "" };
        if (phase === "preparing") return { title: "Getting ready…", hint: "One moment" };
        if (phase === "ready") return { title: "Quick live check", hint: `Look at the camera, then turn your head ${LABEL[steps[0]].toLowerCase()} and ${LABEL[steps[1]].toLowerCase()} when asked.` };
        if (phase === "center") return { title: "Look straight at the camera", hint };
        if (phase === "left" || phase === "right") return { title: `Turn your head to your ${LABEL[phase]}`, hint };
        if (phase === "back") return { title: "Back to the centre", hint: "" };
        if (phase === "done") return { title: busy ? "Checking…" : "Done", hint: statusMessage || "Verifying it's really you" };
        if (phase === "failed") return { title: "Let's try that again", hint: error };
        if (phase === "unavailable") return { title: "Live check unavailable", hint: error };
        return { title: "Camera problem", hint: error };
    })();

    const arrow = phase === "left" ? "left" : phase === "right" ? "right" : null;
    const tracking = phase === "center" || phase === "left" || phase === "right" || phase === "back";
    const ringTone = stepDone ? "good" : face;

    return (
        <div className={styles.wrap}>
            <div className={`${styles.stage} ${arrow ? styles[`turn_${arrow}`] : ""}`}>
                <video ref={videoRef} className={styles.video} playsInline muted autoPlay />
                <canvas ref={canvasRef} hidden />
                <span className={`${styles.oval} ${tracking ? styles[`oval_${ringTone}`] : ""}`} aria-hidden="true" />

                {/* progress ring on the oval: fills toward the side to turn to (preview is mirrored) */}
                {tracking && (
                    <svg
                        key={phase}
                        className={`${styles.ring} ${arrow === "left" ? styles.ringLeft : ""}`}
                        viewBox="0 0 300 400"
                        aria-hidden="true"
                    >
                        <path
                            d="M150 4 A146 196 0 1 1 150 396 A146 196 0 1 1 150 4"
                            pathLength="100"
                            className={`${styles.ringFill} ${styles[`ring_${ringTone}`]}`}
                            style={{ strokeDasharray: `${Math.round(level * 100)} 100` }}
                        />
                    </svg>
                )}

                {arrow && !stepDone && (
                    <span className={`${styles.arrow} ${styles[`arrow_${arrow}`]}`} aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="56" height="56">
                            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </span>
                )}

                {stepDone && (
                    <span className={styles.tick} aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="44" height="44">
                            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </span>
                )}

                {phase === "failed" && (
                    <span className={styles.cross} aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="40" height="40">
                            <path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                        </svg>
                    </span>
                )}

                {(phase === "done" || phase === "starting" || phase === "preparing") && (
                    <span className={styles.busy} aria-hidden="true">
                        <span className={styles.spinner} />
                    </span>
                )}
            </div>

            <div className={styles.copy} role="status" aria-live="polite">
                <strong>{prompt.title}</strong>
                {prompt.hint && <span>{prompt.hint}</span>}
            </div>

            <ol className={styles.steps} aria-label="Steps">
                {[
                    { key: "center", label: "Straight" },
                    { key: steps[0], label: LABEL[steps[0]].charAt(0) + LABEL[steps[0]].slice(1).toLowerCase() },
                    { key: steps[1], label: LABEL[steps[1]].charAt(0) + LABEL[steps[1]].slice(1).toLowerCase() },
                ].map((item, i) => {
                    const state = progress > i ? "done" : phase === "failed" && progress === i ? "failed" : (tracking && progress === i ? "now" : "");
                    return (
                        <li key={item.key} className={state ? styles[`step_${state}`] : ""} aria-current={state === "now" ? "step" : undefined}>
                            <span aria-hidden="true">{state === "done" ? "✓" : state === "failed" ? "✕" : i + 1}</span>
                            {item.label}
                        </li>
                    );
                })}
            </ol>

            <div className={styles.actions}>
                <button type="button" className={styles.secondary} onClick={onCancel} disabled={busy}>
                    Back
                </button>
                {phase === "ready" && (
                    <button type="button" className={styles.primary} onClick={() => void run()}>
                        Start
                    </button>
                )}
                {phase === "failed" && (
                    <button type="button" className={styles.primary} onClick={() => void run()}>
                        Try again
                    </button>
                )}
                {phase === "unavailable" && (
                    <button type="button" className={styles.primary} onClick={() => void prepareRef.current()}>
                        Try again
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