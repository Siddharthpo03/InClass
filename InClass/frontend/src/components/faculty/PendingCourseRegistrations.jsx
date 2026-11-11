import React, { useState, useEffect, useCallback } from "react";
import apiClient from "../../utils/apiClient";
import Modal from "../shared/Modal";
import styles from "./PendingCourseRegistrations.module.css";

const PendingCourseRegistrations = ({ facultyId = null, onRegistrationProcessed }) => {
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [selectedRegistration, setSelectedRegistration] = useState(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [processingId, setProcessingId] = useState(null);
  const [action, setAction] = useState(null);
  const [rejectionReason, setRejectionReason] = useState("");

  const fetchRegistrations = useCallback(async () => {
    try {
      setLoading(true);
      const response = await apiClient.get("/registrations/pending");
      const regData = response.data?.registrations || response.data || [];
      setRegistrations(Array.isArray(regData) ? regData : []);
    } catch (error) {
      console.warn("Could not fetch pending registrations", error.message);
      setRegistrations([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (expanded) {
      fetchRegistrations();
      const interval = setInterval(fetchRegistrations, 30000);
      return () => clearInterval(interval);
    }
  }, [expanded, fetchRegistrations]);

  const handleApprove = useCallback(
    async (registrationId) => {
      if (processingId) return;

      try {
        setProcessingId(registrationId);
        setAction("approve");

        let response;
        try {
          response = await apiClient.post(
            `/faculty/registrations/${registrationId}/approve`
          );
        } catch (firstErr) {
          if (firstErr.response?.status === 404) {
            response = await apiClient.post(
              `/registrations/faculty/registrations/${registrationId}/approve`
            );
          } else {
            throw firstErr;
          }
        }

        if (response.data?.success) {
          setRegistrations((prev) =>
            prev.filter((r) => r.id !== registrationId)
          );
          onRegistrationProcessed?.(registrationId, "approved", response.data);
        }
      } catch (error) {
        console.error("Failed to approve registration:", error);
        alert(
          error.response?.data?.message ||
            error.response?.data?.error?.message ||
            "Failed to approve course registration."
        );
      } finally {
        setProcessingId(null);
        setAction(null);
      }
    },
    [onRegistrationProcessed, processingId]
  );

  const handleReject = useCallback(
    async (registrationId, reason) => {
      if (processingId) return;

      try {
        setProcessingId(registrationId);
        setAction("reject");

        let response;
        try {
          response = await apiClient.post(
            `/faculty/registrations/${registrationId}/reject`,
            { reason: reason || "Rejected by faculty" }
          );
        } catch (firstErr) {
          if (firstErr.response?.status === 404) {
            response = await apiClient.post(
              `/registrations/faculty/registrations/${registrationId}/reject`,
              { reason: reason || "Rejected by faculty" }
            );
          } else {
            throw firstErr;
          }
        }

        if (response.data?.success) {
          setRegistrations((prev) =>
            prev.filter((r) => r.id !== registrationId)
          );
          onRegistrationProcessed?.(registrationId, "rejected", response.data);
        }
      } catch (error) {
        console.error("Failed to reject registration:", error);
        alert(
          error.response?.data?.message ||
            error.response?.data?.error?.message ||
            "Failed to reject course registration."
        );
      } finally {
        setProcessingId(null);
        setAction(null);
      }
    },
    [onRegistrationProcessed, processingId]
  );

  const handleViewDetails = useCallback((registration) => {
    setSelectedRegistration(registration);
    setShowDetailsModal(true);
  }, []);

  const pendingRegistrations = registrations.filter(
    (r) => (r.status || "").toLowerCase() === "pending" || !r.status
  );

  return (
    <div className={styles.container}>
      <div
        className={styles.header}
        onClick={() => setExpanded(!expanded)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            setExpanded(!expanded);
          }
        }}
      >
        <h3 className={styles.title}>
          <i className="bx bx-book-add" />
          Pending Course Registrations
          {pendingRegistrations.length > 0 && (
            <span className={styles.badge}>{pendingRegistrations.length}</span>
          )}
        </h3>
        <i
          className={`bx ${expanded ? "bx-chevron-up" : "bx-chevron-down"}`}
        />
      </div>

      {expanded && (
        <div className={styles.content}>
          {loading ? (
            <div className={styles.loading}>
              <div className="spinner" />
              <span>Loading registrations...</span>
            </div>
          ) : pendingRegistrations.length === 0 ? (
            <div className={styles.empty}>
              <i className="bx bx-check-circle" />
              <p>No pending course registration requests.</p>
            </div>
          ) : (
            <ul className={styles.list}>
              {pendingRegistrations.map((reg) => {
                const isProcessing = processingId === reg.id;

                return (
                  <li key={reg.id} className={styles.item}>
                    <div className={styles.itemHeader}>
                      <div className={styles.studentInfo}>
                        <strong>{reg.studentName || reg.student_name}</strong>
                        {reg.studentRollNo || reg.student_roll_no ? (
                          <span className={styles.rollNo}>
                            ({reg.studentRollNo || reg.student_roll_no})
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className={styles.course}>
                      <strong>Course:</strong>{" "}
                      {reg.courseName || reg.course_name} (
                      {reg.courseCode || reg.course_code})
                    </div>

                    <div className={styles.footer}>
                      <span className={styles.timestamp}>
                        {new Date(
                          reg.requestedAt || reg.requested_at || Date.now()
                        ).toLocaleString()}
                      </span>
                      <div className={styles.actions}>
                        <button
                          type="button"
                          className={styles.viewBtn}
                          onClick={() => handleViewDetails(reg)}
                        >
                          View Details
                        </button>
                        <button
                          type="button"
                          className={styles.rejectBtn}
                          onClick={() => {
                            const reason = prompt("Enter rejection reason:");
                            if (reason !== null) {
                              handleReject(reg.id, reason);
                            }
                          }}
                          disabled={isProcessing}
                        >
                          {isProcessing && action === "reject"
                            ? "Rejecting..."
                            : "Reject"}
                        </button>
                        <button
                          type="button"
                          className={styles.approveBtn}
                          onClick={() => handleApprove(reg.id)}
                          disabled={isProcessing}
                        >
                          {isProcessing && action === "approve"
                            ? "Approving..."
                            : "Approve"}
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {showDetailsModal && selectedRegistration && (
        <Modal
          isOpen={showDetailsModal}
          onClose={() => {
            setShowDetailsModal(false);
            setSelectedRegistration(null);
          }}
          title="Registration Request Details"
        >
          <div className={styles.modalContent}>
            <div className={styles.detailRow}>
              <strong>Student:</strong>
              <span>
                {selectedRegistration.studentName ||
                  selectedRegistration.student_name}
                {selectedRegistration.studentRollNo ||
                selectedRegistration.student_roll_no
                  ? ` (${
                      selectedRegistration.studentRollNo ||
                      selectedRegistration.student_roll_no
                    })`
                  : ""}
              </span>
            </div>
            <div className={styles.detailRow}>
              <strong>Email:</strong>
              <span>
                {selectedRegistration.studentEmail ||
                  selectedRegistration.student_email ||
                  "N/A"}
              </span>
            </div>
            <div className={styles.detailRow}>
              <strong>Course:</strong>
              <span>
                {selectedRegistration.courseName ||
                  selectedRegistration.course_name}{" "}
                (
                {selectedRegistration.courseCode ||
                  selectedRegistration.course_code}
                )
              </span>
            </div>
            <div className={styles.detailRow}>
              <strong>Requested At:</strong>
              <span>
                {new Date(
                  selectedRegistration.requestedAt ||
                    selectedRegistration.requested_at ||
                    Date.now()
                ).toLocaleString()}
              </span>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default PendingCourseRegistrations;
