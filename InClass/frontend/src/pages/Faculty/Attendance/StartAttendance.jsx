import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import apiClient from "../../../utils/apiClient";
import { useTheme } from "../../../contexts/ThemeContext";
import {
    DURATION_OPTIONS,
    RADIUS_OPTIONS,
    apiError,
    formatDuration,
    getCurrentPosition,
    loadPrefs,
    rememberActiveSession,
    savePrefs,
} from "./attendanceUtils";
import styles from "./Attendance.module.css";

const StartAttendance = () => {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const { isDarkMode, toggleTheme } = useTheme();

    const prefs = useMemo(loadPrefs, []);
    const [courses, setCourses] = useState([]);
    const [loadingCourses, setLoadingCourses] = useState(true);
    const [courseError, setCourseError] = useState("");
    const [courseId, setCourseId] = useState(params.get("course") || "");
    const [duration, setDuration] = useState(prefs.duration);
    const [useLocation, setUseLocation] = useState(prefs.useLocation);
    const [radius, setRadius] = useState(prefs.radius);
    const [position, setPosition] = useState(null);
    const [locating, setLocating] = useState(false);
    const [locationError, setLocationError] = useState("");
    const [starting, setStarting] = useState(false);
    const [startError, setStartError] = useState("");
    const [runningSessionId, setRunningSessionId] = useState(null);

    useEffect(() => {
        document.title = "Take attendance · InClass";
    }, []);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await apiClient.get("/faculty/my-courses");
                if (cancelled) return;
                const list = Array.isArray(res.data) ? res.data : [];
                setCourses(list);
                setCourseId((current) => {
                    if (current && list.some((c) => String(c.id) === String(current))) return String(current);
                    return list.length === 1 ? String(list[0].id) : "";
                });
            } catch (error) {
                if (!cancelled) setCourseError(apiError(error, "Couldn't load your courses."));
            } finally {
                if (!cancelled) setLoadingCourses(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const locate = async () => {
        setLocating(true);
        setLocationError("");
        try {
            setPosition(await getCurrentPosition());
        } catch (error) {
            setPosition(null);
            setLocationError(error.message);
        } finally {
            setLocating(false);
        }
    };

    // Read the location as soon as the switch is turned on
    useEffect(() => {
        if (useLocation && !position && !locating && !locationError) locate();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [useLocation]);

    const course = courses.find((c) => String(c.id) === String(courseId));
    const courseHasLiveSession = Boolean(course?.has_active_session);
    const canStart =
        Boolean(course) && !starting && !courseHasLiveSession && (!useLocation || Boolean(position));

    const start = async () => {
        if (!canStart) return;
        setStarting(true);
        setStartError("");
        setRunningSessionId(null);
        savePrefs({ duration, useLocation, radius });
        try {
            const body = { class_id: Number(course.id), duration_seconds: duration };
            if (useLocation && position) {
                body.latitude = position.latitude;
                body.longitude = position.longitude;
                body.radius_m = radius;
            }
            const res = await apiClient.post("/faculty/start-session", body);
            const session = res.data.session;
            rememberActiveSession(session, course.title);
            navigate(`/faculty/sessions/${session.id}`, { replace: true, state: { fresh: true } });
        } catch (error) {
            if (error?.response?.status === 409 && error.response.data?.session?.id) {
                setRunningSessionId(error.response.data.session.id);
                setStartError("A session is already running for this course.");
            } else {
                setStartError(apiError(error, "Couldn't start the session. Try again."));
            }
            setStarting(false);
        }
    };

    const openRunning = async () => {
        // has_active_session from the course list doesn't carry the id; ask the server.
        try {
            const res = await apiClient.get("/faculty/sessions");
            const live = (res.data || []).find(
                (s) => s.is_active && String(s.course_id) === String(course.id),
            );
            if (live) navigate(`/faculty/sessions/${live.id}`);
            else setStartError("That session has just ended. You can start a new one.");
        } catch (error) {
            setStartError(apiError(error, "Couldn't open the running session."));
        }
    };

    return (
        <div className={`${styles.page} ${isDarkMode ? styles.dark : ""}`}>
            <header className={styles.topbar}>
                <Link to="/faculty/dashboard" className={styles.backLink}>
                    <i className="bx bx-chevron-left" aria-hidden="true" />
                    Dashboard
                </Link>
                <button
                    type="button"
                    className={styles.iconButton}
                    onClick={toggleTheme}
                    aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
                >
                    <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} aria-hidden="true" />
                </button>
            </header>

            <main className={styles.startMain}>
                <div className={styles.startHead}>
                    <h1 className={styles.startTitle}>Take attendance</h1>
                    <p className={styles.startLead}>
                        The code appears on the next screen. Show it on the projector. The timer
                        starts the moment you tap Start, and anyone who hasn't checked in when it
                        ends is marked absent.
                    </p>
                </div>

                {/* 1. Course */}
                <section className={styles.block} aria-labelledby="course-label">
                    <h2 id="course-label" className={styles.blockTitle}>
                        <span className={styles.stepNo}>1</span> Course
                    </h2>

                    {loadingCourses && <div className={styles.skeletonRow} aria-busy="true" />}

                    {!loadingCourses && courseError && (
                        <p className={styles.inlineError} role="alert">
                            {courseError}
                        </p>
                    )}

                    {!loadingCourses && !courseError && courses.length === 0 && (
                        <div className={styles.emptyBox}>
                            <p>You don't have any courses yet.</p>
                            <Link to="/faculty/courses" className={styles.secondaryButton}>
                                Add a course
                            </Link>
                        </div>
                    )}

                    {courses.length > 0 && (
                        <div className={styles.courseList} role="radiogroup" aria-labelledby="course-label">
                            {courses.map((c) => {
                                const selected = String(c.id) === String(courseId);
                                return (
                                    <button
                                        key={c.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={selected}
                                        className={`${styles.courseOption} ${selected ? styles.courseOptionOn : ""}`}
                                        onClick={() => {
                                            setCourseId(String(c.id));
                                            setStartError("");
                                            setRunningSessionId(null);
                                        }}
                                    >
                                        <span className={styles.radioDot} aria-hidden="true" />
                                        <span className={styles.courseText}>
                                            <span className={styles.courseName}>{c.title}</span>
                                            <span className={styles.courseMeta}>
                                                {c.course_code}
                                                {" · "}
                                                {c.student_count} student{c.student_count === 1 ? "" : "s"}
                                            </span>
                                        </span>
                                        {c.has_active_session && <span className={styles.livePill}>Live now</span>}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {course && course.student_count === 0 && (
                        <p className={styles.hint}>
                            No approved students in this course yet, so nobody can check in.
                        </p>
                    )}
                </section>

                {/* 2. Timer */}
                <section className={styles.block} aria-labelledby="timer-label">
                    <h2 id="timer-label" className={styles.blockTitle}>
                        <span className={styles.stepNo}>2</span> Time to check in
                    </h2>
                    <div className={styles.chips} role="radiogroup" aria-labelledby="timer-label">
                        {DURATION_OPTIONS.map((d) => (
                            <button
                                key={d}
                                type="button"
                                role="radio"
                                aria-checked={duration === d}
                                className={`${styles.chip} ${duration === d ? styles.chipOn : ""}`}
                                onClick={() => setDuration(d)}
                            >
                                {formatDuration(d)}
                            </button>
                        ))}
                    </div>
                    <p className={styles.hint}>
                        Face check takes a few seconds per student. 60 s suits most classes; give
                        large classes 90 s or more.
                    </p>
                </section>

                {/* 3. Location */}
                <section className={styles.block} aria-labelledby="loc-label">
                    <div className={styles.switchRow}>
                        <h2 id="loc-label" className={styles.blockTitle}>
                            <span className={styles.stepNo}>3</span> Only this room
                            <span className={styles.optional}>optional</span>
                        </h2>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={useLocation}
                            aria-labelledby="loc-label"
                            className={`${styles.switch} ${useLocation ? styles.switchOn : ""}`}
                            onClick={() => {
                                setUseLocation((v) => !v);
                                setLocationError("");
                            }}
                        >
                            <span className={styles.switchKnob} />
                        </button>
                    </div>
                    <p className={styles.hint}>
                        Uses this device's location as the centre of the classroom. Students
                        checking in from outside it are flagged for you to review.
                    </p>

                    {useLocation && (
                        <div className={styles.locationBox}>
                            <div className={styles.locationStatus} aria-live="polite">
                                {locating && (
                                    <>
                                        <span className={styles.spinner} aria-hidden="true" /> Finding your location…
                                    </>
                                )}
                                {!locating && position && (
                                    <>
                                        <i className={`bx bx-current-location ${styles.okIcon}`} aria-hidden="true" />
                                        Location set
                                        <span className={styles.muted}>· accurate to about {Math.round(position.accuracy)} m</span>
                                    </>
                                )}
                                {!locating && locationError && (
                                    <span className={styles.inlineError} role="alert">
                                        {locationError}
                                    </span>
                                )}
                                {!locating && (
                                    <button type="button" className={styles.textButton} onClick={locate}>
                                        {position ? "Update" : "Try again"}
                                    </button>
                                )}
                            </div>
                            {position && position.accuracy > 100 && (
                                <p className={styles.warnNote}>
                                    This reading is rough. A phone near a window gives a better centre
                                    than a desktop PC.
                                </p>
                            )}

                            <div className={styles.radiusRow}>
                                <span id="radius-label" className={styles.radiusLabel}>
                                    Room radius
                                </span>
                                <div className={styles.chips} role="radiogroup" aria-labelledby="radius-label">
                                    {RADIUS_OPTIONS.map((r) => (
                                        <button
                                            key={r}
                                            type="button"
                                            role="radio"
                                            aria-checked={radius === r}
                                            className={`${styles.chip} ${radius === r ? styles.chipOn : ""}`}
                                            onClick={() => setRadius(r)}
                                        >
                                            {r} m
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}
                </section>

                {startError && (
                    <div className={styles.errorBanner} role="alert">
                        <span>{startError}</span>
                        {runningSessionId && (
                            <button
                                type="button"
                                className={styles.secondaryButton}
                                onClick={() => navigate(`/faculty/sessions/${runningSessionId}`)}
                            >
                                Open it
                            </button>
                        )}
                    </div>
                )}
            </main>

            <div className={styles.startBar}>
                <div className={styles.startBarInner}>
                    {courseHasLiveSession ? (
                        <>
                            <p className={styles.startSummary}>
                                <strong>{course.title}</strong> already has a session running.
                            </p>
                            <button type="button" className={styles.primaryButton} onClick={openRunning}>
                                Open live screen
                            </button>
                        </>
                    ) : (
                        <>
                            <p className={styles.startSummary}>
                                {course ? (
                                    <>
                                        <strong>{course.title}</strong> · {formatDuration(duration)}
                                        {useLocation ? ` · ${radius} m` : ""}
                                    </>
                                ) : (
                                    "Choose a course"
                                )}
                            </p>
                            <button
                                type="button"
                                className={styles.primaryButton}
                                onClick={start}
                                disabled={!canStart}
                            >
                                {starting ? (
                                    <>
                                        <span className={styles.spinner} aria-hidden="true" /> Starting…
                                    </>
                                ) : (
                                    <>
                                        <i className="bx bx-play" aria-hidden="true" /> Start
                                    </>
                                )}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default StartAttendance;