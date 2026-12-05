import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import StudentShell, { StudentToasts } from "../../components/student/StudentShell";

import styles from "./CourseRegistration.module.css";

const errorMessage = (error, fallback) =>
  error.response?.data?.error?.message ||
  error.response?.data?.message ||
  (typeof error.response?.data?.error === "string" ? error.response.data.error : null) ||
  fallback;

const STATUS_BADGE = {
  approved: { label: "Enrolled", className: "badgeEnrolled", icon: "bx-check-double" },
  pending: { label: "Waiting for approval", className: "badgePending", icon: "bx-time" },
  rejected: { label: "Declined", className: "badgeDeclined", icon: "bx-x" },
};

// Student "Courses": two tabs.
//   My courses   joined, waiting for approval, declined
//   Find courses every course in your institution, tap to ask to join
const CourseRegistration = () => {
  const [params, setParams] = useSearchParams();
  const [myCourses, setMyCourses] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [catalog, setCatalog] = useState(null);
  const [selectedCourses, setSelectedCourses] = useState(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [userName, setUserName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [showOtherDepartments, setShowOtherDepartments] = useState(false);

  const showToast = useCallback((message, type = "info") => {
    const id = Date.now() + Math.random();
    setToasts((previous) => [...previous, { id, message, type, show: true }]);
    setTimeout(() => {
      setToasts((previous) => previous.filter((toast) => toast.id !== id));
    }, 5000);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [{ data }, profile, mine] = await Promise.all([
        apiClient.get("/student/course-catalog"),
        apiClient.get("/auth/profile").catch(() => null),
        apiClient.get("/student/my-courses").catch(() => null),
      ]);
      setCatalog(data);
      setMyCourses(mine?.data?.courses || []);
      setUserName(profile?.data?.name || "");
    } catch (error) {
      setLoadError(errorMessage(error, "We couldn't load the courses."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const faculty = useMemo(() => catalog?.faculty || [], [catalog]);

  const toggleCourseSelection = useCallback((courseId) => {
    setSelectedCourses((previous) => {
      const next = new Set(previous);
      if (next.has(courseId)) next.delete(courseId);
      else next.add(courseId);
      return next;
    });
  }, []);

  // search across faculty name, email, department and course name/code
  const matches = useCallback(
    (member) => {
      const query = searchQuery.trim().toLowerCase();
      if (!query) return member;
      const facultyText = `${member.name} ${member.email} ${member.departmentName || ""}`.toLowerCase();
      if (facultyText.includes(query)) return member;
      const courses = member.courses.filter((course) =>
        `${course.courseName} ${course.courseCode || ""}`.toLowerCase().includes(query),
      );
      return courses.length ? { ...member, courses } : null;
    },
    [searchQuery],
  );

  const { ownDepartment, otherDepartments } = useMemo(() => {
    const own = [];
    const others = new Map();
    faculty.forEach((member) => {
      const visible = matches(member);
      if (!visible) return;
      if (member.sameDepartment) {
        own.push(visible);
      } else {
        const key = member.departmentName || "Other";
        others.set(key, [...(others.get(key) || []), visible]);
      }
    });
    return {
      ownDepartment: own,
      otherDepartments: [...others.entries()].sort(([a], [b]) => a.localeCompare(b)),
    };
  }, [faculty, matches]);

  const counts = useMemo(() => {
    let courses = 0;
    let enrolled = 0;
    let pending = 0;
    faculty.forEach((member) =>
      member.courses.forEach((course) => {
        courses += 1;
        if (course.myStatus === "approved") enrolled += 1;
        if (course.myStatus === "pending") pending += 1;
      }),
    );
    return { courses, enrolled, pending };
  }, [faculty]);

  const handleSubmit = useCallback(async () => {
    if (selectedCourses.size === 0) {
      showToast("Select at least one course to continue.", "warning");
      return;
    }

    setSubmitting(true);
    const ids = Array.from(selectedCourses);
    const results = await Promise.allSettled(
      ids.map((courseId) => apiClient.post("/registrations", { courseId })),
    );
    setSubmitting(false);

    const failed = results.filter((r) => r.status === "rejected");
    const sent = results.length - failed.length;

    if (sent > 0) {
      showToast(
        `Request sent for ${sent} course${sent === 1 ? "" : "s"}. Your faculty will approve it.`,
        "success",
      );
    }
    if (failed.length > 0) {
      showToast(errorMessage(failed[0].reason, "Some requests couldn't be sent."), "error");
    }

    setSelectedCourses(new Set());
    void loadCatalog();
  }, [selectedCourses, showToast, loadCatalog]);

  const count = selectedCourses.size;

  // Default tab: "My courses" once you have any, otherwise "Find courses"
  const tab = params.get("tab") || ((myCourses || []).length ? "my" : "find");
  const setTab = (next) => {
    const p = new URLSearchParams(params);
    p.set("tab", next);
    setParams(p, { replace: true });
  };
  const mine = useMemo(() => {
    const list = myCourses || [];
    return {
      enrolled: list.filter((c) => c.status === "approved"),
      waiting: list.filter((c) => c.status === "pending"),
      declined: list.filter((c) => c.status === "rejected"),
    };
  }, [myCourses]);

  const myRow = (course, extra) => (
    <li key={course.registrationId}>
      {course.status === "approved" ? (
        <Link to={`/student/attendance/${course.courseId}`} className={styles.myRow}>
          <span className={styles.myCode}>{course.courseCode}</span>
          <span className={styles.myText}>
            <strong>{course.courseName}</strong>
            <small>{course.facultyName}</small>
          </span>
          {extra}
          <i className="bx bx-chevron-right" aria-hidden="true" />
        </Link>
      ) : (
        <div className={styles.myRow}>
          <span className={styles.myCode}>{course.courseCode}</span>
          <span className={styles.myText}>
            <strong>{course.courseName}</strong>
            <small>{course.facultyName}</small>
          </span>
          {extra}
        </div>
      )}
    </li>
  );

  const renderFaculty = (member) => (
    <article key={member.id} className={styles.facultyCard}>
      <div className={styles.facultyHeader}>
        <span className={styles.facultyAvatar}>
          {member.name?.replace(/^(dr|prof)\.?\s+/i, "").charAt(0)?.toUpperCase() || "F"}
        </span>
        <div className={styles.facultyDetails}>
          <h3>{member.name || "Faculty"}</h3>
          <p>
            {[member.designation, member.sameDepartment ? null : member.departmentName]
              .filter(Boolean)
              .join(" · ") || member.email}
          </p>
        </div>
        <span className={styles.courseCount}>
          {member.courses.length} course{member.courses.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className={styles.courseList}>
        {member.courses.length > 0 ? (
          member.courses.map((course) => {
            const status = course.myStatus;
            const badge = STATUS_BADGE[status];
            const locked = status === "approved" || status === "pending";
            const isSelected = selectedCourses.has(course.id);

            return (
              <button
                key={course.id}
                type="button"
                className={`${styles.courseItem} ${isSelected ? styles.courseSelected : ""} ${locked ? styles.courseLocked : ""}`}
                onClick={() => !locked && toggleCourseSelection(course.id)}
                disabled={locked}
                aria-pressed={locked ? undefined : isSelected}
              >
                <span
                  className={`${styles.check} ${isSelected ? styles.checkOn : ""} ${status === "approved" ? styles.checkEnrolled : ""} ${status === "pending" ? styles.checkPending : ""}`}
                >
                  {status === "approved" ? (
                    <i className="bx bx-check-double" aria-hidden="true" />
                  ) : status === "pending" ? (
                    <i className="bx bx-time" aria-hidden="true" />
                  ) : isSelected ? (
                    <i className="bx bx-check" aria-hidden="true" />
                  ) : null}
                </span>

                <span className={styles.courseText}>
                  <strong>{course.courseName}</strong>
                  <small>
                    {[course.courseCode, course.studentCount ? `${course.studentCount} enrolled` : null]
                      .filter(Boolean)
                      .join(" · ")}
                    {status === "rejected" && " · Tap to request again"}
                  </small>
                </span>

                {badge && (
                  <span className={`${styles.badge} ${styles[badge.className]}`}>{badge.label}</span>
                )}
              </button>
            );
          })
        ) : (
          <div className={styles.noCourses}>
            <i className="bx bx-info-circle" aria-hidden="true" />
            <span>No courses added by this faculty member yet.</span>
          </div>
        )}
      </div>
    </article>
  );

  const searching = Boolean(searchQuery.trim());
  const otherCount = otherDepartments.reduce((sum, [, list]) => sum + list.length, 0);
  const showOthers = showOtherDepartments || searching || ownDepartment.length === 0;

  return (
    <StudentShell active="courses" userName={userName}>
      <StudentToasts toasts={toasts} onRemove={removeToast} />

      <header className={styles.pageHeader}>
        <span className={styles.eyebrow}>This semester</span>
        <h1>Courses</h1>
        <p>
          {tab === "find"
            ? "Pick the courses you attend. Each request goes to that faculty member for approval."
            : "The courses you're in, and the ones waiting for your faculty to approve."}
        </p>
      </header>

      <div className={styles.tabs} role="tablist" aria-label="Courses">
        {[
          { key: "my", label: "My courses", n: (myCourses || []).filter((c) => c.status !== "rejected").length },
          { key: "find", label: "Find courses" },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`${styles.tab} ${tab === t.key ? styles.tabOn : ""}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
            {t.n ? <span className={styles.tabCount}>{t.n}</span> : null}
          </button>
        ))}
      </div>

      {tab === "my" && !loading && !loadError ? (
        (myCourses || []).length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <i className="bx bx-book-open" aria-hidden="true" />
            </span>
            <h3>No courses yet</h3>
            <p>Find the courses you attend and ask to join. Your faculty approves each request.</p>
            <button type="button" onClick={() => setTab("find")}>
              Find courses
            </button>
          </div>
        ) : (
          <>
            {mine.enrolled.length > 0 && (
              <section className={styles.group} aria-labelledby="my-enrolled">
                <h2 id="my-enrolled" className={styles.groupTitle}>
                  Enrolled <span>{mine.enrolled.length}</span>
                </h2>
                <ul className={styles.myList}>
                  {mine.enrolled.map((c) =>
                    myRow(
                      c,
                      <span className={styles.myPct}>
                        <strong>{c.percentage === null ? "–" : `${c.percentage}%`}</strong>
                        <small>{c.sessionsHeld ? `${c.present}/${c.sessionsHeld}` : "No classes"}</small>
                      </span>,
                    ),
                  )}
                </ul>
              </section>
            )}
            {mine.waiting.length > 0 && (
              <section className={styles.group} aria-labelledby="my-waiting">
                <h2 id="my-waiting" className={styles.groupTitle}>
                  Waiting for approval <span>{mine.waiting.length}</span>
                </h2>
                <ul className={styles.myList}>
                  {mine.waiting.map((c) =>
                    myRow(
                      c,
                      <span className={`${styles.badge} ${styles.badgePending}`}>
                        <i className="bx bx-time" aria-hidden="true" />
                        Sent{" "}
                        {new Date(c.requestedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                      </span>,
                    ),
                  )}
                </ul>
              </section>
            )}
            {mine.declined.length > 0 && (
              <section className={styles.group} aria-labelledby="my-declined">
                <h2 id="my-declined" className={styles.groupTitle}>
                  Declined or removed <span>{mine.declined.length}</span>
                </h2>
                <ul className={styles.myList}>
                  {mine.declined.map((c) =>
                    myRow(
                      c,
                      <span className={`${styles.badge} ${styles.badgeDeclined}`} title={c.rejectionReason || undefined}>
                        {c.rejectionReason || "Declined"}
                      </span>,
                    ),
                  )}
                </ul>
                <p className={styles.groupHint}>You can ask again from Find courses.</p>
              </section>
            )}
          </>
        )
      ) : loading ? (
        <div className={styles.loadingBlock}>
          <div className={styles.spinner} />
          <p>Loading available courses…</p>
        </div>
      ) : loadError ? (
        <div className={styles.empty} role="alert">
          <span className={styles.emptyIcon}>
            <i className="bx bx-wifi-off" aria-hidden="true" />
          </span>
          <h3>Courses unavailable</h3>
          <p>{loadError}</p>
          <button type="button" onClick={() => void loadCatalog()}>
            Try again
          </button>
        </div>
      ) : catalog?.reason === "NO_COLLEGE" ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon}>
            <i className="bx bx-buildings" aria-hidden="true" />
          </span>
          <h3>Your institution isn't set</h3>
          <p>Courses are listed by institution. Ask your institute to update your account.</p>
        </div>
      ) : (
        <>
          <section className={styles.context} aria-label="Registration summary">
            <div className={styles.contextDept}>
              <span className={styles.contextIcon}>
                <i className="bx bx-buildings" aria-hidden="true" />
              </span>
              <div>
                <small>Your department</small>
                <strong>{catalog?.department || "Not set"}</strong>
                {catalog?.college && <em>{catalog.college}</em>}
                {!catalog?.department && (
                  <Link to="/student/profile" className={styles.contextLink}>
                    Set it in your profile
                  </Link>
                )}
              </div>
            </div>

            <div className={styles.stats}>
              <div>
                <strong>{faculty.length}</strong>
                <span>Faculty</span>
              </div>
              <div>
                <strong>{counts.enrolled}</strong>
                <span>Enrolled</span>
              </div>
              <div>
                <strong>{counts.pending}</strong>
                <span>Waiting</span>
              </div>
            </div>
          </section>

          <label className={styles.searchBox}>
            <i className="bx bx-search" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search course, code, faculty or department"
              aria-label="Search courses and faculty"
            />
          </label>

          {faculty.length === 0 ? (
            <div className={styles.empty}>
              <span className={styles.emptyIcon}>
                <i className="bx bx-book-open" aria-hidden="true" />
              </span>
              <h3>No faculty yet</h3>
              <p>
                No faculty from {catalog?.college || "your institution"} has joined InClass yet, or
                their accounts are still waiting for approval.
              </p>
            </div>
          ) : ownDepartment.length === 0 && otherCount === 0 ? (
            <div className={styles.empty}>
              <span className={styles.emptyIcon}>
                <i className="bx bx-search-alt" aria-hidden="true" />
              </span>
              <h3>No matching courses</h3>
              <p>Nothing matches “{searchQuery}”.</p>
              <button type="button" onClick={() => setSearchQuery("")}>
                Clear search
              </button>
            </div>
          ) : (
            <>
              {ownDepartment.length > 0 && (
                <section className={styles.group} aria-labelledby="own-dept">
                  <h2 id="own-dept" className={styles.groupTitle}>
                    {catalog?.department || "Your department"}
                    <span>{ownDepartment.length}</span>
                  </h2>
                  <div className={styles.facultyGrid}>{ownDepartment.map(renderFaculty)}</div>
                </section>
              )}

              {otherCount > 0 && (
                <section className={styles.group} aria-labelledby="other-dept">
                  <div className={styles.groupHead}>
                    <h2 id="other-dept" className={styles.groupTitle}>
                      Other departments
                      <span>{otherCount}</span>
                    </h2>
                    {!searching && ownDepartment.length > 0 && (
                      <button
                        type="button"
                        className={styles.groupToggle}
                        onClick={() => setShowOtherDepartments((v) => !v)}
                        aria-expanded={showOthers}
                      >
                        {showOthers ? "Hide" : "Show"}
                        <i className={`bx ${showOthers ? "bx-chevron-up" : "bx-chevron-down"}`} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {!showOthers && (
                    <p className={styles.groupHint}>
                      Electives and courses taught by faculty of other departments in {catalog?.college}.
                    </p>
                  )}
                  {showOthers &&
                    otherDepartments.map(([department, list]) => (
                      <div key={department} className={styles.subGroup}>
                        <h3 className={styles.subGroupTitle}>{department}</h3>
                        <div className={styles.facultyGrid}>{list.map(renderFaculty)}</div>
                      </div>
                    ))}
                </section>
              )}
            </>
          )}

          {tab === "find" && counts.courses > 0 && (
            <div className={styles.registrationBar}>
              <div className={styles.barInner}>
                <div className={styles.selectionStatus}>
                  <span className={`${styles.selectionBadge} ${count > 0 ? styles.selectionBadgeActive : ""}`}>
                    {count}
                  </span>
                  <div>
                    <strong>
                      {count === 0 ? "No courses selected" : `${count} course${count === 1 ? "" : "s"} selected`}
                    </strong>
                    <small>{count === 0 ? "Tap courses to select" : "Ready to send for approval"}</small>
                  </div>
                </div>

                <button
                  type="button"
                  className={styles.submitButton}
                  onClick={() => void handleSubmit()}
                  disabled={submitting || count === 0}
                >
                  {submitting ? (
                    <>
                      <span className={styles.btnSpinner} />
                      <span>Sending…</span>
                    </>
                  ) : (
                    <>
                      <span>Send request</span>
                      <i className="bx bx-right-arrow-alt" aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

        </>
      )}
    </StudentShell>
  );
};

export default React.memo(CourseRegistration);