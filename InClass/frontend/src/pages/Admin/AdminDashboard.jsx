import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import apiClient from "../../utils/apiClient";
import { adminApi } from "../../config/api";
import useAdminSocket from "../../hooks/useAdminSocket";
import AssistsPanel from "../../components/admin/AssistsPanel";
import RealTimeFeed from "../../components/admin/RealTimeFeed";
import UsersManagement from "../../components/admin/UsersManagement";
import AuditExport from "../../components/admin/AuditExport";
import FacultyApprovals from "../../components/admin/FacultyApprovals";
import LoadingSpinner from "../../components/shared/LoadingSpinner";
import ToastContainer from "../../components/shared/ToastContainer";
import fav from "../../assets/favicon.jpg";
import styles from "./AdminDashboard.module.css";

const MOCK_ADMIN_PROFILE = {
  userId: 0,
  id: 0,
  name: "Preview Admin",
  email: "preview@test.com",
  role: "admin",
};

const AdminDashboard = ({ previewMode = false }) => {
  const navigate = useNavigate();
  const [adminProfile, setAdminProfile] = useState(
    previewMode ? MOCK_ADMIN_PROFILE : null
  );
  const [loading, setLoading] = useState(!previewMode);
  const [activeTab, setActiveTab] = useState("overview");
  const [toasts, setToasts] = useState([]);
  const [stats, setStats] = useState({
    totalStudents: 0,
    totalFaculty: 0,
    totalAdmins: 0,
    totalClasses: 0,
    activeSessions: 0,
    openRegistrations: 0,
    pendingAssists: 0,
    pendingFaculty: 0,
    recentAudits: 0,
  });

  const showToast = useCallback((message, type = "info") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type, show: true }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Fetch admin profile
  useEffect(() => {
    if (previewMode) {
      setAdminProfile(MOCK_ADMIN_PROFILE);
      setStats({
        totalStudents: 120,
        totalFaculty: 15,
        totalAdmins: 3,
        totalClasses: 24,
        activeSessions: 4,
        openRegistrations: 8,
        pendingAssists: 2,
        recentAudits: 45,
      });
      setLoading(false);
      return;
    }

    const fetchProfile = async () => {
      try {
        const response = await apiClient.get("/auth/profile");
        if (response.data?.role !== "admin") {
          navigate("/login");
          return;
        }
        setAdminProfile(response.data);
        setLoading(false);
      } catch (error) {
        console.error("Failed to fetch admin profile:", error);
        if (error.response?.status === 401 || error.response?.status === 403) {
          navigate("/inclass/admin/login");
        } else {
          showToast("Failed to load admin profile", "error");
          setLoading(false);
        }
      }
    };
    fetchProfile();
  }, [navigate, showToast, previewMode]);

  // Fetch dashboard stats from real backend
  const fetchStats = useCallback(async () => {
    if (previewMode) return;

    try {
      let totalStudents = 0;
      let totalFaculty = 0;
      let totalAdmins = 0;
      let totalClasses = 0;
      let activeSessions = 0;
      let pendingFaculty = 0;

      // 1. Fetch backend admin stats from /inclass/admin/dashboard
      try {
        const adminRes = await adminApi.get("/inclass/admin/dashboard");
        if (adminRes.data?.stats) {
          totalStudents = parseInt(adminRes.data.stats.total_students, 10) || 0;
          totalFaculty = parseInt(adminRes.data.stats.total_faculty, 10) || 0;
          totalAdmins = parseInt(adminRes.data.stats.total_admins, 10) || 0;
          totalClasses = parseInt(adminRes.data.stats.total_classes, 10) || 0;
          activeSessions = parseInt(adminRes.data.stats.active_sessions, 10) || 0;
          pendingFaculty = parseInt(adminRes.data.stats.pending_faculty, 10) || 0;
        }
      } catch (err) {
        console.warn("AdminDashboard: Could not fetch /inclass/admin/dashboard stats", err.message);
      }

      // 2. Fetch pending registrations count
      let openRegistrations = 0;
      try {
        const regRes = await apiClient.get("/registrations/pending");
        openRegistrations = regRes.data?.registrations?.length || 0;
      } catch {
        // Optional endpoint
      }

      // 3. Fetch reports/assists count
      let pendingAssists = 0;
      try {
        const reportsRes = await apiClient.get("/reports/expired-codes");
        const reportsList = reportsRes.data?.reports || [];
        pendingAssists = reportsList.filter(
          (r) => (r.status || "").toLowerCase() === "pending"
        ).length;
      } catch {
        // Optional endpoint
      }

      setStats({
        totalStudents,
        totalFaculty,
        totalAdmins,
        totalClasses,
        activeSessions,
        openRegistrations,
        pendingAssists,
        pendingFaculty,
        recentAudits: 0,
      });
    } catch (error) {
      console.error("Failed to fetch admin stats:", error);
    }
  }, [previewMode]);

  useEffect(() => {
    if (adminProfile && !previewMode) {
      fetchStats();
      const interval = setInterval(fetchStats, 30000);
      return () => clearInterval(interval);
    }
  }, [adminProfile, fetchStats, previewMode]);

  // Socket event handlers
  const handleAssistCreated = useCallback(
    (data) => {
      showToast(
        `New assist request from ${data.studentName || "student"}`,
        "info"
      );
      fetchStats();
    },
    [showToast, fetchStats]
  );

  const handleAssistAssigned = useCallback(() => {
    showToast(`Assist assigned to faculty`, "info");
    fetchStats();
  }, [showToast, fetchStats]);

  const handleAssistCompleted = useCallback(() => {
    showToast(`Assist completed`, "success");
    fetchStats();
  }, [showToast, fetchStats]);

  const handleSessionStarted = useCallback(
    (data) => {
      showToast(
        `New attendance session started: ${data.courseName || "course"}`,
        "info"
      );
      fetchStats();
    },
    [showToast, fetchStats]
  );

  const handleRegistrationCreated = useCallback(
    (data) => {
      showToast(
        `New course registration request from ${data.studentName || "student"
        }`,
        "info"
      );
      fetchStats();
    },
    [showToast, fetchStats]
  );

  // Initialize admin socket
  useAdminSocket({
    adminId: adminProfile?.userId || adminProfile?.id,
    onAssistCreated: handleAssistCreated,
    onAssistAssigned: handleAssistAssigned,
    onAssistCompleted: handleAssistCompleted,
    onSessionStarted: handleSessionStarted,
    onRegistrationCreated: handleRegistrationCreated,
    enabled: !!adminProfile && !previewMode,
  });

  const handleLogout = useCallback(() => {
    localStorage.removeItem("inclass_token");
    localStorage.removeItem("user_role");
    navigate("/inclass/admin/login");
  }, [navigate]);

  if (loading) {
    return <LoadingSpinner fullScreen message="Loading admin dashboard..." />;
  }

  if (!adminProfile) {
    return (
      <div className={styles.errorContainer}>
        <p>Failed to load admin profile. Please try again.</p>
        <button onClick={() => navigate("/inclass/admin/login")}>
          Go to Admin Login
        </button>
      </div>
    );
  }

  return (
    <div className={styles.dashboardWrapper}>
      {previewMode && (
        <div
          style={{
            background: "#f59e0b",
            color: "#000",
            padding: "8px 16px",
            textAlign: "center",
            fontSize: "14px",
            fontWeight: 600,
          }}
        >
          Preview mode — no login (testing only)
        </div>
      )}

      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerContent}>
          <h1 className={styles.title}>
            <img src={fav} alt="InClass" className={styles.adminLogoIcon} />
            InClass Admin Console
          </h1>
          <div className={styles.headerActions}>
            <span className={styles.adminName}>{adminProfile.name}</span>
            <button
              className={styles.logoutBtn}
              onClick={handleLogout}
              type="button"
            >
              <i className="bx bx-log-out" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className={styles.nav}>
        <button
          className={`${styles.navTab} ${activeTab === "overview" ? styles.active : ""
            }`}
          onClick={() => setActiveTab("overview")}
          type="button"
        >
          <i className="bx bx-home" />
          Overview
        </button>
        <button
          className={`${styles.navTab} ${activeTab === "approvals" ? styles.active : ""
            }`}
          onClick={() => setActiveTab("approvals")}
          type="button"
        >
          <i className="bx bx-user-check" />
          Faculty Approvals
          {stats.pendingFaculty > 0 && (
            <span className={styles.tabBadge} aria-label={`${stats.pendingFaculty} pending`}>
              {stats.pendingFaculty}
            </span>
          )}
        </button>
        <button
          className={`${styles.navTab} ${activeTab === "assists" ? styles.active : ""
            }`}
          onClick={() => setActiveTab("assists")}
          type="button"
        >
          <i className="bx bx-face" />
          Assists & Reports
        </button>
        <button
          className={`${styles.navTab} ${activeTab === "realtime" ? styles.active : ""
            }`}
          onClick={() => setActiveTab("realtime")}
          type="button"
        >
          <i className="bx bx-pulse" />
          Real-Time Monitor
        </button>
        <button
          className={`${styles.navTab} ${activeTab === "users" ? styles.active : ""
            }`}
          onClick={() => setActiveTab("users")}
          type="button"
        >
          <i className="bx bx-user" />
          Users Directory
        </button>
        <button
          className={`${styles.navTab} ${activeTab === "audit" ? styles.active : ""
            }`}
          onClick={() => setActiveTab("audit")}
          type="button"
        >
          <i className="bx bx-file-blank" />
          Audit Logs
        </button>
      </nav>

      {/* Main Content */}
      <main className={styles.mainContent}>
        {activeTab === "overview" && (
          <div className={styles.overview}>
            <h2 className={styles.sectionTitle}>System Metrics Overview</h2>

            {/* Stats Cards */}
            <div className={styles.statsGrid}>
              <div
                className={`${styles.statCard} ${stats.pendingFaculty > 0 ? styles.statCardAlert : ""
                  }`}
              >
                <div
                  className={styles.statIcon}
                  style={{ background: "#d97706" }}
                >
                  <i className="bx bx-user-check" />
                </div>
                <div className={styles.statContent}>
                  <h3 className={styles.statValue}>{stats.pendingFaculty}</h3>
                  <p className={styles.statLabel}>Faculty Awaiting Approval</p>
                </div>
                <button
                  className={styles.statAction}
                  onClick={() => setActiveTab("approvals")}
                  type="button"
                >
                  Review <i className="bx bx-chevron-right" />
                </button>
              </div>

              <div className={styles.statCard}>
                <div
                  className={styles.statIcon}
                  style={{ background: "#3b82f6" }}
                >
                  <i className="bx bx-graduation" />
                </div>
                <div className={styles.statContent}>
                  <h3 className={styles.statValue}>{stats.totalStudents}</h3>
                  <p className={styles.statLabel}>Total Students</p>
                </div>
                <button
                  className={styles.statAction}
                  onClick={() => setActiveTab("users")}
                  type="button"
                >
                  View Directory <i className="bx bx-chevron-right" />
                </button>
              </div>

              <div className={styles.statCard}>
                <div
                  className={styles.statIcon}
                  style={{ background: "#10b981" }}
                >
                  <i className="bx bx-briefcase-alt-2" />
                </div>
                <div className={styles.statContent}>
                  <h3 className={styles.statValue}>{stats.totalFaculty}</h3>
                  <p className={styles.statLabel}>Total Faculty</p>
                </div>
                <button
                  className={styles.statAction}
                  onClick={() => setActiveTab("users")}
                  type="button"
                >
                  View Directory <i className="bx bx-chevron-right" />
                </button>
              </div>

              <div className={styles.statCard}>
                <div
                  className={styles.statIcon}
                  style={{ background: "#f59e0b" }}
                >
                  <i className="bx bx-calendar-check" />
                </div>
                <div className={styles.statContent}>
                  <h3 className={styles.statValue}>{stats.activeSessions}</h3>
                  <p className={styles.statLabel}>Active Sessions</p>
                </div>
                <button
                  className={styles.statAction}
                  onClick={() => setActiveTab("realtime")}
                  type="button"
                >
                  Monitor Live <i className="bx bx-chevron-right" />
                </button>
              </div>

              <div className={styles.statCard}>
                <div
                  className={styles.statIcon}
                  style={{ background: "#6366f1" }}
                >
                  <i className="bx bx-book-bookmark" />
                </div>
                <div className={styles.statContent}>
                  <h3 className={styles.statValue}>{stats.totalClasses}</h3>
                  <p className={styles.statLabel}>Total Courses</p>
                </div>
                <button
                  className={styles.statAction}
                  onClick={() => setActiveTab("overview")}
                  type="button"
                >
                  Active System <i className="bx bx-chevron-right" />
                </button>
              </div>

              <div className={styles.statCard}>
                <div
                  className={styles.statIcon}
                  style={{ background: "#ec4899" }}
                >
                  <i className="bx bx-user-plus" />
                </div>
                <div className={styles.statContent}>
                  <h3 className={styles.statValue}>
                    {stats.openRegistrations}
                  </h3>
                  <p className={styles.statLabel}>Pending Course Requests</p>
                </div>
                <button
                  className={styles.statAction}
                  onClick={() => setActiveTab("overview")}
                  type="button"
                >
                  In Review <i className="bx bx-chevron-right" />
                </button>
              </div>

              <div className={styles.statCard}>
                <div
                  className={styles.statIcon}
                  style={{ background: "#8b5cf6" }}
                >
                  <i className="bx bx-time" />
                </div>
                <div className={styles.statContent}>
                  <h3 className={styles.statValue}>{stats.pendingAssists}</h3>
                  <p className={styles.statLabel}>Pending Assists</p>
                </div>
                <button
                  className={styles.statAction}
                  onClick={() => setActiveTab("assists")}
                  type="button"
                >
                  Manage Assists <i className="bx bx-chevron-right" />
                </button>
              </div>
            </div>

            {/* Quick Actions */}
            <div className={styles.quickActions}>
              <h3 className={styles.quickActionsTitle}>Administrative Actions</h3>
              <div className={styles.quickActionsGrid}>
                <button
                  className={styles.quickActionBtn}
                  onClick={() => setActiveTab("approvals")}
                  type="button"
                >
                  <i className="bx bx-user-check" />
                  Approve Faculty
                </button>
                <button
                  className={styles.quickActionBtn}
                  onClick={() => setActiveTab("assists")}
                  type="button"
                >
                  <i className="bx bx-face" />
                  Review Assists
                </button>
                <button
                  className={styles.quickActionBtn}
                  onClick={() => setActiveTab("realtime")}
                  type="button"
                >
                  <i className="bx bx-pulse" />
                  Live Attendance Feed
                </button>
                <button
                  className={styles.quickActionBtn}
                  onClick={() => setActiveTab("users")}
                  type="button"
                >
                  <i className="bx bx-user" />
                  User Directory
                </button>
                <button
                  className={styles.quickActionBtn}
                  onClick={() => setActiveTab("audit")}
                  type="button"
                >
                  <i className="bx bx-download" />
                  Export System Audit
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === "approvals" && (
          <FacultyApprovals onChanged={fetchStats} showToast={showToast} />
        )}

        {activeTab === "assists" && (
          <AssistsPanel
            adminId={adminProfile.userId || adminProfile.id}
            onAssistUpdated={fetchStats}
          />
        )}

        {activeTab === "realtime" && (
          <RealTimeFeed adminId={adminProfile.userId || adminProfile.id} />
        )}

        {activeTab === "users" && (
          <UsersManagement
            adminId={adminProfile.userId || adminProfile.id}
            onUserUpdated={fetchStats}
          />
        )}

        {activeTab === "audit" && (
          <AuditExport adminId={adminProfile.userId || adminProfile.id} />
        )}
      </main>

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
};

export default AdminDashboard;