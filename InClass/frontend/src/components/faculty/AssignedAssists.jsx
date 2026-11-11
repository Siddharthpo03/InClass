import React, { useState, useEffect, useCallback } from "react";
import apiClient from "../../utils/apiClient";
import styles from "./AssignedAssists.module.css";

const AssignedAssists = ({
  facultyId,
  onAssistCompleted,
  onAssistCancelled,
}) => {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [processingId, setProcessingId] = useState(null);
  const [responseText, setResponseText] = useState({});

  const fetchAssists = useCallback(async () => {
    try {
      setLoading(true);
      const response = await apiClient.get("/reports/expired-codes");
      const list = response.data?.reports || response.data || [];
      setReports(list);
    } catch (error) {
      console.warn("AssignedAssists: Could not fetch expired code reports", error.message);
      setReports([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (expanded) {
      fetchAssists();
      const interval = setInterval(fetchAssists, 30000);
      return () => clearInterval(interval);
    }
  }, [expanded, fetchAssists]);

  const handleApprove = useCallback(
    async (reportId) => {
      if (processingId) return;

      const reason = responseText[reportId] || "Approved by faculty";

      try {
        setProcessingId(reportId);
        const res = await apiClient.post(
          `/reports/expired-code/${reportId}/approve`,
          { response: reason }
        );

        if (res.data?.success) {
          setReports((prev) =>
            prev.map((r) =>
              r.id === reportId
                ? { ...r, status: "Approved", faculty_response: reason }
                : r
            )
          );
          onAssistCompleted?.(reportId, res.data);
        }
      } catch (error) {
        console.error("Failed to approve report:", error);
        alert(
          error.response?.data?.error?.message ||
            error.response?.data?.message ||
            "Failed to approve report."
        );
      } finally {
        setProcessingId(null);
      }
    },
    [processingId, responseText, onAssistCompleted]
  );

  const handleReject = useCallback(
    async (reportId) => {
      if (processingId) return;

      const reason = responseText[reportId] || "Rejected by faculty";

      try {
        setProcessingId(reportId);
        const res = await apiClient.post(
          `/reports/expired-code/${reportId}/reject`,
          { response: reason }
        );

        if (res.data?.success) {
          setReports((prev) =>
            prev.map((r) =>
              r.id === reportId
                ? { ...r, status: "Rejected", faculty_response: reason }
                : r
            )
          );
          onAssistCancelled?.(reportId);
        }
      } catch (error) {
        console.error("Failed to reject report:", error);
        alert(
          error.response?.data?.error?.message ||
            error.response?.data?.message ||
            "Failed to reject report."
        );
      } finally {
        setProcessingId(null);
      }
    },
    [processingId, responseText, onAssistCancelled]
  );

  const pendingReports = reports.filter(
    (r) => (r.status || "").toLowerCase() === "pending"
  );

  return (
    <div className={styles.container}>
      <div className={styles.header} onClick={() => setExpanded(!expanded)}>
        <div className={styles.headerLeft}>
          <div className={styles.iconWrapper}>
            <i className="bx bx-time-five" />
          </div>
          <div>
            <h3 className={styles.title}>Student Attendance Assists</h3>
            <p className={styles.subtitle}>
              Review expired code reports and attendance assistance requests
            </p>
          </div>
        </div>
        <div className={styles.headerRight}>
          {pendingReports.length > 0 && (
            <span className={styles.badge}>{pendingReports.length} pending</span>
          )}
          <button
            type="button"
            className={styles.expandButton}
            aria-label={expanded ? "Collapse panel" : "Expand panel"}
          >
            <i className={`bx ${expanded ? "bx-chevron-up" : "bx-chevron-down"}`} />
          </button>
        </div>
      </div>

      {expanded && (
        <div className={styles.content}>
          {loading ? (
            <div className={styles.loadingContainer}>
              <div className="spinner" />
              <p>Loading reports...</p>
            </div>
          ) : reports.length === 0 ? (
            <div className={styles.emptyContainer}>
              <i className="bx bx-check-circle" />
              <p>No attendance assists or expired code reports.</p>
            </div>
          ) : (
            <div className={styles.reportsList}>
              {reports.map((report) => {
                const isPending = (report.status || "").toLowerCase() === "pending";
                return (
                  <div key={report.id} className={styles.reportCard}>
                    <div className={styles.reportHeader}>
                      <div>
                        <strong className={styles.studentName}>
                          {report.student_name}
                        </strong>
                        <span className={styles.rollNo}>
                          ({report.student_roll_no || "N/A"})
                        </span>
                      </div>
                      <span
                        className={`${styles.statusPill} ${
                          isPending
                            ? styles.statusPending
                            : report.status === "Approved"
                              ? styles.statusApproved
                              : styles.statusRejected
                        }`}
                      >
                        {report.status}
                      </span>
                    </div>

                    <div className={styles.reportDetails}>
                      <p>
                        <strong>Course:</strong>{" "}
                        {report.course_title || report.course_code || "N/A"}
                      </p>
                      <p>
                        <strong>Session Code:</strong> {report.session_code || "N/A"}
                      </p>
                      <p>
                        <strong>Reason:</strong> {report.report_reason || "Code expired"}
                      </p>
                      {report.faculty_response && (
                        <p>
                          <strong>Faculty Response:</strong> {report.faculty_response}
                        </p>
                      )}
                    </div>

                    {isPending && (
                      <div className={styles.actionSection}>
                        <input
                          type="text"
                          placeholder="Optional feedback / response..."
                          value={responseText[report.id] || ""}
                          onChange={(e) =>
                            setResponseText({
                              ...responseText,
                              [report.id]: e.target.value,
                            })
                          }
                          className={styles.responseInput}
                        />
                        <div className={styles.actionButtons}>
                          <button
                            type="button"
                            className={styles.approveBtn}
                            onClick={() => handleApprove(report.id)}
                            disabled={processingId === report.id}
                          >
                            <i className="bx bx-check" />
                            <span>Approve & Mark Present</span>
                          </button>
                          <button
                            type="button"
                            className={styles.rejectBtn}
                            onClick={() => handleReject(report.id)}
                            disabled={processingId === report.id}
                          >
                            <i className="bx bx-x" />
                            <span>Reject</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AssignedAssists;
