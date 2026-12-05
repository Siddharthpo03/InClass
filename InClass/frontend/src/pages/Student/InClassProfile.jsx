import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import apiClient from "../../utils/apiClient";
import StudentShell, {
  StudentToasts,
  clearStudentSession,
} from "../../components/student/StudentShell";
import FacultyShell, { clearFacultySession } from "../../components/faculty/FacultyShell";
import PhotoCropper from "../../components/shared/PhotoCropper";

import { BASE_URL } from "../../config/api";
import styles from "./InClassProfile.module.css";

const SECTIONS = ["A", "B", "C", "D", "E"];
const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const ORDINAL = ["", "1st", "2nd", "3rd", "4th", "5th"];

const errorMessage = (error, fallback) =>
  error.response?.data?.error?.message ||
  error.response?.data?.message ||
  (typeof error.response?.data?.error === "string" ? error.response.data.error : null) ||
  fallback;

const emptyForm = (profile) => ({
  name: profile?.name || "",
  phone: profile?.phone || "",
  section: profile?.section || "",
  semester: profile?.semester ? String(profile.semester) : "",
  designation: profile?.designation || "",
  departmentId: profile?.department_id || null,
  departmentName: profile?.department || "",
});

// Students and faculty share this page; only the frame (nav) differs.
const storedRole = () => {
  try {
    return localStorage.getItem("user_role") || "student";
  } catch {
    return "student";
  }
};

// Searchable department picker (same list as sign-up)
const DepartmentPicker = ({ value, onPick, disabled }) => {
  const [query, setQuery] = useState(value || "");
  const [options, setOptions] = useState([]);
  const [open, setOpen] = useState(false);
  const [loadingList, setLoadingList] = useState(false);

  useEffect(() => setQuery(value || ""), [value]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(async () => {
      setLoadingList(true);
      try {
        const { data } = await apiClient.get(
          `/auth/departments?search=${encodeURIComponent(query.trim())}`,
        );
        setOptions((data?.departments || []).slice(0, 30));
      } catch {
        setOptions([]);
      } finally {
        setLoadingList(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, open]);

  return (
    <div className={styles.picker}>
      <div className={styles.input}>
        <i className="bx bx-code-alt" aria-hidden="true" />
        <input
          type="text"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search your department"
          disabled={disabled}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls="department-options"
        />
      </div>
      {open && (
        <ul id="department-options" className={styles.pickerList} role="listbox">
          {loadingList && options.length === 0 && <li className={styles.pickerHint}>Searching…</li>}
          {!loadingList && options.length === 0 && (
            <li className={styles.pickerHint}>No departments match “{query}”.</li>
          )}
          {options.map((option) => (
            <li key={option.id} role="option" aria-selected={false}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onPick(option);
                  setQuery(option.name);
                  setOpen(false);
                }}
              >
                {option.name}
                {option.code && <small>{option.code}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// Password & sign-in security (not a <form>: it sits inside the profile form)
const SecurityCard = ({ email, onToast, onSignedOutEverywhere }) => {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const reset = () => {
    setCurrent("");
    setNext("");
    setConfirm("");
    setError("");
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
      const { data } = await apiClient.post("/auth/change-password", {
        currentPassword: current,
        newPassword: next,
      });
      if (data?.token) localStorage.setItem("inclass_token", data.token);
      reset();
      setOpen(false);
      onToast(data?.message || "Password changed.", "success");
    } catch (err) {
      setError(errorMessage(err, "Couldn't change your password."));
    } finally {
      setBusy(false);
    }
    return undefined;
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
              {busy ? "Saving…" : "Change password"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

const InClassProfile = () => {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [cropFile, setCropFile] = useState(null);
  const [profile, setProfile] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState(emptyForm(null));
  const [photoVersion, setPhotoVersion] = useState(0);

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

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const { data } = await apiClient.get("/auth/profile");
      setProfile(data);
      setFormData(emptyForm(data));
    } catch (error) {
      setLoadError(errorMessage(error, "We couldn't load your profile."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  const isStudent = (profile?.role || storedRole()) === "student";
  const Shell = isStudent ? StudentShell : FacultyShell;
  const clearSession = isStudent ? clearStudentSession : clearFacultySession;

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

  const resolvedPhoto = useMemo(() => {
    const url = profile?.passportPhotoUrl || profile?.passport_photo_url;
    if (!url) return null;
    const absolute = /^https?:\/\//.test(url) ? url : `${BASE_URL}${url.startsWith("/") ? "" : "/"}${url}`;
    return photoVersion
      ? `${absolute}${absolute.includes("?") ? "&" : "?"}v=${photoVersion}`
      : absolute;
  }, [profile?.passportPhotoUrl, profile?.passport_photo_url, photoVersion]);

  const biometricStatus = Boolean(profile?.biometric_enrolled ?? profile?.face_enrolled);

  const setField = (name, value) => setFormData((previous) => ({ ...previous, [name]: value }));

  const handleEdit = () => {
    setFormData(emptyForm(profile));
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setFormData(emptyForm(profile));
    setIsEditing(false);
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();

    const name = formData.name.trim();
    const phoneValue = formData.phone.replace(/[\s-]/g, "");

    if (!name) {
      showToast("Your name can't be empty.", "warning");
      return;
    }
    if (phoneValue && !/^\d{10,15}$/.test(phoneValue)) {
      showToast("Enter a valid mobile number (10 to 15 digits).", "warning");
      return;
    }

    const payload = { name, phone: phoneValue || null };
    if (isStudent) {
      payload.section = formData.section || null;
      payload.semester = formData.semester ? Number(formData.semester) : null;
    } else {
      payload.designation = formData.designation.trim() || null;
    }
    if (formData.departmentId && formData.departmentId !== profile?.department_id) {
      payload.department_id = formData.departmentId;
    }

    setSaving(true);
    try {
      const { data } = await apiClient.put("/auth/profile", payload);
      const updated = data?.profile || data;
      setProfile(updated);
      setFormData(emptyForm(updated));
      setIsEditing(false);
      showToast("Profile updated.", "success");
    } catch (error) {
      showToast(errorMessage(error, "Couldn't update your profile."), "error");
    } finally {
      setSaving(false);
    }
  };

  // Pick -> crop -> upload
  const handlePhotoPicked = (event) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      showToast("Choose an image file (JPEG, PNG or WebP).", "warning");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast("That image is too large. Choose one under 15 MB.", "warning");
      return;
    }
    setCropFile(file);
  };

  const uploadCroppedPhoto = async (blob) => {
    setUploadingPhoto(true);
    try {
      const body = new FormData();
      body.append("profilePhoto", blob, "profile.jpg");
      const { data } = await apiClient.put("/auth/profile/photo", body);
      setProfile(data?.profile || profile);
      setPhotoVersion(Date.now());
      setCropFile(null);
      showToast("Profile photo updated.", "success");
    } catch (error) {
      showToast(errorMessage(error, "Couldn't update your photo."), "error");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleLogout = () => {
    clearSession();
    navigate("/login");
  };

  const semesterLabel = profile?.semester
    ? `Semester ${profile.semester} · ${ORDINAL[profile.year] || `${profile.year}th`} year`
    : null;

  const memberSince = profile?.member_since
    ? new Date(profile.member_since).toLocaleDateString(undefined, {
      month: "long",
      year: "numeric",
    })
    : null;

  const readOnlyField = (label, icon, value, { locked = true, fallback = "Not added" } = {}) => (
    <div className={styles.field}>
      <span>{label}</span>
      <div className={`${styles.input} ${styles.readOnly}`}>
        <i className={`bx ${icon}`} aria-hidden="true" />
        <span className={`${styles.value} ${value ? "" : styles.valueEmpty}`}>{value || fallback}</span>
        {locked && <i className={`bx bx-lock-alt ${styles.lock}`} aria-hidden="true" />}
      </div>
    </div>
  );

  if (loading) {
    return (
      <Shell active="profile">
        <div className={styles.loadingBlock}>
          <div className={styles.spinner} />
          <p>Loading your profile…</p>
        </div>
      </Shell>
    );
  }

  if (loadError) {
    return (
      <Shell active="profile">
        <div className={styles.loadingBlock} role="alert">
          <p>{loadError}</p>
          <button type="button" className={styles.editButton} onClick={() => void fetchProfile()}>
            Try again
          </button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell active="profile" userName={profile?.name}>
      <StudentToasts toasts={toasts} onRemove={removeToast} />

      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>{role} account</span>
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
                  <img src={resolvedPhoto} alt={`${profile?.name || "Student"}`} />
                ) : (
                  <span>{initials}</span>
                )}
              </div>

              <button
                type="button"
                className={styles.photoButton}
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingPhoto}
                aria-label={resolvedPhoto ? "Change profile photo" : "Add profile photo"}
              >
                <i className="bx bx-camera" aria-hidden="true" />
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className={styles.hiddenInput}
                onChange={handlePhotoPicked}
                aria-label="Choose profile photo"
              />
            </div>

            <h2>{profile?.name || "Student"}</h2>
            <p>{profile?.email || ""}</p>
            <span className={styles.roleBadge}>
              <i className="bx bx-user" aria-hidden="true" />
              {role}
              {isStudent && profile?.roll_no ? ` · ${profile.roll_no}` : ""}
              {!isStudent && profile?.designation ? ` · ${profile.designation}` : ""}
            </span>
          </article>

          <article className={styles.securityCard}>
            <div className={styles.cardHeading}>
              <span className={styles.cardIcon}>
                <i className="bx bx-shield-quarter" aria-hidden="true" />
              </span>
              <div>
                <h3>Identity security</h3>
                <p>{isStudent ? "Attendance verification" : "Sign-in verification"}</p>
              </div>
            </div>

            <div className={`${styles.statusPill} ${biometricStatus ? styles.statusOk : styles.statusWarn}`}>
              <span />
              {biometricStatus ? "Face enrolled" : "Face not enrolled"}
            </div>

            <p className={styles.securityNote}>
              {biometricStatus
                ? isStudent
                  ? "Your face is registered. It's checked each time you mark attendance."
                  : "Your face is registered. It's checked each time you sign in."
                : "Sign out and sign in again to finish face enrollment."}
            </p>
          </article>
        </aside>

        <form className={styles.content} onSubmit={handleSaveProfile}>
          <section className={styles.card}>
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
              {isEditing ? (
                <label className={styles.field}>
                  <span>Full name</span>
                  <div className={styles.input}>
                    <i className="bx bx-user" aria-hidden="true" />
                    <input
                      type="text"
                      autoComplete="name"
                      value={formData.name}
                      onChange={(event) => setField("name", event.target.value)}
                      maxLength={255}
                      required
                    />
                  </div>
                </label>
              ) : (
                readOnlyField("Full name", "bx-user", profile?.name, { locked: false })
              )}

              {readOnlyField("Email address", "bx-envelope", profile?.email)}

              {isEditing ? (
                <label className={styles.field}>
                  <span>Mobile number</span>
                  <div className={styles.input}>
                    <i className="bx bx-phone" aria-hidden="true" />
                    <span className={styles.prefix}>{profile?.country_code || "+91"}</span>
                    <input
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel-national"
                      value={formData.phone}
                      onChange={(event) => setField("phone", event.target.value)}
                      placeholder="10-digit number"
                    />
                  </div>
                </label>
              ) : (
                readOnlyField(
                  "Mobile number",
                  "bx-phone",
                  profile?.phone ? `${profile?.country_code || "+91"} ${profile.phone}` : null,
                  { locked: false },
                )
              )}

              {readOnlyField("Member since", "bx-calendar-heart", memberSince)}
            </div>
          </section>

          <section className={styles.card}>
            <div className={styles.cardHead}>
              <div>
                <span className={styles.sectionLabel}>{isStudent ? "Academic profile" : "Work profile"}</span>
                <h2>{isStudent ? "Academic information" : "Institution details"}</h2>
              </div>
            </div>

            <div className={styles.formGrid}>
              {readOnlyField("Institution", "bx-buildings", profile?.college)}

              {isEditing ? (
                <div className={styles.field}>
                  <span>Department</span>
                  <DepartmentPicker
                    value={formData.departmentName}
                    disabled={saving}
                    onPick={(option) =>
                      setFormData((previous) => ({
                        ...previous,
                        departmentId: option.id,
                        departmentName: option.name,
                      }))
                    }
                  />
                  <small>Courses are listed for this department first.</small>
                </div>
              ) : (
                readOnlyField("Department", "bx-code-alt", profile?.department, { locked: false })
              )}

              {isStudent ? (
                <>
                  {readOnlyField("Roll number", "bx-id-card", profile?.roll_no)}

                  {isEditing ? (
                    <div className={styles.fieldPair}>
                      <label className={styles.field}>
                        <span>Section</span>
                        <div className={styles.input}>
                          <i className="bx bx-grid-alt" aria-hidden="true" />
                          <select
                            value={formData.section}
                            onChange={(event) => setField("section", event.target.value)}
                          >
                            <option value="">Not set</option>
                            {SECTIONS.map((s) => (
                              <option key={s} value={s}>
                                Section {s}
                              </option>
                            ))}
                          </select>
                        </div>
                      </label>
                      <label className={styles.field}>
                        <span>Semester</span>
                        <div className={styles.input}>
                          <i className="bx bx-calendar" aria-hidden="true" />
                          <select
                            value={formData.semester}
                            onChange={(event) => setField("semester", event.target.value)}
                          >
                            <option value="">Not set</option>
                            {SEMESTERS.map((n) => (
                              <option key={n} value={n}>
                                Semester {n}
                              </option>
                            ))}
                          </select>
                        </div>
                      </label>
                    </div>
                  ) : (
                    readOnlyField(
                      "Section & semester",
                      "bx-calendar",
                      [profile?.section && `Section ${profile.section}`, semesterLabel]
                        .filter(Boolean)
                        .join(" · ") || null,
                      { locked: false },
                    )
                  )}

                  {readOnlyField("College ID card number", "bx-hash", profile?.college_id_number)}
                  {readOnlyField("Academic year", "bx-calendar-check", profile?.academic_year)}
                </>
              ) : (
                <>
                  {readOnlyField("Employee ID", "bx-id-card", profile?.employee_id)}
                  {isEditing ? (
                    <label className={styles.field}>
                      <span>Designation</span>
                      <div className={styles.input}>
                        <i className="bx bx-briefcase" aria-hidden="true" />
                        <input
                          type="text"
                          value={formData.designation}
                          onChange={(event) => setField("designation", event.target.value)}
                          placeholder="Assistant Professor"
                          maxLength={100}
                        />
                      </div>
                    </label>
                  ) : (
                    readOnlyField("Designation", "bx-briefcase", profile?.designation, { locked: false })
                  )}
                </>
              )}
            </div>

            {!isEditing && (
              <p className={styles.fieldNote}>
                <i className="bx bx-info-circle" aria-hidden="true" />
                {isStudent
                  ? "Email, roll number and institution are fixed. Contact your institute to change them."
                  : "Email, employee ID and institution are fixed. Contact your institute's admin to change them."}
              </p>
            )}
          </section>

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

          <SecurityCard
            email={profile?.email}
            onToast={showToast}
            onSignedOutEverywhere={() => {
              clearSession();
              navigate("/login?signedOut=1");
            }}
          />

          <section className={`${styles.card} ${styles.accountCard}`}>
            <div>
              <span className={styles.sectionLabel}>Account</span>
              <h2>Account access</h2>
              <p>Sign out of InClass on this device.</p>
            </div>
            <button type="button" className={styles.logoutButton} onClick={handleLogout}>
              <i className="bx bx-log-out" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </section>
        </form>
      </div>

      {cropFile && (
        <PhotoCropper
          file={cropFile}
          saving={uploadingPhoto}
          onCancel={() => !uploadingPhoto && setCropFile(null)}
          onSave={(blob) => void uploadCroppedPhoto(blob)}
        />
      )}
    </Shell>
  );
};

export default InClassProfile;