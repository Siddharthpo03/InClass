import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import LoadingSpinner from "../../components/shared/LoadingSpinner";
import ToastContainer from "../../components/shared/ToastContainer";
import useDarkMode from "../../hooks/useDarkMode";

import styles from "./CourseRegistration.module.css";

const CourseRegistration = () => {
  useDarkMode();

  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [faculty, setFaculty] = useState([]);
  const [selectedCourses, setSelectedCourses] = useState(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [userProfile, setUserProfile] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");

  const showToast = useCallback((message, type = "info") => {
    const id = Date.now() + Math.random();

    setToasts((previous) => [
      ...previous,
      {
        id,
        message,
        type,
        show: true,
      },
    ]);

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
        const response = await apiClient.get("/auth/profile");

        setUserProfile(response.data);
      } catch (error) {
        console.error("Failed to fetch profile:", error);

        showToast("Failed to load your profile.", "error");
      }
    };

    void fetchProfile();
  }, [showToast]);

  useEffect(() => {
    if (!userProfile) {
      return;
    }

    const fetchFaculty = async () => {
      setLoading(true);

      try {
        const collegeId = userProfile.college_id || userProfile.collegeId;

        const departmentId =
          userProfile.department_id || userProfile.departmentId;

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

              const courses =
                coursesResponse.data?.courses || coursesResponse.data || [];

              return {
                ...facultyMember,
                courses: Array.isArray(courses) ? courses : [],
              };
            } catch (error) {
              console.error(
                `Failed to fetch courses for faculty ${facultyMember.id}:`,
                error,
              );

              return {
                ...facultyMember,
                courses: [],
              };
            }
          }),
        );

        setFaculty(facultyWithCourses);
      } catch (error) {
        console.error("Failed to fetch faculty:", error);

        showToast(
          error.response?.data?.message || "Failed to load available courses.",
          "error",
        );
      } finally {
        setLoading(false);
      }
    };

    void fetchFaculty();
  }, [userProfile, showToast]);

  const toggleCourseSelection = useCallback((courseId) => {
    setSelectedCourses((previous) => {
      const updatedSelection = new Set(previous);

      if (updatedSelection.has(courseId)) {
        updatedSelection.delete(courseId);
      } else {
        updatedSelection.add(courseId);
      }

      return updatedSelection;
    });
  }, []);

  const filteredFaculty = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    if (!query) {
      return faculty;
    }

    return faculty
      .map((facultyMember) => {
        const facultyMatches =
          facultyMember.name?.toLowerCase().includes(query) ||
          facultyMember.email?.toLowerCase().includes(query);

        const matchingCourses = (facultyMember.courses || []).filter(
          (course) => {
            const courseName =
              course.courseName || course.course_name || course.title || "";

            const courseCode = course.courseCode || course.course_code || "";

            return (
              courseName.toLowerCase().includes(query) ||
              courseCode.toLowerCase().includes(query)
            );
          },
        );

        if (facultyMatches) {
          return facultyMember;
        }

        if (matchingCourses.length > 0) {
          return {
            ...facultyMember,
            courses: matchingCourses,
          };
        }

        return null;
      })
      .filter(Boolean);
  }, [faculty, searchQuery]);

  const totalCourses = useMemo(
    () =>
      faculty.reduce(
        (total, facultyMember) => total + (facultyMember.courses?.length || 0),
        0,
      ),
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
          apiClient.post("/registrations", {
            courseId,
          }),
        ),
      );

      showToast(
        `Registration request sent for ${selectedCourses.size} course${
          selectedCourses.size === 1 ? "" : "s"
        }.`,
        "success",
      );

      setSelectedCourses(new Set());

      setTimeout(() => {
        navigate("/student/dashboard");
      }, 1800);
    } catch (error) {
      console.error("Course registration failed:", error);

      const errorMessage =
        error.response?.data?.message ||
        error.response?.data?.error?.message ||
        error.message ||
        "Failed to submit registration.";

      showToast(errorMessage, "error");
    } finally {
      setSubmitting(false);
    }
  }, [selectedCourses, showToast, navigate]);

  const getCourseName = (course) =>
    course.courseName || course.course_name || course.title || "Unnamed Course";

  const getCourseCode = (course) =>
    course.courseCode || course.course_code || "No code";

  if (loading) {
    return (
      <div className={styles.loadingPage}>
        <div className={styles.loadingBrand}>
          <img src="/favicon.jpg" alt="InClass" />
        </div>

        <LoadingSpinner message="Loading available courses..." />
      </div>
    );
  }

  return (
    <div className={styles.registrationPage}>
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <header className={styles.topHeader}>
        <div className={styles.headerContent}>
          <button
            type="button"
            className={styles.backButton}
            onClick={() => navigate("/student/dashboard")}
            aria-label="Return to student dashboard"
          >
            <i className="bx bx-arrow-back" aria-hidden="true" />

            <span>Dashboard</span>
          </button>

          <div className={styles.headerBrand}>
            <div className={styles.brandLogo}>
              <img src="/favicon.jpg" alt="InClass" />
            </div>

            <div>
              <strong>InClass</strong>
              <span>Student Portal</span>
            </div>
          </div>
        </div>
      </header>

      <main className={styles.mainContent}>
        <section className={styles.pageHeader}>
          <div className={styles.pageHeading}>
            <span className={styles.eyebrow}>Academic registration</span>

            <h1>Register your courses</h1>

            <p>
              Select the courses you are attending this semester. Your
              registration request will be sent to the respective faculty member
              for approval.
            </p>
          </div>

          <div className={styles.profileContext}>
            <div className={styles.profileIcon}>
              <i className="bx bx-buildings" />
            </div>

            <div>
              <span>Your department</span>

              <strong>
                {userProfile?.department || "Department unavailable"}
              </strong>

              {userProfile?.college && <small>{userProfile.college}</small>}
            </div>
          </div>
        </section>

        <section
          className={styles.registrationSummary}
          aria-label="Registration summary"
        >
          <div className={styles.summaryItem}>
            <div className={`${styles.summaryIcon} ${styles.facultyIcon}`}>
              <i className="bx bx-user-voice" />
            </div>

            <div>
              <span>Faculty</span>
              <strong>{faculty.length}</strong>
            </div>
          </div>

          <div className={styles.summaryDivider} />

          <div className={styles.summaryItem}>
            <div className={`${styles.summaryIcon} ${styles.courseIcon}`}>
              <i className="bx bx-book-open" />
            </div>

            <div>
              <span>Available courses</span>
              <strong>{totalCourses}</strong>
            </div>
          </div>

          <div className={styles.summaryDivider} />

          <div className={styles.summaryItem}>
            <div className={`${styles.summaryIcon} ${styles.selectedIcon}`}>
              <i className="bx bx-check-circle" />
            </div>

            <div>
              <span>Selected</span>
              <strong>{selectedCourses.size}</strong>
            </div>
          </div>
        </section>

        <section className={styles.coursesSection}>
          <div className={styles.sectionHeader}>
            <div>
              <span className={styles.sectionLabel}>Available courses</span>

              <h2>Courses by faculty</h2>

              <p>Choose one or more courses from the list below.</p>
            </div>

            <label className={styles.searchBox}>
              <i className="bx bx-search" />

              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search course or faculty"
                aria-label="Search courses and faculty"
              />
            </label>
          </div>

          {faculty.length === 0 ? (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>
                <i className="bx bx-book-open" />
              </div>

              <h3>No courses available</h3>

              <p>
                No faculty or courses are currently available for your
                department.
              </p>

              <span>
                Contact your department administrator if you believe this is
                incorrect.
              </span>
            </div>
          ) : filteredFaculty.length === 0 ? (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>
                <i className="bx bx-search-alt" />
              </div>

              <h3>No matching courses</h3>

              <p>
                We could not find a faculty member or course matching "
                {searchQuery}".
              </p>

              <button type="button" onClick={() => setSearchQuery("")}>
                Clear search
              </button>
            </div>
          ) : (
            <div className={styles.facultyGrid}>
              {filteredFaculty.map((facultyMember) => (
                <article key={facultyMember.id} className={styles.facultyCard}>
                  <div className={styles.facultyHeader}>
                    <div className={styles.facultyAvatar}>
                      {facultyMember.name?.charAt(0)?.toUpperCase() || "F"}
                    </div>

                    <div className={styles.facultyDetails}>
                      <h3>{facultyMember.name || "Unknown Faculty"}</h3>

                      <p>{facultyMember.email || "Email unavailable"}</p>
                    </div>

                    <span className={styles.courseCount}>
                      {facultyMember.courses?.length || 0} course
                      {facultyMember.courses?.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  <div className={styles.courseList}>
                    {facultyMember.courses?.length > 0 ? (
                      facultyMember.courses.map((course) => {
                        const isSelected = selectedCourses.has(course.id);

                        return (
                          <button
                            key={course.id}
                            type="button"
                            className={`${styles.courseItem} ${
                              isSelected ? styles.courseSelected : ""
                            }`}
                            onClick={() => toggleCourseSelection(course.id)}
                            aria-pressed={isSelected}
                          >
                            <span className={styles.courseSelection}>
                              {isSelected ? (
                                <i className="bx bx-check" />
                              ) : null}
                            </span>

                            <span className={styles.courseDetails}>
                              <strong>{getCourseName(course)}</strong>

                              <span>{getCourseCode(course)}</span>
                            </span>

                            <i
                              className={`bx ${
                                isSelected
                                  ? "bx-check-circle"
                                  : "bx-plus-circle"
                              } ${styles.courseActionIcon}`}
                            />
                          </button>
                        );
                      })
                    ) : (
                      <div className={styles.noCourses}>
                        <i className="bx bx-info-circle" />

                        <span>
                          No courses are currently available from this faculty
                          member.
                        </span>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      {faculty.length > 0 && (
        <div className={styles.registrationBar}>
          <div className={styles.registrationBarContent}>
            <div className={styles.selectionStatus}>
              <div
                className={`${styles.selectionBadge} ${
                  selectedCourses.size > 0 ? styles.selectionBadgeActive : ""
                }`}
              >
                {selectedCourses.size}
              </div>

              <div>
                <strong>
                  {selectedCourses.size === 0
                    ? "No courses selected"
                    : `${selectedCourses.size} course${
                        selectedCourses.size === 1 ? "" : "s"
                      } selected`}
                </strong>

                <span>
                  {selectedCourses.size === 0
                    ? "Select courses to begin registration"
                    : "Ready to send for faculty approval"}
                </span>
              </div>
            </div>

            <button
              type="button"
              className={styles.submitButton}
              onClick={() => void handleSubmit()}
              disabled={submitting || selectedCourses.size === 0}
            >
              {submitting ? (
                <>
                  <LoadingSpinner size="small" />

                  <span>Submitting request...</span>
                </>
              ) : (
                <>
                  <span>Submit registration</span>

                  <i className="bx bx-right-arrow-alt" />
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default React.memo(CourseRegistration);
