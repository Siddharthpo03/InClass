import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import PageLayout from "../components/layout/PageLayout";
import { honeypotProps, sendForm } from "../utils/sendForm";
import styles from "./Report.module.css";

const URGENCY = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
];

const EMPTY_FORM = {
  name: "",
  email: "",
  reportType: "bug",
  subject: "",
  description: "",
  urgency: "medium",
};

const Report = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState("");

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
    setSubmitMessage("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSubmitMessage("");
    const result = await sendForm("report", {
      name: formData.name,
      email: formData.email,
      subject: formData.subject,
      message: formData.description,
      details: { type: formData.reportType, urgency: formData.urgency, page: document.referrer || "" },
      website: e.currentTarget.elements.website?.value,
    });
    setIsSubmitting(false);
    if (result.ok) {
      setSubmitMessage("Thanks! Your report has been sent. We'll look into it and reply to your email.");
      setFormData(EMPTY_FORM);
    } else {
      setSubmitMessage(result.message);
    }
  };

  return (
    <PageLayout
      heroBadge="Report"
      heroTitle="Report an Issue"
      heroSubtitle="Found a bug, have a suggestion, or need help? Report it to us and we'll address it as soon as possible."
    >
      <div className={styles.page}>
        <form className={styles.form} onSubmit={handleSubmit}>
          <input {...honeypotProps} />
          <div className={styles.row}>
            <div className={styles.field}>
              <label htmlFor="name">Your Name</label>
              <input
                type="text"
                id="name"
                name="name"
                value={formData.name}
                onChange={handleChange}
                required
                autoComplete="name"
                placeholder="Enter your name"
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="email">Email Address</label>
              <input
                type="email"
                id="email"
                name="email"
                inputMode="email"
                value={formData.email}
                onChange={handleChange}
                required
                autoComplete="email"
                placeholder="your.email@example.com"
              />
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="reportType">Report Type</label>
            <select
              id="reportType"
              name="reportType"
              value={formData.reportType}
              onChange={handleChange}
              required
            >
              <option value="bug">Bug Report</option>
              <option value="feature">Feature Request</option>
              <option value="security">Security Issue</option>
              <option value="performance">Performance Issue</option>
              <option value="other">Other</option>
            </select>
          </div>

          <fieldset className={styles.field}>
            <legend>Urgency Level</legend>
            <div className={styles.chips}>
              {URGENCY.map((u) => (
                <label key={u.value} className={styles.chip}>
                  <input
                    type="radio"
                    name="urgency"
                    value={u.value}
                    checked={formData.urgency === u.value}
                    onChange={handleChange}
                    required
                  />
                  <span
                    className={
                      u.value === "high" || u.value === "critical"
                        ? styles.chipHot
                        : undefined
                    }
                  >
                    {u.label}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className={styles.field}>
            <label htmlFor="subject">Subject</label>
            <input
              type="text"
              id="subject"
              name="subject"
              value={formData.subject}
              onChange={handleChange}
              required
              placeholder="Brief description of the issue"
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="description">Detailed Description</label>
            <textarea
              id="description"
              name="description"
              value={formData.description}
              onChange={handleChange}
              required
              rows={8}
              placeholder="Please provide as much detail as possible about the issue, including steps to reproduce if applicable..."
            />
          </div>

          {submitMessage && (
            <div className={styles.message} role="status">
              {submitMessage}
            </div>
          )}

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={() => navigate(-1)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={styles.submitBtn}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Submitting..." : "Submit Report"}
            </button>
          </div>
        </form>
      </div>
    </PageLayout>
  );
};

export default Report;