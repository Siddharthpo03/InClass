import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import LoadingSpinner from "../../components/shared/LoadingSpinner";
import ToastContainer from "../../components/shared/ToastContainer";
import useDarkMode from "../../hooks/useDarkMode";

import styles from "./InClassProfile.module.css";

const InClassProfile = () => {
  useDarkMode();

  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [profile, setProfile] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [isEditing, setIsEditing] = useState(false);

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
  });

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
    }, 4500);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
  }, []);

  const getProfileValue = useCallback(
    (...keys) => {
      for (const key of keys) {
        const value = profile?.[key];

        if (value !== undefined && value !== null && value !== "") {
          return value;
        }
      }

      return null;
    },
    [profile],
  );

  const fetchProfile = useCallback(async () => {
    setLoading(true);

    try {
      const response = await apiClient.get("/auth/profile");

      const profileData = response.data;

      setProfile(profileData);

      setFormData({
        name: profileData?.name || "",
        email: profileData?.email || "",
        phone:
          profileData?.phone ||
          profileData?.phone_number ||
          profileData?.phoneNumber ||
          "",
      });
    } catch (error) {
      console.error("Failed to fetch profile:", error);

      showToast(
        error.response?.data?.message || "Failed to load your profile.",
        "error",
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  const initials = useMemo(() => {
    const name = profile?.name?.trim();

    if (!name) {
      return "ST";
    }

    const parts = name.split(/\s+/).filter(Boolean).slice(0, 2);

    return parts.map((part) => part.charAt(0).toUpperCase()).join("");
  }, [profile?.name]);

  const role = useMemo(() => {
    const profileRole = profile?.role || "student";

    return profileRole.charAt(0).toUpperCase() + profileRole.slice(1);
  }, [profile?.role]);

  const department = getProfileValue(
    "department",
    "department_name",
    "departmentName",
  );

  const college = getProfileValue("college", "college_name", "collegeName");

  const studentId = getProfileValue(
    "student_id",
    "studentId",
    "roll_number",
    "rollNumber",
    "registration_number",
    "registrationNumber",
  );

  const semester = getProfileValue(
    "semester",
    "current_semester",
    "currentSemester",
  );

  const academicYear = getProfileValue("academic_year", "academicYear");

  const phone = getProfileValue("phone", "phone_number", "phoneNumber");
  const profilePhotoUrl = getProfileValue(
    "passportPhotoUrl",
    "passport_photo_url",
  );

  const biometricStatus = Boolean(
    getProfileValue(
      "biometric_registered",
      "biometricRegistered",
      "face_registered",
      "faceRegistered",
      "biometric_verified",
      "biometricVerified",
    ),
  );

  const handleInputChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleEdit = () => {
    setFormData({
      name: profile?.name || "",
      email: profile?.email || "",
      phone: phone || "",
    });

    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setFormData({
      name: profile?.name || "",
      email: profile?.email || "",
      phone: phone || "",
    });

    setIsEditing(false);
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();

    const normalizedName = formData.name.trim();
    const normalizedPhone = formData.phone.trim();

    if (!normalizedName) {
      showToast("Your name cannot be empty.", "warning");
      return;
    }

    setSaving(true);

    try {
      const payload = {
        name: normalizedName,
        phone: normalizedPhone || null,
      };

      const response = await apiClient.put("/auth/profile", payload);

      const updatedProfile =
        response.data?.user || response.data?.profile || response.data;

      setProfile((previous) => ({
        ...previous,
        ...updatedProfile,
        ...payload,
      }));

      setIsEditing(false);

      showToast("Profile updated successfully.", "success");
    } catch (error) {
      console.error("Failed to update profile:", error);

      showToast(
        error.response?.data?.error?.message ||
          error.response?.data?.message ||
          "Failed to update your profile.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleProfilePhotoClick = () => {
    fileInputRef.current?.click();
  };

  const handleProfilePhotoChange = async (event) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      showToast("Select a JPEG, PNG, or WebP image.", "warning");

      event.target.value = "";

      return;
    }

    const maximumFileSize = 5 * 1024 * 1024;

    if (file.size > maximumFileSize) {
      showToast("Profile photo must be smaller than 5 MB.", "warning");

      event.target.value = "";

      return;
    }

    setUploadingPhoto(true);

    try {
      const formData = new FormData();

      formData.append("profilePhoto", file);

      const response = await apiClient.put("/auth/profile/photo", formData);

      const updatedProfile = response.data?.profile || response.data;

      setProfile((previous) => ({
        ...previous,
        ...updatedProfile,
      }));

      showToast("Profile photo updated successfully.", "success");
    } catch (error) {
      console.error("Failed to update profile photo:", error);

      showToast(
        error.response?.data?.error?.message ||
          error.response?.data?.message ||
          "Failed to update your profile photo.",
        "error",
      );
    } finally {
      setUploadingPhoto(false);

      event.target.value = "";
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("inclass_token");
    localStorage.removeItem("inclass_user");
    localStorage.removeItem("inclass_role");

    sessionStorage.clear();

    navigate("/login");
  };

  if (loading) {
    return (
      <div className={styles.loadingPage}>
        <div className={styles.loadingBrand}>
          <img src="/favicon.jpg" alt="InClass" />
        </div>

        <LoadingSpinner message="Loading your profile..." />
      </div>
    );
  }

  const resolvedProfilePhotoUrl = useMemo(() => {
    if (!profilePhotoUrl) {
      return null;
    }

    if (
      profilePhotoUrl.startsWith("http://") ||
      profilePhotoUrl.startsWith("https://")
    ) {
      return profilePhotoUrl;
    }

    const apiBaseUrl =
      import.meta.env.VITE_API_URL || "http://localhost:4000/api";

    const backendBaseUrl = apiBaseUrl.replace(/\/api\/?$/, "");

    return `${backendBaseUrl}${profilePhotoUrl}`;
  }, [profilePhotoUrl]);

  return (
    <div className={styles.profilePage}>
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
          <div>
            <span className={styles.eyebrow}>Student account</span>

            <h1>Your profile</h1>

            <p>
              Review your personal, academic, and identity verification
              information.
            </p>
          </div>

          {!isEditing && (
            <button
              type="button"
              className={styles.editButton}
              onClick={handleEdit}
            >
              <i className="bx bx-edit-alt" />

              <span>Edit profile</span>
            </button>
          )}
        </section>

        <section className={styles.profileLayout}>
          <aside className={styles.profileSidebar}>
            <article className={styles.identityCard}>
              <div className={styles.identityVisual}>
                <div className={styles.avatar}>
                  {resolvedProfilePhotoUrl ? (
                    <img
                      src={resolvedProfilePhotoUrl}
                      alt={`${profile?.name || "Student"} profile`}
                      className={styles.avatarImage}
                    />
                  ) : (
                    <span>{initials}</span>
                  )}
                </div>

                <button
                  type="button"
                  className={styles.photoButton}
                  onClick={handleProfilePhotoClick}
                  disabled={uploadingPhoto}
                  aria-label="Change profile photo"
                >
                  {uploadingPhoto ? (
                    <i className="bx bx-loader-alt bx-spin" />
                  ) : (
                    <i className="bx bx-camera" />
                  )}
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className={styles.hiddenInput}
                  onChange={handleProfilePhotoChange}
                />
              </div>

              <div className={styles.identityDetails}>
                <h2>{profile?.name || "Student"}</h2>

                <p>{profile?.email || "Email unavailable"}</p>

                <span className={styles.roleBadge}>
                  <i className="bx bx-user" />

                  {role}
                </span>
              </div>

              <div className={styles.identityDivider} />

              <div className={styles.identityMeta}>
                <div>
                  <span>Student ID</span>

                  <strong>{studentId || "Not assigned"}</strong>
                </div>

                <div>
                  <span>Department</span>

                  <strong>{department || "Not available"}</strong>
                </div>
              </div>
            </article>

            <article className={styles.securityCard}>
              <div className={styles.cardHeading}>
                <div className={`${styles.cardIcon} ${styles.securityIcon}`}>
                  <i className="bx bx-shield-quarter" />
                </div>

                <div>
                  <h3>Identity security</h3>

                  <p>Attendance verification status</p>
                </div>
              </div>

              <div className={styles.securityStatus}>
                <div
                  className={`${styles.statusIndicator} ${
                    biometricStatus
                      ? styles.statusVerified
                      : styles.statusPending
                  }`}
                >
                  <span />

                  {biometricStatus
                    ? "Biometric verified"
                    : "Verification pending"}
                </div>

                <p>
                  {biometricStatus
                    ? "Your biometric identity is registered for secure attendance verification."
                    : "Complete biometric registration to use secure attendance verification."}
                </p>
              </div>

              {!biometricStatus && (
                <button
                  type="button"
                  className={styles.biometricButton}
                  onClick={() => navigate("/onboard/biometrics")}
                >
                  <span>Set up biometrics</span>

                  <i className="bx bx-right-arrow-alt" />
                </button>
              )}
            </article>
          </aside>

          <div className={styles.profileContent}>
            <form className={styles.detailsCard} onSubmit={handleSaveProfile}>
              <div className={styles.detailsHeader}>
                <div>
                  <span className={styles.sectionLabel}>
                    Personal information
                  </span>

                  <h2>Account details</h2>

                  <p>Basic information associated with your InClass account.</p>
                </div>

                {isEditing && (
                  <span className={styles.editingBadge}>
                    <span />
                    Editing
                  </span>
                )}
              </div>

              <div className={styles.formGrid}>
                <label className={styles.formField}>
                  <span>Full name</span>

                  <div
                    className={`${styles.inputWrapper} ${
                      !isEditing ? styles.inputReadOnly : ""
                    }`}
                  >
                    <i className="bx bx-user" />

                    <input
                      type="text"
                      name="name"
                      value={isEditing ? formData.name : profile?.name || ""}
                      onChange={handleInputChange}
                      readOnly={!isEditing}
                      placeholder="Full name"
                    />
                  </div>
                </label>

                <label className={styles.formField}>
                  <span>Email address</span>

                  <div
                    className={`${styles.inputWrapper} ${styles.inputReadOnly}`}
                  >
                    <i className="bx bx-envelope" />

                    <input
                      type="email"
                      value={profile?.email || ""}
                      readOnly
                      placeholder="Email address"
                    />

                    <i className={`bx bx-lock-alt ${styles.lockIcon}`} />
                  </div>

                  <small>Email cannot be changed from your profile.</small>
                </label>

                <label className={styles.formField}>
                  <span>Phone number</span>

                  <div
                    className={`${styles.inputWrapper} ${
                      !isEditing ? styles.inputReadOnly : ""
                    }`}
                  >
                    <i className="bx bx-phone" />

                    <input
                      type="tel"
                      name="phone"
                      value={isEditing ? formData.phone : phone || ""}
                      onChange={handleInputChange}
                      readOnly={!isEditing}
                      placeholder="Not provided"
                    />
                  </div>
                </label>

                <label className={styles.formField}>
                  <span>Account role</span>

                  <div
                    className={`${styles.inputWrapper} ${styles.inputReadOnly}`}
                  >
                    <i className="bx bx-id-card" />

                    <input type="text" value={role} readOnly />

                    <i className={`bx bx-lock-alt ${styles.lockIcon}`} />
                  </div>
                </label>
              </div>

              {isEditing && (
                <div className={styles.formActions}>
                  <button
                    type="button"
                    className={styles.cancelButton}
                    onClick={handleCancelEdit}
                    disabled={saving}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className={styles.saveButton}
                    disabled={saving}
                  >
                    {saving ? (
                      <>
                        <LoadingSpinner size="small" />

                        <span>Saving changes...</span>
                      </>
                    ) : (
                      <>
                        <i className="bx bx-check" />

                        <span>Save changes</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </form>

            <article className={styles.academicCard}>
              <div className={styles.detailsHeader}>
                <div>
                  <span className={styles.sectionLabel}>Academic profile</span>

                  <h2>Academic information</h2>

                  <p>Institution details linked to your student account.</p>
                </div>

                <div className={`${styles.cardIcon} ${styles.academicIcon}`}>
                  <i className="bx bx-buildings" />
                </div>
              </div>

              <div className={styles.academicGrid}>
                <div className={styles.academicItem}>
                  <div className={styles.academicItemIcon}>
                    <i className="bx bx-buildings" />
                  </div>

                  <div>
                    <span>Institution</span>

                    <strong>{college || "Not available"}</strong>
                  </div>
                </div>

                <div className={styles.academicItem}>
                  <div className={styles.academicItemIcon}>
                    <i className="bx bx-code-alt" />
                  </div>

                  <div>
                    <span>Department</span>

                    <strong>{department || "Not available"}</strong>
                  </div>
                </div>

                <div className={styles.academicItem}>
                  <div className={styles.academicItemIcon}>
                    <i className="bx bx-id-card" />
                  </div>

                  <div>
                    <span>Student ID</span>

                    <strong>{studentId || "Not assigned"}</strong>
                  </div>
                </div>

                <div className={styles.academicItem}>
                  <div className={styles.academicItemIcon}>
                    <i className="bx bx-calendar" />
                  </div>

                  <div>
                    <span>Semester</span>

                    <strong>
                      {semester ? `Semester ${semester}` : "Not available"}
                    </strong>
                  </div>
                </div>

                <div className={styles.academicItem}>
                  <div className={styles.academicItemIcon}>
                    <i className="bx bx-calendar-check" />
                  </div>

                  <div>
                    <span>Academic year</span>

                    <strong>{academicYear || "Not available"}</strong>
                  </div>
                </div>

                <div className={styles.academicItem}>
                  <div className={styles.academicItemIcon}>
                    <i className="bx bx-check-shield" />
                  </div>

                  <div>
                    <span>Account status</span>

                    <strong>Active</strong>
                  </div>
                </div>
              </div>
            </article>

            <article className={styles.accountCard}>
              <div>
                <span className={styles.sectionLabel}>Account</span>

                <h2>Account access</h2>

                <p>Sign out of your current InClass session.</p>
              </div>

              <button
                type="button"
                className={styles.logoutButton}
                onClick={handleLogout}
              >
                <i className="bx bx-log-out" />

                <span>Sign out</span>
              </button>
            </article>
          </div>
        </section>
      </main>
    </div>
  );
};

export default InClassProfile;
