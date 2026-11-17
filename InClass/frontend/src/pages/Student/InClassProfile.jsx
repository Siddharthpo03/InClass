import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import StudentShell, {
  StudentToasts,
  clearStudentSession,
} from "../../components/student/StudentShell";

import styles from "./InClassProfile.module.css";

const InClassProfile = () => {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [profile, setProfile] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({ name: "", phone: "" });

  const showToast = useCallback((message, type = "info") => {
    const id = Date.now() + Math.random();
    setToasts((previous) => [...previous, { id, message, type, show: true }]);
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
        if (value !== undefined && value !== null && value !== "") return value;
      }
      return null;
    },
    [profile],
  );

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiClient.get("/auth/profile");
      const data = response.data;
      setProfile(data);
      setFormData({
        name: data?.name || "",
        phone: data?.phone || data?.phone_number || data?.phoneNumber || "",
      });
    } catch (error) {
      console.error("Failed to fetch profile:", error);
      showToast(error.response?.data?.message || "Failed to load your profile.", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  const initials = useMemo(() => {
    const name = profile?.name?.trim();
    if (!name) return "ST";
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("");
  }, [profile?.name]);

  const role = useMemo(() => {
    const r = profile?.role || "student";
    return r.charAt(0).toUpperCase() + r.slice(1);
  }, [profile?.role]);

  const department = getProfileValue("department", "department_name", "departmentName");
  const college = getProfileValue("college", "college_name", "collegeName");
  const studentId = getProfileValue(
    "student_id",
    "studentId",
    "roll_number",
    "rollNumber",
    "registration_number",
    "registrationNumber",
  );
  const semester = getProfileValue("semester", "current_semester", "currentSemester");
  const academicYear = getProfileValue("academic_year", "academicYear");
  const phone = getProfileValue("phone", "phone_number", "phoneNumber");
  const profilePhotoUrl = getProfileValue("passportPhotoUrl", "passport_photo_url");

  const biometricStatus = Boolean(
    getProfileValue(
      "biometric_enrolled",
      "biometricEnrolled",
      "biometric_registered",
      "biometricRegistered",
      "face_registered",
      "faceRegistered",
      "biometric_verified",
      "biometricVerified",
    ),
  );

  const resolvedPhoto = useMemo(() => {
    if (!profilePhotoUrl) return null;
    if (/^https?:\/\//.test(profilePhotoUrl)) return profilePhotoUrl;
    const apiBase = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
    return `${apiBase.replace(/\/api\/?$/, "")}${profilePhotoUrl}`;
  }, [profilePhotoUrl]);

  const handleInputChange = (event) => {
    const { name, value } = event.target;
    setFormData((previous) => ({ ...previous, [name]: value }));
  };

  const handleEdit = () => {
    setFormData({ name: profile?.name || "", phone: phone || "" });
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setFormData({ name: profile?.name || "", phone: phone || "" });
    setIsEditing(false);
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();

    const name = formData.name.trim();
    const phoneValue = formData.phone.trim();

    if (!name) {
      showToast("Your name cannot be empty.", "warning");
      return;
    }

    setSaving(true);

    try {
      const payload = { name, phone: phoneValue || null };
      const response = await apiClient.put("/auth/profile", payload);
      const updated = response.data?.user || response.data?.profile || response.data;

      setProfile((previous) => ({ ...previous, ...updated, ...payload }));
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

  const handlePhotoChange = async (event) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      showToast("Select a JPEG, PNG, or WebP image.", "warning");
      input.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showToast("Profile photo must be smaller than 5 MB.", "warning");
      input.value = "";
      return;
    }

    setUploadingPhoto(true);

    try {
      const body = new FormData();
      body.append("profilePhoto", file);

      const response = await apiClient.put("/auth/profile/photo", body);
      const updated = response.data?.profile || response.data;

      setProfile((previous) => ({ ...previous, ...updated }));
      showToast("Profile photo updated.", "success");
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
      input.value = "";
    }
  };

  const handleLogout = () => {
    clearStudentSession();
    navigate("/login");
  };

  const setupBiometrics = () => {
    // NOTE: the API returns the roll number as `id`; the database id is `userId`.
    const id = profile?.userId || profile?.user_id || localStorage.getItem("user_id");
    navigate(id ? `/onboard/biometrics?userId=${id}` : "/onboard/biometrics");
  };

  const academic = [
    { icon: "bx-buildings", label: "Institution", value: college },
    { icon: "bx-code-alt", label: "Department", value: department },
    { icon: "bx-id-card", label: "Student ID", value: studentId, fallback: "Not assigned" },
    { icon: "bx-calendar", label: "Semester", value: semester ? `Semester ${semester}` : null },
    { icon: "bx-calendar-check", label: "Academic year", value: academicYear },
    { icon: "bx-check-shield", label: "Account status", value: "Active" },
  ];

  return (
    <StudentShell active="profile" userName={profile?.name}>
      <StudentToasts toasts={toasts} onRemove={removeToast} />

      {loading ? (
        <div className={styles.loadingBlock}>
          <div className={styles.spinner} />
          <p>Loading your profile…</p>
        </div>
      ) : (
        <>
          <header className={styles.pageHeader}>
            <div>
              <span className={styles.eyebrow}>Student account</span>
              <h1>Your profile</h1>
            </div>

            {!isEditing && (
              <button type="button" className={styles.editButton} onClick={handleEdit}>
                <i className="bx bx-edit-alt" aria-hidden="true" />
                <span>Edit</span>
              </button>
            )}
          </header>

          <div className={styles.layout}>
            <aside className={styles.side}>
              <article className={styles.identityCard}>
                <div className={styles.avatarWrap}>
                  <div className={styles.avatar}>
                    {resolvedPhoto ? (
                      <img src={resolvedPhoto} alt={`${profile?.name || "Student"} profile`} />
                    ) : (
                      <span>{initials}</span>
                    )}
                  </div>

                  <button
                    type="button"
                    className={styles.photoButton}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingPhoto}
                    aria-label="Change profile photo"
                  >
                    <i className={`bx ${uploadingPhoto ? "bx-loader-alt bx-spin" : "bx-camera"}`} aria-hidden="true" />
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className={styles.hiddenInput}
                    onChange={handlePhotoChange}
                    aria-label="Upload profile photo"
                  />
                </div>

                <h2>{profile?.name || "Student"}</h2>
                <p>{profile?.email || "Email unavailable"}</p>
                <span className={styles.roleBadge}>
                  <i className="bx bx-user" aria-hidden="true" />
                  {role}
                </span>
              </article>

              <article className={styles.securityCard}>
                <div className={styles.cardHeading}>
                  <span className={styles.cardIcon}>
                    <i className="bx bx-shield-quarter" aria-hidden="true" />
                  </span>
                  <div>
                    <h3>Identity security</h3>
                    <p>Attendance verification</p>
                  </div>
                </div>

                <div className={`${styles.statusPill} ${biometricStatus ? styles.statusOk : styles.statusWarn}`}>
                  <span />
                  {biometricStatus ? "Biometrics enrolled" : "Verification pending"}
                </div>

                <p className={styles.securityNote}>
                  {biometricStatus
                    ? "Your face is registered for secure attendance verification."
                    : "Finish biometric enrollment to mark attendance."}
                </p>

                {!biometricStatus && (
                  <button type="button" className={styles.biometricButton} onClick={setupBiometrics}>
                    <span>Set up biometrics</span>
                    <i className="bx bx-right-arrow-alt" aria-hidden="true" />
                  </button>
                )}
              </article>
            </aside>

            <div className={styles.content}>
              <form className={styles.card} onSubmit={handleSaveProfile}>
                <div className={styles.cardHead}>
                  <div>
                    <span className={styles.sectionLabel}>Personal information</span>
                    <h2>Account details</h2>
                  </div>
                  {isEditing && (
                    <span className={styles.editingBadge}>
                      <span />
                      Editing
                    </span>
                  )}
                </div>

                <div className={styles.formGrid}>
                  <label className={styles.field}>
                    <span>Full name</span>
                    <div className={`${styles.input} ${!isEditing ? styles.readOnly : ""}`}>
                      <i className="bx bx-user" aria-hidden="true" />
                      <input
                        type="text"
                        name="name"
                        autoComplete="name"
                        value={isEditing ? formData.name : profile?.name || ""}
                        onChange={handleInputChange}
                        readOnly={!isEditing}
                        placeholder="Full name"
                      />
                    </div>
                  </label>

                  <label className={styles.field}>
                    <span>Email address</span>
                    <div className={`${styles.input} ${styles.readOnly}`}>
                      <i className="bx bx-envelope" aria-hidden="true" />
                      <input type="email" value={profile?.email || ""} readOnly />
                      <i className={`bx bx-lock-alt ${styles.lock}`} aria-hidden="true" />
                    </div>
                    <small>Email can’t be changed here.</small>
                  </label>

                  <label className={styles.field}>
                    <span>Phone number</span>
                    <div className={`${styles.input} ${!isEditing ? styles.readOnly : ""}`}>
                      <i className="bx bx-phone" aria-hidden="true" />
                      <input
                        type="tel"
                        name="phone"
                        autoComplete="tel"
                        inputMode="tel"
                        value={isEditing ? formData.phone : phone || ""}
                        onChange={handleInputChange}
                        readOnly={!isEditing}
                        placeholder="Not provided"
                      />
                    </div>
                  </label>

                  <label className={styles.field}>
                    <span>Account role</span>
                    <div className={`${styles.input} ${styles.readOnly}`}>
                      <i className="bx bx-id-card" aria-hidden="true" />
                      <input type="text" value={role} readOnly />
                      <i className={`bx bx-lock-alt ${styles.lock}`} aria-hidden="true" />
                    </div>
                  </label>
                </div>

                {isEditing && (
                  <div className={styles.formActions}>
                    <button type="button" className={styles.cancelButton} onClick={handleCancelEdit} disabled={saving}>
                      Cancel
                    </button>
                    <button type="submit" className={styles.saveButton} disabled={saving}>
                      {saving ? (
                        <>
                          <span className={styles.btnSpinner} />
                          <span>Saving…</span>
                        </>
                      ) : (
                        <>
                          <i className="bx bx-check" aria-hidden="true" />
                          <span>Save changes</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </form>

              <article className={styles.card}>
                <div className={styles.cardHead}>
                  <div>
                    <span className={styles.sectionLabel}>Academic profile</span>
                    <h2>Academic information</h2>
                  </div>
                </div>

                <div className={styles.academicGrid}>
                  {academic.map((item) => (
                    <div key={item.label} className={styles.academicItem}>
                      <span className={styles.academicIcon}>
                        <i className={`bx ${item.icon}`} aria-hidden="true" />
                      </span>
                      <div>
                        <small>{item.label}</small>
                        <strong>{item.value || item.fallback || "Not available"}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              </article>

              <article className={`${styles.card} ${styles.accountCard}`}>
                <div>
                  <span className={styles.sectionLabel}>Account</span>
                  <h2>Account access</h2>
                  <p>Sign out of this InClass session.</p>
                </div>
                <button type="button" className={styles.logoutButton} onClick={handleLogout}>
                  <i className="bx bx-log-out" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </article>
            </div>
          </div>
        </>
      )}
    </StudentShell>
  );
};

export default InClassProfile;