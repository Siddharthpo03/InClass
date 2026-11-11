import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import StudentShell, { StudentToasts } from "../../components/student/StudentShell";

import styles from "./CourseRegistration.module.css";

const getCourseName = (course) =>
  course.courseName || course.course_name || course.title || "Unnamed course";

const getCourseCode = (course) =>
  course.courseCode || course.course_code || "No code";

const CourseRegistration = () => {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [faculty, setFaculty] = useState([]);
  const [selectedCourses, setSelectedCourses] = useState(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [userProfile, setUserProfile] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [existingRegistrations, setExistingRegistrations] = useState([]);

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

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const [response, regRes] = await Promise.all([
          apiClient.get("/auth/profile"),
          apiClient
            .get("/registrations/my-registrations")
            .catch(() => ({ data: { registrations: [] } })),
        ]);

        if (regRes?.data?.registrations) {
          setExistingRegistrations(regRes.data.registrations);
        }

        setUserProfile(response.data);
      } catch (error) {
        console.error("Failed to fetch profile:", error);
        showToast("Failed to load your profile.", "error");
        setLoading(false);
      }
    };

    void fetchProfile();
  }, [showToast]);

  useEffect(() => {
    if (!userProfile) return;

    const fetchFaculty = async () => {
      setLoading(true);

      try {
        const collegeId = userProfile.college_id || userProfile.collegeId;
        const departmentId = userProfile.department_id || userProfile.departmentId;

        if (!collegeId || !departmentId) {
          showToast(
            "College and department information is required before registering for courses.",
            "error",
          );
          setFaculty([]);
          return;
        }

        const response = await apiClient.get(
          `/faculty/list?collegeId=${collegeId}&departmentId=${departmentId}`,
        );
        const facultyList = response.data?.faculty || response.data || [];

        if (!Array.isArray(facultyList)) {
          showToast("The server returned an invalid faculty list.", "error");
          setFaculty([]);
          return;
        }

        const facultyWithCourses = await Promise.all(
          facultyList.map(async (facultyMember) => {
            try {
              const coursesResponse = await apiClient.get(
                `/faculty/${facultyMember.id}/courses`,
              );
              const courses = coursesResponse.data?.courses || coursesResponse.data || [];
              return { ...facultyMember, courses: Array.isArray(courses) ? courses : [] };
            } catch (error) {
              console.error(`Failed to fetch courses for faculty ${facultyMember.id}:`, error);
              return { ...facultyMember, courses: [] };
            }
          }),
        );

        setFaculty(facultyWithCourses);
      } catch (error) {
        console.error("Failed to fetch faculty:", error);
        showToast(error.response?.data?.message || "Failed to load available courses.", "error");
      } finally {
        setLoading(false);
      }
    };

    void fetchFaculty();
  }, [userProfile, showToast]);

  const toggleCourseSelection = useCallback((courseId) => {
    setSelectedCourses((previous) => {
      const next = new Set(previous);
      if (next.has(courseId)) next.delete(courseId);
      else next.add(courseId);
      return next;
    });
  }, []);

  const filteredFaculty = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return faculty;

    return faculty
      .map((facultyMember) => {
        const facultyMatches =
          facultyMember.name?.toLowerCase().includes(query) ||
          facultyMember.email?.toLowerCase().includes(query);

        if (facultyMatches) return facultyMember;

        const matchingCourses = (facultyMember.courses || []).filter((course) =>
          `${getCourseName(course)} ${getCourseCode(course)}`.toLowerCase().includes(query),
        );

        return matchingCourses.length > 0
          ? { ...facultyMember, courses: matchingCourses }
          : null;
      })
      .filter(Boolean);
  }, [faculty, searchQuery]);

  const totalCourses = useMemo(
    () => faculty.reduce((total, member) => total + (member.courses?.length || 0), 0),
    [faculty],
  );

  const handleSubmit = useCallback(async () => {
    if (selectedCourses.size === 0) {
      showToast("Select at least one course to continue.", "warning");
      return;
    }

    setSubmitting(true);

    try {
      await Promise.all(
        Array.from(selectedCourses).map((courseId) =>
          apiClient.post("/registrations", { courseId }),
        ),
      );

      showToast(
        `Registration request sent for ${selectedCourses.size} course${selectedCourses.size === 1 ? "" : "s"}.`,
        "success",
      );
      setSelectedCourses(new Set());
      setTimeout(() => navigate("/student/dashboard"), 1800);
    } catch (error) {
      console.error("Course registration failed:", error);
      showToast(
        error.response?.data?.message ||
        error.response?.data?.error?.message ||
        error.message ||
        "Failed to submit registration.",
        "error",
      );
    } finally {
      setSubmitting(false);
    }
  }, [selectedCourses, showToast, navigate]);

  const count = selectedCourses.size;

  return (
    <StudentShell active="courses" userName={userProfile?.name}>
      <StudentToasts toasts={toasts} onRemove={removeToast} />

      <header className={styles.pageHeader}>
        <span className={styles.eyebrow}>Academic registration</span>
        <h1>Register your courses</h1>
        <p>
          Pick the courses you attend this semester. Each request goes to the faculty member for approval.
        </p>
      </header>

      {loading ? (
        <div className={styles.loadingBlock}>
          <div className={styles.spinner} />
          <p>Loading available courses…</p>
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
                <strong>{userProfile?.department || "Department unavailable"}</strong>
                {userProfile?.college && <em>{userProfile.college}</em>}
              </div>
            </div>

            <div className={styles.stats}>
              <div>
                <strong>{faculty.length}</strong>
                <span>Faculty</span>
              </div>
              <div>
                <strong>{totalCourses}</strong>
                <span>Courses</span>
              </div>
              <div>
                <strong>{count}</strong>
                <span>Selected</span>
              </div>
            </div>
          </section>

          <label className={styles.searchBox}>
            <i className="bx bx-search" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search course or faculty"
              aria-label="Search courses and faculty"
            />
          </label>

          {faculty.length === 0 ? (
            <div className={styles.empty}>
              <span className={styles.emptyIcon}>
                <i className="bx bx-book-open" aria-hidden="true" />
              </span>
              <h3>No courses available</h3>
              <p>No faculty or courses are available for your department yet. Contact your department administrator if this looks wrong.</p>
            </div>
          ) : filteredFaculty.length === 0 ? (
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
            <div className={styles.facultyGrid}>
              {filteredFaculty.map((member) => (
                <article key={member.id} className={styles.facultyCard}>
                  <div className={styles.facultyHeader}>
                    <span className={styles.facultyAvatar}>
                      {member.name?.charAt(0)?.toUpperCase() || "F"}
                    </span>
                    <div className={styles.facultyDetails}>
                      <h3>{member.name || "Unknown faculty"}</h3>
                      <p>{member.email || "Email unavailable"}</p>
                    </div>
                    <span className={styles.courseCount}>
                      {member.courses?.length || 0} course{member.courses?.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  <div className={styles.courseList}>
                    {member.courses?.length > 0 ? (
                      member.courses.map((course) => {
                        const existing = existingRegistrations.find(
                          (r) => r.course?.id === course.id || r.course_id === course.id,
                        );
                        const isEnrolled = existing?.status === "approved";
                        const isPending = existing?.status === "pending";
                        const locked = isEnrolled || isPending;
                        const isSelected = selectedCourses.has(course.id);

                        return (
                          <button
                            key={course.id}
                            type="button"
                            className={`${styles.courseItem} ${isSelected ? styles.courseSelected : ""} ${locked ? styles.courseLocked : ""}`}
                            onClick={() => !locked && toggleCourseSelection(course.id)}
                            disabled={locked}
                            aria-pressed={isSelected}
                          >
                            <span
                              className={`${styles.check} ${isSelected ? styles.checkOn : ""} ${isEnrolled ? styles.checkEnrolled : ""} ${isPending ? styles.checkPending : ""}`}
                            >
                              {isEnrolled ? (
                                <i className="bx bx-check-double" aria-hidden="true" />
                              ) : isPending ? (
                                <i className="bx bx-time" aria-hidden="true" />
                              ) : isSelected ? (
                                <i className="bx bx-check" aria-hidden="true" />
                              ) : null}
                            </span>

                            <span className={styles.courseText}>
                              <strong>{getCourseName(course)}</strong>
                              <small>{getCourseCode(course)}</small>
                            </span>

                            {isEnrolled && (
                              <span className={`${styles.badge} ${styles.badgeEnrolled}`}>Enrolled</span>
                            )}
                            {isPending && (
                              <span className={`${styles.badge} ${styles.badgePending}`}>Pending</span>
                            )}
                          </button>
                        );
                      })
                    ) : (
                      <div className={styles.noCourses}>
                        <i className="bx bx-info-circle" aria-hidden="true" />
                        <span>No courses from this faculty member yet.</span>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {faculty.length > 0 && (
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
                      <span>Submit</span>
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