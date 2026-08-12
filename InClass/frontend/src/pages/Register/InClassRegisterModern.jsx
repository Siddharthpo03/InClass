import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";

import { useTheme } from "../../contexts/ThemeContext";
import CountryCodeSelector from "../../components/CountryCodeSelector";
import useDarkMode from "../../hooks/useDarkMode";
import apiClient from "../../utils/apiClient";

import styles from "./InClassRegisterModern.module.css";

const STEPS = [
  {
    id: 1,
    title: "Account",
  },
  {
    id: 2,
    title: "Institution",
  },
  {
    id: 3,
    title: "Security",
  },
];

const ROLE_OPTIONS = [
  {
    value: "student",
    label: "Student",
    description: "Academic account",
    icon: "bx-graduation",
  },
  {
    value: "faculty",
    label: "Faculty",
    description: "Teaching account",
    icon: "bx-briefcase-alt-2",
  },
];

const INITIAL_FORM_DATA = {
  name: "",
  email: "",
  mobile_number: "",
  country_code: "+91",
  role: "student",

  college: "",
  college_id: null,

  department: "",
  department_id: null,

  roll_no: "",
  gender: "",
  date_of_birth: "",

  section: "",
  year_semester: "",
  college_id_number: "",

  employee_id: "",
  designation: "",

  password: "",
  confirmPassword: "",
  address: "",
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^\d{10}$/;

const getPasswordStrength = (password) => {
  if (!password) {
    return {
      score: 0,
      label: "",
      width: "0%",
    };
  }

  let score = 0;

  if (password.length >= 6) score += 1;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  const labels = ["", "Weak", "Fair", "Good", "Strong", "Very strong"];

  return {
    score,
    label: labels[score],
    width: `${(score / 5) * 100}%`,
  };
};

const InClassRegisterModern = () => {
  useDarkMode();

  const navigate = useNavigate();
  const { isDarkMode, toggleTheme } = useTheme();

  const collegeRef = useRef(null);
  const departmentRef = useRef(null);

  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState(INITIAL_FORM_DATA);

  const [validationErrors, setValidationErrors] = useState(
    /** @type {any} */ ({}),
  );
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState("");

  const [collegesList, setCollegesList] = useState([]);
  const [departmentsList, setDepartmentsList] = useState([]);

  const [collegesOpen, setCollegesOpen] = useState(false);
  const [departmentsOpen, setDepartmentsOpen] = useState(false);

  const [collegeSearch, setCollegeSearch] = useState("");
  const [departmentSearch, setDepartmentSearch] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const passwordStrength = useMemo(
    () => getPasswordStrength(formData.password),
    [formData.password],
  );

  useEffect(() => {
    const fetchColleges = async () => {
      try {
        const response = await apiClient.get("/auth/colleges", {
          params: {
            search: collegeSearch,
          },
        });

        setCollegesList(response.data?.colleges || []);
      } catch (error) {
        console.error("Failed to fetch colleges:", error);
        setCollegesList([]);
      }
    };

    const timer = setTimeout(fetchColleges, collegeSearch ? 300 : 0);

    return () => {
      clearTimeout(timer);
    };
  }, [collegeSearch]);

  useEffect(() => {
    const fetchDepartments = async () => {
      try {
        const response = await apiClient.get("/auth/departments", {
          params: {
            search: departmentSearch,
          },
        });

        setDepartmentsList(response.data?.departments || []);
      } catch (error) {
        console.error("Failed to fetch departments:", error);
        setDepartmentsList([]);
      }
    };

    const timer = setTimeout(fetchDepartments, departmentSearch ? 300 : 0);

    return () => {
      clearTimeout(timer);
    };
  }, [departmentSearch]);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (collegeRef.current && !collegeRef.current.contains(event.target)) {
        setCollegesOpen(false);
      }

      if (
        departmentRef.current &&
        !departmentRef.current.contains(event.target)
      ) {
        setDepartmentsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []);

  const clearValidationError = (name) => {
    setValidationErrors((previousErrors) => ({
      ...previousErrors,
      [name]: "",
    }));
  };

  const handleInputChange = (event) => {
    const { name, value } = event.target;

    setFormData((previousData) => ({
      ...previousData,
      [name]: value,
    }));

    clearValidationError(name);
    setServerError("");
  };

  const handleCountryCodeChange = (code) => {
    setFormData((previousData) => ({
      ...previousData,
      country_code: code,
    }));

    clearValidationError("country_code");
    setServerError("");
  };

  const handleRoleChange = (role) => {
    setFormData((previousData) => ({
      ...previousData,
      role,
      roll_no: "",
      section: "",
      year_semester: "",
      college_id_number: "",
      employee_id: "",
      designation: "",
    }));

    setValidationErrors({});
    setServerError("");
  };

  const handleCollegeSearchChange = (event) => {
    const value = event.target.value;

    setCollegeSearch(value);
    setCollegesOpen(true);

    setFormData((previousData) => ({
      ...previousData,
      college: "",
      college_id: null,
    }));

    clearValidationError("college");
  };

  const handleDepartmentSearchChange = (event) => {
    const value = event.target.value;

    setDepartmentSearch(value);
    setDepartmentsOpen(true);

    setFormData((previousData) => ({
      ...previousData,
      department: "",
      department_id: null,
    }));

    clearValidationError("department");
  };

  const handleCollegeSelect = (college) => {
    setFormData((previousData) => ({
      ...previousData,
      college: college.name,
      college_id:
        typeof college.id === "number" ? college.id : Number(college.id),
    }));

    setCollegeSearch("");
    setCollegesOpen(false);

    clearValidationError("college");
  };

  const handleDepartmentSelect = (department) => {
    setFormData((previousData) => ({
      ...previousData,
      department: department.name,
      department_id:
        typeof department.id === "number"
          ? department.id
          : Number(department.id),
    }));

    setDepartmentSearch("");
    setDepartmentsOpen(false);

    clearValidationError("department");
  };

  const validateStep1 = useCallback(() => {
    const errors = {};

    const name = formData.name.trim();
    const email = formData.email.trim();
    const mobileNumber = formData.mobile_number.trim();

    if (!name) {
      errors.name = "Full name is required";
    } else if (name.length < 2) {
      errors.name = "Enter at least 2 characters";
    }

    if (!email) {
      errors.email = "Email address is required";
    } else if (!EMAIL_REGEX.test(email)) {
      errors.email = "Enter a valid email address";
    }

    if (!mobileNumber) {
      errors.mobile_number = "Mobile number is required";
    } else if (!MOBILE_REGEX.test(mobileNumber)) {
      errors.mobile_number = "Enter a valid 10-digit mobile number";
    }

    setValidationErrors(errors);

    return Object.keys(errors).length === 0;
  }, [formData.name, formData.email, formData.mobile_number]);

  const validateStep2 = useCallback(() => {
    const errors = {};

    if (!formData.college_id) {
      errors.college = "Select your institution from the list";
    }

    if (!formData.department_id) {
      errors.department = "Select your department from the list";
    }

    if (formData.role === "student" && !formData.roll_no.trim()) {
      errors.roll_no = "Student ID or roll number is required";
    }

    if (formData.role === "faculty" && !formData.employee_id.trim()) {
      errors.employee_id = "Employee ID is required";
    }

    setValidationErrors(errors);

    return Object.keys(errors).length === 0;
  }, [
    formData.college_id,
    formData.department_id,
    formData.roll_no,
    formData.employee_id,
    formData.role,
  ]);

  const validateStep3 = useCallback(() => {
    const errors = {};

    if (!formData.password) {
      errors.password = "Password is required";
    } else if (formData.password.length < 6) {
      errors.password = "Password must contain at least 6 characters";
    }

    if (!formData.confirmPassword) {
      errors.confirmPassword = "Confirm your password";
    } else if (formData.password !== formData.confirmPassword) {
      errors.confirmPassword = "Passwords do not match";
    }

    setValidationErrors(errors);

    return Object.keys(errors).length === 0;
  }, [formData.password, formData.confirmPassword]);

  const handleSubmit = async () => {
    if (!validateStep3()) {
      return;
    }

    setLoading(true);
    setServerError("");

    try {
      const payload = {
        name: formData.name.trim(),
        email: formData.email.trim().toLowerCase(),
        mobile_number: formData.mobile_number.trim(),
        country_code: formData.country_code,
        password: formData.password,
        role: formData.role,

        college_id: formData.college_id,
        department_id: formData.department_id,

        roll_no: formData.role === "student" ? formData.roll_no.trim() : "",

        gender: formData.gender || null,
        date_of_birth: formData.date_of_birth || null,
        address: formData.address.trim(),

        section: formData.role === "student" ? formData.section : "",

        year_semester:
          formData.role === "student" ? formData.year_semester : "",

        college_id_number:
          formData.role === "student" ? formData.college_id_number.trim() : "",

        employee_id:
          formData.role === "faculty" ? formData.employee_id.trim() : "",

        designation: formData.role === "faculty" ? formData.designation : "",
      };

      const response = await apiClient.post("/auth/register", payload);

      const token = response.data?.token;
      const userId = response.data?.userId || response.data?.user?.id;

      const role =
        response.data?.role || response.data?.user?.role || formData.role;

      if (!userId) {
        throw new Error("Registration succeeded but user ID was not returned");
      }

      if (token) {
        localStorage.setItem("inclass_token", token);
      }

      localStorage.setItem("user_id", String(userId));
      localStorage.setItem("user_role", role);

      navigate(`/onboard/biometrics?userId=${userId}`);
    } catch (error) {
      console.error("Registration failed:", error);

      const message =
        error.response?.data?.error?.message ||
        error.response?.data?.message ||
        error.message ||
        "Registration failed. Please try again.";

      setServerError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleNext = async () => {
    if (loading) {
      return;
    }

    if (currentStep === 1) {
      if (validateStep1()) {
        setCurrentStep(2);
      }

      return;
    }

    if (currentStep === 2) {
      if (validateStep2()) {
        setCurrentStep(3);
      }

      return;
    }

    await handleSubmit();
  };

  const handlePrevious = () => {
    if (loading) {
      return;
    }

    setValidationErrors({});
    setServerError("");

    setCurrentStep((previousStep) => Math.max(1, previousStep - 1));
  };

  return (
    <main className={styles.registerPage}>
      <header className={styles.header}>
        <button
          type="button"
          className={styles.brand}
          onClick={() => navigate("/")}
          aria-label="Go to InClass homepage"
        >
          <span className={styles.brandIcon}>
            <i className="bx bx-scan" />
          </span>

          <span>InClass</span>
        </button>

        <div className={styles.headerActions}>
          <div className={styles.signInHeader}>
            <span>Already registered?</span>

            <button
              type="button"
              onClick={() => navigate("/login")}
              disabled={loading}
            >
              Sign in
            </button>
          </div>

          <button
            type="button"
            className={styles.themeToggle}
            onClick={toggleTheme}
            aria-label="Toggle theme"
            title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
          >
            <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} />
          </button>
        </div>
      </header>

      <div className={styles.pageContent}>
        <section className={styles.registration}>
          <div className={styles.registrationHeader}>
            <div>
              <h1>
                {currentStep === 1 && "Create your account"}
                {currentStep === 2 && "Your institution"}
                {currentStep === 3 && "Secure your account"}
              </h1>

              <p>
                {currentStep === 1 &&
                  "Start your InClass setup with your basic details."}

                {currentStep === 2 &&
                  "Connect your account to your institutional identity."}

                {currentStep === 3 &&
                  "Create a password before biometric enrollment."}
              </p>
            </div>

            <span className={styles.stepCount}>
              Step {currentStep} of {STEPS.length}
            </span>
          </div>

          <div className={styles.stepper}>
            {STEPS.map((step, index) => {
              const isActive = currentStep === step.id;
              const isCompleted = currentStep > step.id;

              return (
                <React.Fragment key={step.id}>
                  <div
                    className={`${styles.step} ${
                      isActive ? styles.stepActive : ""
                    } ${isCompleted ? styles.stepCompleted : ""}`}
                  >
                    <span className={styles.stepDot}>
                      {isCompleted ? <i className="bx bx-check" /> : step.id}
                    </span>

                    <span className={styles.stepTitle}>{step.title}</span>
                  </div>

                  {index < STEPS.length - 1 && (
                    <div
                      className={`${styles.stepLine} ${
                        isCompleted ? styles.stepLineCompleted : ""
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {serverError && (
            <div className={styles.alert} role="alert">
              <i className="bx bx-error-circle" />

              <span>{serverError}</span>
            </div>
          )}

          <div className={styles.formArea}>
            {currentStep === 1 && (
              <div className={styles.formStep}>
                <div className={styles.formGroup}>
                  <label htmlFor="name">Full name</label>

                  <div
                    className={`${styles.inputField} ${
                      validationErrors.name ? styles.inputError : ""
                    }`}
                  >
                    <input
                      id="name"
                      type="text"
                      name="name"
                      placeholder="Enter your full name"
                      value={formData.name}
                      onChange={handleInputChange}
                      disabled={loading}
                      autoComplete="name"
                      autoFocus
                    />
                  </div>

                  {validationErrors.name && (
                    <span className={styles.errorText}>
                      {validationErrors.name}
                    </span>
                  )}
                </div>

                <div className={styles.formGroup}>
                  <label htmlFor="email">Email address</label>

                  <div
                    className={`${styles.inputField} ${
                      validationErrors.email ? styles.inputError : ""
                    }`}
                  >
                    <input
                      id="email"
                      type="email"
                      name="email"
                      placeholder="name@college.edu"
                      value={formData.email}
                      onChange={handleInputChange}
                      disabled={loading}
                      autoComplete="email"
                    />
                  </div>

                  {validationErrors.email && (
                    <span className={styles.errorText}>
                      {validationErrors.email}
                    </span>
                  )}
                </div>

                <div className={styles.formGroup}>
                  <label htmlFor="mobile">Mobile number</label>

                  <div className={styles.mobileInput}>
                    <CountryCodeSelector
                      value={formData.country_code}
                      onChange={handleCountryCodeChange}
                      error={validationErrors.country_code}
                    />

                    <div
                      className={`${styles.inputField} ${
                        validationErrors.mobile_number ? styles.inputError : ""
                      }`}
                    >
                      <input
                        id="mobile"
                        type="tel"
                        name="mobile_number"
                        placeholder="10-digit mobile number"
                        value={formData.mobile_number}
                        onChange={handleInputChange}
                        disabled={loading}
                        autoComplete="tel-national"
                        inputMode="numeric"
                        maxLength={10}
                      />
                    </div>
                  </div>

                  {validationErrors.mobile_number && (
                    <span className={styles.errorText}>
                      {validationErrors.mobile_number}
                    </span>
                  )}
                </div>

                <div className={styles.formGroup}>
                  <label>I am joining as</label>

                  <div className={styles.roleOptions}>
                    {ROLE_OPTIONS.map((role) => (
                      <button
                        key={role.value}
                        type="button"
                        className={`${styles.roleOption} ${
                          formData.role === role.value
                            ? styles.roleSelected
                            : ""
                        }`}
                        onClick={() => handleRoleChange(role.value)}
                        disabled={loading}
                      >
                        <span className={styles.roleIcon}>
                          <i className={`bx ${role.icon}`} />
                        </span>

                        <span className={styles.roleText}>
                          <strong>{role.label}</strong>
                          <small>{role.description}</small>
                        </span>

                        <span className={styles.radio}>
                          <span />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {currentStep === 2 && (
              <div className={styles.formStep}>
                <div className={styles.formGroup}>
                  <label htmlFor="college">Institution</label>

                  <div className={styles.autocomplete} ref={collegeRef}>
                    <div
                      className={`${styles.inputField} ${
                        validationErrors.college ? styles.inputError : ""
                      }`}
                    >
                      <i className="bx bx-buildings" />

                      <input
                        id="college"
                        type="text"
                        placeholder="Search your institution"
                        value={collegeSearch || formData.college}
                        onChange={handleCollegeSearchChange}
                        onFocus={() => setCollegesOpen(true)}
                        disabled={loading}
                        autoComplete="off"
                        autoFocus
                      />
                    </div>

                    {collegesOpen && (
                      <div className={styles.dropdown}>
                        {collegesList.length > 0 ? (
                          collegesList.map((college) => (
                            <button
                              key={college.id}
                              type="button"
                              className={styles.dropdownItem}
                              onClick={() => handleCollegeSelect(college)}
                            >
                              <i className="bx bx-buildings" />
                              <span>{college.name}</span>
                            </button>
                          ))
                        ) : (
                          <div className={styles.dropdownEmpty}>
                            No institutions found
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {validationErrors.college && (
                    <span className={styles.errorText}>
                      {validationErrors.college}
                    </span>
                  )}
                </div>

                <div className={styles.formGroup}>
                  <label htmlFor="department">Department</label>

                  <div className={styles.autocomplete} ref={departmentRef}>
                    <div
                      className={`${styles.inputField} ${
                        validationErrors.department ? styles.inputError : ""
                      }`}
                    >
                      <i className="bx bx-grid-alt" />

                      <input
                        id="department"
                        type="text"
                        placeholder="Search your department"
                        value={departmentSearch || formData.department}
                        onChange={handleDepartmentSearchChange}
                        onFocus={() => setDepartmentsOpen(true)}
                        disabled={loading}
                        autoComplete="off"
                      />
                    </div>

                    {departmentsOpen && (
                      <div className={styles.dropdown}>
                        {departmentsList.length > 0 ? (
                          departmentsList.map((department) => (
                            <button
                              key={department.id}
                              type="button"
                              className={styles.dropdownItem}
                              onClick={() => handleDepartmentSelect(department)}
                            >
                              <i className="bx bx-grid-alt" />
                              <span>{department.name}</span>
                            </button>
                          ))
                        ) : (
                          <div className={styles.dropdownEmpty}>
                            No departments found
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {validationErrors.department && (
                    <span className={styles.errorText}>
                      {validationErrors.department}
                    </span>
                  )}
                </div>

                {formData.role === "student" && (
                  <>
                    <div className={styles.formGroup}>
                      <label htmlFor="roll_no">Student ID / Roll number</label>

                      <div
                        className={`${styles.inputField} ${
                          validationErrors.roll_no ? styles.inputError : ""
                        }`}
                      >
                        <input
                          id="roll_no"
                          type="text"
                          name="roll_no"
                          placeholder="Enter your student ID"
                          value={formData.roll_no}
                          onChange={handleInputChange}
                          disabled={loading}
                        />
                      </div>

                      {validationErrors.roll_no && (
                        <span className={styles.errorText}>
                          {validationErrors.roll_no}
                        </span>
                      )}
                    </div>

                    <div className={styles.fieldRow}>
                      <div className={styles.formGroup}>
                        <label htmlFor="section">Section</label>

                        <div className={styles.inputField}>
                          <select
                            id="section"
                            name="section"
                            value={formData.section}
                            onChange={handleInputChange}
                            disabled={loading}
                          >
                            <option value="">Select section</option>
                            <option value="A">Section A</option>
                            <option value="B">Section B</option>
                            <option value="C">Section C</option>
                            <option value="D">Section D</option>
                            <option value="E">Section E</option>
                          </select>
                        </div>
                      </div>

                      <div className={styles.formGroup}>
                        <label htmlFor="year_semester">Academic level</label>

                        <div className={styles.inputField}>
                          <select
                            id="year_semester"
                            name="year_semester"
                            value={formData.year_semester}
                            onChange={handleInputChange}
                            disabled={loading}
                          >
                            <option value="">Select level</option>
                            <option value="1st Year">1st Year</option>
                            <option value="2nd Year">2nd Year</option>
                            <option value="3rd Year">3rd Year</option>
                            <option value="4th Year">4th Year</option>
                            <option value="5th Year">5th Year</option>
                            <option value="Sem 1">Semester 1</option>
                            <option value="Sem 2">Semester 2</option>
                            <option value="Sem 3">Semester 3</option>
                            <option value="Sem 4">Semester 4</option>
                            <option value="Sem 5">Semester 5</option>
                            <option value="Sem 6">Semester 6</option>
                            <option value="Sem 7">Semester 7</option>
                            <option value="Sem 8">Semester 8</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className={styles.formGroup}>
                      <label htmlFor="college_id_number">
                        College ID number
                        <span>Optional</span>
                      </label>

                      <div className={styles.inputField}>
                        <input
                          id="college_id_number"
                          type="text"
                          name="college_id_number"
                          placeholder="Example: 23CSB0A46"
                          value={formData.college_id_number}
                          onChange={handleInputChange}
                          disabled={loading}
                        />
                      </div>
                    </div>
                  </>
                )}

                {formData.role === "faculty" && (
                  <>
                    <div className={styles.formGroup}>
                      <label htmlFor="employee_id">Employee ID</label>

                      <div
                        className={`${styles.inputField} ${
                          validationErrors.employee_id ? styles.inputError : ""
                        }`}
                      >
                        <input
                          id="employee_id"
                          type="text"
                          name="employee_id"
                          placeholder="Enter your employee ID"
                          value={formData.employee_id}
                          onChange={handleInputChange}
                          disabled={loading}
                        />
                      </div>

                      {validationErrors.employee_id && (
                        <span className={styles.errorText}>
                          {validationErrors.employee_id}
                        </span>
                      )}
                    </div>

                    <div className={styles.formGroup}>
                      <label htmlFor="designation">Designation</label>

                      <div className={styles.inputField}>
                        <select
                          id="designation"
                          name="designation"
                          value={formData.designation}
                          onChange={handleInputChange}
                          disabled={loading}
                        >
                          <option value="">Select designation</option>
                          <option value="Professor">Professor</option>
                          <option value="Associate Professor">
                            Associate Professor
                          </option>
                          <option value="Assistant Professor">
                            Assistant Professor
                          </option>
                          <option value="Lecturer">Lecturer</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {currentStep === 3 && (
              <div className={styles.formStep}>
                <div className={styles.nextStepNotice}>
                  <span>
                    <i className="bx bx-scan" />
                  </span>

                  <div>
                    <strong>Biometric enrollment is next</strong>

                    <p>
                      After your account is created, we'll continue with your
                      biometric identity setup.
                    </p>
                  </div>
                </div>

                <div className={styles.formGroup}>
                  <label htmlFor="password">Password</label>

                  <div
                    className={`${styles.inputField} ${
                      validationErrors.password ? styles.inputError : ""
                    }`}
                  >
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      name="password"
                      placeholder="Create a secure password"
                      value={formData.password}
                      onChange={handleInputChange}
                      disabled={loading}
                      autoComplete="new-password"
                      autoFocus
                    />

                    <button
                      type="button"
                      className={styles.passwordToggle}
                      onClick={() =>
                        setShowPassword((previousValue) => !previousValue)
                      }
                      disabled={loading}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                    >
                      <i
                        className={`bx ${showPassword ? "bx-hide" : "bx-show"}`}
                      />
                    </button>
                  </div>

                  {formData.password && (
                    <div className={styles.passwordStrength}>
                      <div className={styles.strengthDetails}>
                        <span>Password strength</span>
                        <strong>{passwordStrength.label}</strong>
                      </div>

                      <div className={styles.strengthTrack}>
                        <div
                          className={`${styles.strengthFill} ${
                            styles[`strength${passwordStrength.score}`]
                          }`}
                          style={{
                            width: passwordStrength.width,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {validationErrors.password && (
                    <span className={styles.errorText}>
                      {validationErrors.password}
                    </span>
                  )}
                </div>

                <div className={styles.formGroup}>
                  <label htmlFor="confirmPassword">Confirm password</label>

                  <div
                    className={`${styles.inputField} ${
                      validationErrors.confirmPassword ? styles.inputError : ""
                    }`}
                  >
                    <input
                      id="confirmPassword"
                      type={showConfirmPassword ? "text" : "password"}
                      name="confirmPassword"
                      placeholder="Enter your password again"
                      value={formData.confirmPassword}
                      onChange={handleInputChange}
                      disabled={loading}
                      autoComplete="new-password"
                    />

                    <button
                      type="button"
                      className={styles.passwordToggle}
                      onClick={() =>
                        setShowConfirmPassword(
                          (previousValue) => !previousValue,
                        )
                      }
                      disabled={loading}
                      aria-label={
                        showConfirmPassword ? "Hide password" : "Show password"
                      }
                    >
                      <i
                        className={`bx ${
                          showConfirmPassword ? "bx-hide" : "bx-show"
                        }`}
                      />
                    </button>
                  </div>

                  {validationErrors.confirmPassword && (
                    <span className={styles.errorText}>
                      {validationErrors.confirmPassword}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className={styles.formActions}>
            {currentStep > 1 && (
              <button
                type="button"
                className={styles.backButton}
                onClick={handlePrevious}
                disabled={loading}
              >
                <i className="bx bx-left-arrow-alt" />
                Back
              </button>
            )}

            <button
              type="button"
              className={styles.continueButton}
              onClick={handleNext}
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className={styles.spinner} />
                  Creating account
                </>
              ) : currentStep === STEPS.length ? (
                <>
                  Continue to biometrics
                  <i className="bx bx-right-arrow-alt" />
                </>
              ) : (
                <>
                  Continue
                  <i className="bx bx-right-arrow-alt" />
                </>
              )}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
};

export default InClassRegisterModern;
