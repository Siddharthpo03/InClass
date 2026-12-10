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
import { saveOnboardingSession } from "../../utils/onboardingSession";
import fav from "../../assets/favicon.jpg";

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
    icon: "bx-book-open",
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

const SECTION_OPTIONS = ["A", "B", "C", "D", "E"].map((letter) => ({
  value: letter,
  label: `Section ${letter}`,
}));

// Semester 1-10; the year is shown alongside so either way of counting works
const LEVEL_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
  value: String(n),
  label: `Semester ${n} (year ${Math.ceil(n / 2)})`,
}));

const DESIGNATION_OPTIONS = [
  "Professor",
  "Associate Professor",
  "Assistant Professor",
  "Lecturer",
].map((value) => ({ value, label: value }));

// Touch screens get the phone's own picker; mouse users get a dropdown that matches the site
function useCoarsePointer() {
  const query = "(pointer: coarse)";
  const [coarse, setCoarse] = useState(
    () => typeof window !== "undefined" && window.matchMedia(query).matches,
  );

  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = (event) => setCoarse(event.matches);
    setCoarse(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return coarse;
}

const SelectField = ({
  id,
  name,
  value,
  options,
  placeholder,
  disabled,
  onChange,
}) => {
  const coarse = useCoarsePointer();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);

  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const handleOutside = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);

    return () => {
      document.removeEventListener("mousedown", handleOutside);
    };
  }, [open]);

  useEffect(() => {
    if (open && activeIndex >= 0) {
      listRef.current?.children[activeIndex]?.scrollIntoView({
        block: "nearest",
      });
    }
  }, [open, activeIndex]);

  if (coarse) {
    return (
      <div className={styles.inputField}>
        <select
          id={id}
          name={name}
          value={value}
          onChange={onChange}
          disabled={disabled}
        >
          <option value="">{placeholder}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  const openList = () => {
    setActiveIndex(
      Math.max(
        0,
        options.findIndex((option) => option.value === value),
      ),
    );
    setOpen(true);
  };

  const commit = (nextValue) => {
    onChange({ target: { name, value: nextValue } });
    setOpen(false);
    buttonRef.current?.focus();
  };

  const handleKeyDown = (event) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) {
          openList();
        } else {
          setActiveIndex((index) => Math.min(options.length - 1, index + 1));
        }
        break;
      case "ArrowUp":
        event.preventDefault();
        if (!open) {
          openList();
        } else {
          setActiveIndex((index) => Math.max(0, index - 1));
        }
        break;
      case "Home":
        if (open) {
          event.preventDefault();
          setActiveIndex(0);
        }
        break;
      case "End":
        if (open) {
          event.preventDefault();
          setActiveIndex(options.length - 1);
        }
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (open && activeIndex >= 0) {
          commit(options[activeIndex].value);
        } else {
          openList();
        }
        break;
      case "Escape":
        if (open) {
          event.stopPropagation();
          setOpen(false);
        }
        break;
      case "Tab":
        setOpen(false);
        break;
      default:
    }
  };

  return (
    <div className={styles.autocomplete} ref={wrapRef}>
      <button
        type="button"
        id={id}
        ref={buttonRef}
        className={styles.selectButton}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
      >
        <span
          className={selected ? styles.selectValue : styles.selectPlaceholder}
        >
          {selected ? selected.label : placeholder}
        </span>
        <i
          className={`bx bx-chevron-down ${open ? styles.chevronOpen : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <ul
          className={styles.dropdown}
          id={`${id}-list`}
          role="listbox"
          ref={listRef}
          tabIndex={-1}
        >
          {options.map((option, index) => {
            const isSelected = option.value === value;

            return (
              <li
                key={option.value}
                role="option"
                aria-selected={isSelected}
                className={`${styles.selectOption} ${index === activeIndex ? styles.selectOptionActive : ""
                  } ${isSelected ? styles.selectOptionSelected : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => commit(option.value)}
                onMouseEnter={() => setActiveIndex(index)}
              >
                <span>{option.label}</span>
                {isSelected && (
                  <i className="bx bx-check" aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const InClassRegisterModern = () => {
  useDarkMode();

  const navigate = useNavigate();
  const { isDarkMode, toggleTheme } = useTheme();

  const collegeRef = useRef(null);
  const departmentRef = useRef(null);
  const headingRef = useRef(null);
  const continueRef = useRef(null);
  const firstRenderRef = useRef(true);

  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState(INITIAL_FORM_DATA);

  const [validationErrors, setValidationErrors] = useState(
    /** @type {any} */({}),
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

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setCollegesOpen(false);
        setDepartmentsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  // When the step changes, go back to the top and move focus to the new heading
  // (instead of autofocusing a field, which would pop the keyboard open on phones)
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }

    window.scrollTo(0, 0);
    headingRef.current?.focus();
  }, [currentStep]);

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
    } else if (formData.password.length < 8) {
      errors.password = "Use at least 8 characters";
    } else if (!/[A-Za-z]/.test(formData.password) || !/[0-9]/.test(formData.password)) {
      errors.password = "Use at least one letter and one number";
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

      const userId = response.data?.userId || response.data?.user?.id;

      const role =
        response.data?.role || response.data?.user?.role || formData.role;

      if (!userId || !response.data?.onboardingToken) {
        throw new Error("Registration succeeded but the signup session was not returned");
      }

      // The account stays inactive until email + face are verified on the
      // next page. No login token is stored; the onboarding token below only
      // unlocks onboarding for this tab.
      localStorage.removeItem("inclass_token");
      saveOnboardingSession({
        userId,
        onboardingToken: response.data.onboardingToken,
        role,
        approvalStatus: response.data?.approvalStatus,
        emailVerified: false,
      });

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
    <div className={`${styles.registerPage} ${isDarkMode ? styles.dark : ""}`}>
      {/* Discreet floating theme toggle - no navbar! */}
      <button
        type="button"
        className={styles.themeToggleFloating}
        onClick={toggleTheme}
        aria-label={
          isDarkMode ? "Switch to light mode" : "Switch to dark mode"
        }
        title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
      >
        <i className={`bx ${isDarkMode ? "bx-sun" : "bx-moon"}`} aria-hidden="true" />
      </button>

      {/* Phone header (hidden on larger screens) */}
      <header className={styles.hero}>
        <button
          type="button"
          className={styles.heroBrand}
          onClick={() => navigate("/")}
          aria-label="InClass Home"
        >
          <img src={fav} alt="" className={styles.heroLogo} />
          <span>InClass</span>
        </button>

        <p className={styles.heroTitle}>
          Set up in
          <br />
          <span>three steps.</span>
        </p>
      </header>

      <div className={styles.registerWrapper}>
        <div className={styles.authCard}>
          <div className={styles.brandHeader}>
            <button
              type="button"
              className={styles.brandLogoBtn}
              onClick={() => navigate("/")}
              aria-label="InClass Home"
            >
              <span className={styles.brandWordmark}>
                InClass<span className={styles.brandDot}>.</span>
              </span>
            </button>

            <h1 className={styles.cardTitle} ref={headingRef} tabIndex={-1}>
              {currentStep === 1 && "Create your account"}
              {currentStep === 2 && "Your institution"}
              {currentStep === 3 && "Secure your account"}
            </h1>

            <p className={styles.cardSubtitle}>
              {currentStep === 1 &&
                "Enter your personal details to begin attendance tracking."}
              {currentStep === 2 &&
                "Link your profile with your official academic department."}
              {currentStep === 3 &&
                "Set a password before completing biometric verification."}
            </p>
          </div>

          <div
            className={styles.stepper}
            role="group"
            aria-label={`Step ${currentStep} of ${STEPS.length}`}
          >
            {STEPS.map((step, index) => {
              const isActive = currentStep === step.id;
              const isCompleted = currentStep > step.id;

              return (
                <React.Fragment key={step.id}>
                  <div
                    className={`${styles.step} ${isActive ? styles.stepActive : ""
                      } ${isCompleted ? styles.stepCompleted : ""}`}
                    aria-current={isActive ? "step" : undefined}
                  >
                    <span className={styles.stepDot}>
                      {isCompleted ? <i className="bx bx-check" aria-hidden="true" /> : step.id}
                    </span>

                    <span className={styles.stepTitle}>{step.title}</span>
                  </div>

                  {index < STEPS.length - 1 && (
                    <div
                      className={`${styles.stepLine} ${isCompleted ? styles.stepLineCompleted : ""
                        }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {serverError && (
            <div className={styles.alert} role="alert">
              <i className="bx bx-error-circle" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}

          <form
            className={styles.form}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();

              // Ignore submits triggered by any other button inside the form
              const submitter = event.nativeEvent?.submitter;
              if (submitter && submitter !== continueRef.current) {
                return;
              }

              handleNext();
            }}
          >
            <div className={styles.formArea}>
              {currentStep === 1 && (
                <div className={styles.formStep}>
                  <div className={styles.formGroup}>
                    <label htmlFor="name">Full name</label>

                    <div
                      className={`${styles.inputField} ${validationErrors.name ? styles.inputError : ""
                        }`}
                    >
                      <i className="bx bx-user" aria-hidden="true" />
                      <input
                        id="name"
                        type="text"
                        name="name"
                        placeholder="Enter your full name"
                        value={formData.name}
                        onChange={handleInputChange}
                        disabled={loading}
                        autoComplete="name"
                        autoCapitalize="words"
                      />
                    </div>

                    {validationErrors.name && (
                      <span className={styles.errorText} role="alert">
                        {validationErrors.name}
                      </span>
                    )}
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="email">Email address</label>

                    <div
                      className={`${styles.inputField} ${validationErrors.email ? styles.inputError : ""
                        }`}
                    >
                      <i className="bx bx-envelope" aria-hidden="true" />
                      <input
                        id="email"
                        type="email"
                        name="email"
                        placeholder="name@college.edu"
                        value={formData.email}
                        onChange={handleInputChange}
                        disabled={loading}
                        autoComplete="email"
                        inputMode="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                      />
                    </div>

                    {validationErrors.email && (
                      <span className={styles.errorText} role="alert">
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
                        className={`${styles.inputField} ${validationErrors.mobile_number ? styles.inputError : ""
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
                      <span className={styles.errorText} role="alert">
                        {validationErrors.mobile_number}
                      </span>
                    )}
                  </div>

                  <div className={styles.formGroup}>
                    <span className={styles.label} id="role-label">
                      I am joining as
                    </span>

                    <div
                      className={styles.roleGrid}
                      role="radiogroup"
                      aria-labelledby="role-label"
                    >
                      {ROLE_OPTIONS.map((option) => {
                        const isActive = formData.role === option.value;

                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={isActive}
                            className={`${styles.roleCard} ${isActive ? styles.roleCardActive : ""
                              }`}
                            onClick={() => handleRoleChange(option.value)}
                            disabled={loading}
                          >
                            <span className={styles.roleIcon}>
                              <i
                                className={`bx ${option.icon}`}
                                aria-hidden="true"
                              />
                            </span>
                            <span className={styles.roleText}>
                              <strong>{option.label}</strong>
                              <small>{option.description}</small>
                            </span>
                            <i
                              className={`bx bx-check-circle ${styles.roleCheck}`}
                              aria-hidden="true"
                            />
                          </button>
                        );
                      })}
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
                        className={`${styles.inputField} ${validationErrors.college ? styles.inputError : ""
                          }`}
                      >
                        <i className="bx bx-buildings" aria-hidden="true" />

                        <input
                          id="college"
                          type="text"
                          placeholder="Search your institution"
                          value={collegeSearch || formData.college}
                          onChange={handleCollegeSearchChange}
                          onFocus={() => setCollegesOpen(true)}
                          disabled={loading}
                          autoComplete="off"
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
                                <i className="bx bx-buildings" aria-hidden="true" />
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
                      <span className={styles.errorText} role="alert">
                        {validationErrors.college}
                      </span>
                    )}
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="department">Department</label>

                    <div className={styles.autocomplete} ref={departmentRef}>
                      <div
                        className={`${styles.inputField} ${validationErrors.department ? styles.inputError : ""
                          }`}
                      >
                        <i className="bx bx-grid-alt" aria-hidden="true" />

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
                                <i className="bx bx-grid-alt" aria-hidden="true" />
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
                      <span className={styles.errorText} role="alert">
                        {validationErrors.department}
                      </span>
                    )}
                  </div>

                  {formData.role === "student" && (
                    <>
                      <div className={styles.formGroup}>
                        <label htmlFor="roll_no">Student ID / Roll number</label>

                        <div
                          className={`${styles.inputField} ${validationErrors.roll_no ? styles.inputError : ""
                            }`}
                        >
                          <i className="bx bx-id-card" aria-hidden="true" />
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
                          <span className={styles.errorText} role="alert">
                            {validationErrors.roll_no}
                          </span>
                        )}
                      </div>

                      <div className={styles.fieldRow}>
                        <div className={styles.formGroup}>
                          <label htmlFor="section">Section</label>

                          <SelectField
                            id="section"
                            name="section"
                            value={formData.section}
                            onChange={handleInputChange}
                            disabled={loading}
                            options={SECTION_OPTIONS}
                            placeholder="Select section"
                          />
                        </div>

                        <div className={styles.formGroup}>
                          <label htmlFor="year_semester">Current semester</label>

                          <SelectField
                            id="year_semester"
                            name="year_semester"
                            value={formData.year_semester}
                            onChange={handleInputChange}
                            disabled={loading}
                            options={LEVEL_OPTIONS}
                            placeholder="Select semester"
                          />
                        </div>
                      </div>

                      <div className={styles.formGroup}>
                        <label htmlFor="college_id_number">
                          College ID number
                          <span>Optional</span>
                        </label>

                        <div className={styles.inputField}>
                          <i className="bx bx-hash" aria-hidden="true" />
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
                          className={`${styles.inputField} ${validationErrors.employee_id ? styles.inputError : ""
                            }`}
                        >
                          <i className="bx bx-id-card" aria-hidden="true" />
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
                          <span className={styles.errorText} role="alert">
                            {validationErrors.employee_id}
                          </span>
                        )}
                      </div>

                      <div className={styles.formGroup}>
                        <label htmlFor="designation">Designation</label>

                        <SelectField
                          id="designation"
                          name="designation"
                          value={formData.designation}
                          onChange={handleInputChange}
                          disabled={loading}
                          options={DESIGNATION_OPTIONS}
                          placeholder="Select designation"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}

              {currentStep === 3 && (
                <div className={styles.formStep}>
                  <div className={styles.nextStepNotice}>
                    <span>
                      <i className="bx bx-scan" aria-hidden="true" />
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
                      className={`${styles.inputField} ${validationErrors.password ? styles.inputError : ""
                        }`}
                    >
                      <i className="bx bx-lock-alt" aria-hidden="true" />
                      <input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        name="password"
                        placeholder="Create a secure password"
                        value={formData.password}
                        onChange={handleInputChange}
                        disabled={loading}
                        autoComplete="new-password"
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
                        aria-pressed={showPassword}
                      >
                        <i
                          className={`bx ${showPassword ? "bx-hide" : "bx-show"}`} aria-hidden="true"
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
                            className={`${styles.strengthFill} ${styles[`strength${passwordStrength.score}`]
                              }`}
                            style={{
                              width: passwordStrength.width,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {validationErrors.password && (
                      <span className={styles.errorText} role="alert">
                        {validationErrors.password}
                      </span>
                    )}
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="confirmPassword">Confirm password</label>

                    <div
                      className={`${styles.inputField} ${validationErrors.confirmPassword ? styles.inputError : ""
                        }`}
                    >
                      <i className="bx bx-lock-alt" aria-hidden="true" />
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
                        aria-pressed={showConfirmPassword}
                      >
                        <i
                          className={`bx ${showConfirmPassword ? "bx-hide" : "bx-show"
                            }`} aria-hidden="true"
                        />
                      </button>
                    </div>

                    {validationErrors.confirmPassword && (
                      <span className={styles.errorText} role="alert">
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
                  <i className="bx bx-left-arrow-alt" aria-hidden="true" />
                  Back
                </button>
              )}

              <button
                type="submit"
                ref={continueRef}
                className={styles.continueButton}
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
                    <i className="bx bx-right-arrow-alt" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    Continue
                    <i className="bx bx-right-arrow-alt" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Instagram / Meta style switch card */}
        <div className={styles.subCard}>
          <span>Already have an account? </span>
          <button
            type="button"
            className={styles.switchLink}
            onClick={() => navigate("/login")}
            disabled={loading}
          >
            Log in
          </button>
        </div>

        <footer className={styles.footer}>
          <nav className={styles.footerLinks} aria-label="Site links">
            <button type="button" onClick={() => navigate("/about")}>About</button>
            <button type="button" onClick={() => navigate("/features")}>Features</button>
            <button type="button" onClick={() => navigate("/privacy")}>Privacy</button>
            <button type="button" onClick={() => navigate("/terms")}>Terms</button>
            <button type="button" onClick={() => navigate("/contact")}>Contact</button>
          </nav>
          <p className={styles.copyright}>
            © {new Date().getFullYear()} Siddharth Pulugujja · InClass
          </p>
        </footer>
      </div>
    </div>
  );
};

export default InClassRegisterModern;