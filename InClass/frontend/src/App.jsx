import React, { Suspense, lazy } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "./contexts/ThemeContext";
import { AuthProvider } from "./contexts/AuthContext";
import "./styles/designTokens.css";
import LoadingSpinner from "./components/shared/LoadingSpinner";
import ErrorBoundary from "./components/shared/ErrorBoundary";
import ProtectedRoute from "./components/shared/ProtectedRoute";
import CookieConsent from "./components/CookieConsent";
import ScrollToTop from "./components/ScrollToTop";

const Homepage = lazy(() => import("./pages/Homepage"));
const InClassLogin = lazy(() => import("./pages/Login/InClassLoginModern"));
const InClassRegister = lazy(
  () => import("./pages/Register/InClassRegisterModern"),
);
const OnboardBiometrics = lazy(
  () => import("./pages/Onboard/OnboardBiometricsModern"),
);
const InClassStudent = lazy(
  () => import("./pages/Student/InClassStudentModern"),
);
const InClassProfile = lazy(() => import("./pages/Student/InClassProfile"));
const StudentAttendance = lazy(() => import("./pages/Student/StudentAttendance"));
const PendingApproval = lazy(
  () => import("./pages/PendingApproval/PendingApproval"),
);
const InClassFaculty = lazy(() => import("./pages/Faculty/InClassFaculty"));
const AdminLogin = lazy(() => import("./pages/Admin/AdminLogin"));
const AdminOverview = lazy(() => import("./pages/Admin/AdminOverview"));
const AdminApprovals = lazy(() => import("./pages/Admin/AdminApprovals"));
const AdminPeople = lazy(() => import("./pages/Admin/AdminPeople"));
const AdminPerson = lazy(() => import("./pages/Admin/AdminPerson"));
const AdminInstitution = lazy(() => import("./pages/Admin/AdminInstitution"));
const AdminActivity = lazy(() => import("./pages/Admin/AdminActivity"));
const AdminAccount = lazy(() => import("./pages/Admin/AdminAccount"));
const AdminReports = lazy(() => import("./pages/Admin/AdminReports"));
const AdminMessages = lazy(() => import("./pages/Admin/AdminMessages"));
const EmailSettings = lazy(() => import("./pages/EmailSettings/EmailSettings"));
const NotFound = lazy(() => import("./pages/NotFound"));

// Admin portal pages share the same guard and error screen
const adminPage = (element) => (
  <ProtectedRoute allowedRoles={["admin"]}>
    <ErrorBoundary fallbackMessage="Something went wrong in the admin portal." homeUrl="/admin/dashboard">
      {element}
    </ErrorBoundary>
  </ProtectedRoute>
);
const InClassForgotPass = lazy(
  () => import("./pages/ForgotPass/InClassForgotPass"),
);
const About = lazy(() => import("./pages/About"));
const Features = lazy(() => import("./pages/Features"));
const Contact = lazy(() => import("./pages/Contact"));
const Report = lazy(() => import("./pages/Report"));
const TermsOfUse = lazy(() => import("./pages/TermsOfUse"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const Careers = lazy(() => import("./pages/Careers"));
const CookieDeclaration = lazy(() => import("./pages/CookieDeclaration"));
const JobApplication = lazy(() => import("./pages/JobApplication"));
const HelpCenter = lazy(() => import("./pages/HelpCenter"));
const Documentation = lazy(() => import("./pages/Documentation"));
const Blog = lazy(() => import("./pages/Blog"));
const Developers = lazy(() => import("./pages/Developers"));
const Support = lazy(() => import("./pages/Support"));
const Newsletter = lazy(() => import("./pages/Newsletter"));
const SocialMedia = lazy(() => import("./pages/SocialMedia"));
const Accessibility = lazy(() => import("./pages/Accessibility"));
const CommunityGuidelines = lazy(() => import("./pages/CommunityGuidelines"));
const Preview = lazy(() => import("./pages/Preview"));
const FacultyCourses = lazy(() => import("./pages/Faculty/FacultyCourses"));
const CourseDetail = lazy(() => import("./pages/Faculty/CourseDetail"));
const SessionsList = lazy(() => import("./pages/Faculty/SessionsList"));
const FacultyRequests = lazy(() => import("./pages/Faculty/FacultyRequests"));
const StartAttendance = lazy(() => import("./pages/Faculty/Attendance/StartAttendance"));
const LiveSession = lazy(() => import("./pages/Faculty/Attendance/LiveSession"));
const BiometricOnboard = lazy(() => import("./pages/Faculty/BiometricOnboard"));

const CourseRegistration = lazy(
  () => import("./pages/Student/CourseRegistration"),
);

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ErrorBoundary showDetails={import.meta.env.DEV}>
          <div className="app-main-content">
            <ScrollToTop />
            <Suspense
              fallback={<LoadingSpinner fullScreen message="Loading InClass..." />}
            >
              <Routes>
                {/* Public Marketing & Informational Routes */}
                <Route path="/" element={<Homepage />} />
                <Route path="/about" element={<About />} />
                <Route path="/features" element={<Features />} />
                <Route path="/contact" element={<Contact />} />
                <Route path="/report" element={<Report />} />
                <Route path="/terms" element={<TermsOfUse />} />
                <Route path="/privacy" element={<PrivacyPolicy />} />
                <Route path="/careers" element={<Careers />} />
                <Route path="/cookies" element={<CookieDeclaration />} />
                <Route path="/apply" element={<JobApplication />} />
                <Route path="/help" element={<HelpCenter />} />
                <Route path="/docs" element={<Documentation />} />
                <Route path="/blog" element={<Blog />} />
                <Route path="/developers" element={<Developers />} />
                <Route path="/support" element={<Support />} />
                <Route path="/newsletter" element={<Newsletter />} />
                <Route path="/social" element={<SocialMedia />} />
                <Route path="/accessibility" element={<Accessibility />} />
                <Route path="/guidelines" element={<CommunityGuidelines />} />
                <Route path="/preview" element={<Preview />} />

                {/* Authentication Routes */}
                <Route
                  path="/login"
                  element={
                    <ErrorBoundary fallbackMessage="Unable to load login. Please refresh the page.">
                      <InClassLogin />
                    </ErrorBoundary>
                  }
                />
                <Route
                  path="/register"
                  element={
                    <ErrorBoundary fallbackMessage="Unable to load registration. Please refresh the page.">
                      <InClassRegister />
                    </ErrorBoundary>
                  }
                />
                <Route
                  path="/forgot"
                  element={
                    <ErrorBoundary fallbackMessage="Unable to load password recovery. Please refresh the page.">
                      <InClassForgotPass />
                    </ErrorBoundary>
                  }
                />
                <Route path="/forgot-password" element={<Navigate to="/forgot" replace />} />
                <Route
                  path="/email-settings"
                  element={
                    <ErrorBoundary fallbackMessage="Unable to load email settings. Please refresh the page.">
                      <EmailSettings />
                    </ErrorBoundary>
                  }
                />
                <Route
                  path="/onboard/biometrics"
                  element={
                    <ErrorBoundary
                      fallbackTitle="Face setup failed"
                      fallbackMessage="Camera or face verification failed. Please check permissions and try again."
                    >
                      <OnboardBiometrics />
                    </ErrorBoundary>
                  }
                />
                <Route path="/pending-approval" element={<PendingApproval />} />
                <Route
                  path="/onboard-biometrics"
                  element={<Navigate to="/onboard/biometrics" replace />}
                />

                {/* Student Protected Routes */}
                <Route
                  path="/student/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={["student"]}>
                      <ErrorBoundary
                        fallbackMessage="Something went wrong on the student dashboard."
                        homeUrl="/student/dashboard"
                      >
                        <InClassStudent />
                      </ErrorBoundary>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/preview/student"
                  element={<InClassStudent previewMode />}
                />
                <Route
                  path="/student/courses"
                  element={
                    <ProtectedRoute allowedRoles={["student"]}>
                      <ErrorBoundary fallbackMessage="Failed to load your courses.">
                        <CourseRegistration />
                      </ErrorBoundary>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/attendance"
                  element={
                    <ProtectedRoute allowedRoles={["student"]}>
                      <ErrorBoundary fallbackMessage="Failed to load your attendance." homeUrl="/student/dashboard">
                        <StudentAttendance />
                      </ErrorBoundary>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/attendance/:courseId"
                  element={
                    <ProtectedRoute allowedRoles={["student"]}>
                      <ErrorBoundary fallbackMessage="Failed to load your attendance." homeUrl="/student/dashboard">
                        <StudentAttendance />
                      </ErrorBoundary>
                    </ProtectedRoute>
                  }
                />
                {/* old links */}
                <Route
                  path="/student/register-courses"
                  element={<Navigate to="/student/courses?tab=find" replace />}
                />
                <Route
                  path="/student/join-course"
                  element={<Navigate to="/student/courses?tab=find" replace />}
                />
                <Route
                  path="/join-course"
                  element={<Navigate to="/student/courses?tab=find" replace />}
                />
                <Route
                  path="/student/profile"
                  element={
                    <ProtectedRoute allowedRoles={["student", "faculty", "admin"]}>
                      <ErrorBoundary
                        fallbackMessage="Failed to load user profile."
                        homeUrl="/student/dashboard"
                      >
                        <InClassProfile />
                      </ErrorBoundary>
                    </ProtectedRoute>
                  }
                />

                {/* Faculty Protected Routes */}
                <Route
                  path="/faculty/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={["faculty"]}>
                      <ErrorBoundary
                        fallbackMessage="Something went wrong on the faculty dashboard."
                        homeUrl="/faculty/dashboard"
                      >
                        <InClassFaculty />
                      </ErrorBoundary>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/preview/faculty"
                  element={<InClassFaculty previewMode />}
                />
                <Route
                  path="/faculty/onboard"
                  element={
                    <ProtectedRoute allowedRoles={["faculty"]}>
                      <ErrorBoundary
                        fallbackTitle="Face setup failed"
                        fallbackMessage="Camera or face verification failed. Please check permissions and try again."
                      >
                        <BiometricOnboard />
                      </ErrorBoundary>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/faculty/courses"
                  element={
                    <ProtectedRoute allowedRoles={["faculty"]}>
                      <FacultyCourses />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/faculty/courses/:courseId"
                  element={
                    <ProtectedRoute allowedRoles={["faculty"]}>
                      <CourseDetail />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/faculty/sessions"
                  element={
                    <ProtectedRoute allowedRoles={["faculty"]}>
                      <SessionsList />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/faculty/requests"
                  element={
                    <ProtectedRoute allowedRoles={["faculty"]}>
                      <FacultyRequests />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/faculty/attendance/new"
                  element={
                    <ProtectedRoute allowedRoles={["faculty"]}>
                      <ErrorBoundary
                        fallbackMessage="Something went wrong starting attendance."
                        homeUrl="/faculty/dashboard"
                      >
                        <StartAttendance />
                      </ErrorBoundary>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/faculty/sessions/:sessionId"
                  element={
                    <ProtectedRoute allowedRoles={["faculty"]}>
                      <ErrorBoundary
                        fallbackMessage="Something went wrong with this session."
                        homeUrl="/faculty/dashboard"
                      >
                        <LiveSession />
                      </ErrorBoundary>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/faculty/profile"
                  element={
                    <ProtectedRoute allowedRoles={["faculty"]}>
                      <InClassProfile />
                    </ProtectedRoute>
                  }
                />

                {/* Admin Routes */}
                <Route
                  path="/inclass/admin/login"
                  element={
                    <ErrorBoundary fallbackMessage="Failed to load admin login.">
                      <AdminLogin />
                    </ErrorBoundary>
                  }
                />
                <Route
                  path="/admin/login"
                  element={<Navigate to="/inclass/admin/login" replace />}
                />
                <Route path="/admin/dashboard" element={adminPage(<AdminOverview />)} />
                <Route path="/admin/approvals" element={adminPage(<AdminApprovals />)} />
                <Route path="/admin/people" element={adminPage(<AdminPeople />)} />
                <Route path="/admin/people/:userId" element={adminPage(<AdminPerson />)} />
                <Route path="/admin/institution" element={adminPage(<AdminInstitution />)} />
                <Route path="/admin/reports" element={adminPage(<AdminReports />)} />
                <Route path="/admin/activity" element={adminPage(<AdminActivity />)} />
                <Route path="/admin/messages" element={adminPage(<AdminMessages />)} />
                <Route path="/admin/account" element={adminPage(<AdminAccount />)} />
                <Route
                  path="/inclass/admin/dashboard"
                  element={<Navigate to="/admin/dashboard" replace />}
                />

                {/* 404 / Fallback Route */}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
            <CookieConsent />
          </div>
        </ErrorBoundary>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;