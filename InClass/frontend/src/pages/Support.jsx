import React, { useState } from "react";
import PageLayout from "../components/layout/PageLayout";
import { honeypotProps, sendForm } from "../utils/sendForm";
import styles from "./Support.module.css";

const Support = () => {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
    category: "general"
  });

  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null); // { ok, message }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    setResult(null);
    const sent = await sendForm("support", {
      name: formData.name,
      email: formData.email,
      subject: formData.subject,
      message: formData.message,
      details: { category: formData.category },
      website: e.currentTarget.elements.website?.value,
    });
    setSending(false);
    if (sent.ok) {
      setResult({ ok: true, message: "Thanks! Your request has been sent. We'll reply to your email soon." });
      setFormData({ name: "", email: "", subject: "", message: "", category: "general" });
    } else {
      setResult(sent);
    }
  };

  return (
    <PageLayout
      heroTitle="Get Support"
      heroSubtitle="We're here to help you with any questions or issues"
    >
      <div className={styles.supportGrid}>
        <div className={styles.supportOptions}>
          <div className={styles.optionCard}>
            <i className="bx bx-envelope"></i>
            <h3>Email Support</h3>
            <p>
              <a href="mailto:siddharthpulugujja@gmail.com" className={styles.optionLink}>siddharthpulugujja@gmail.com</a>
            </p>
            <p>We usually reply within a day</p>
          </div>

          <div className={styles.optionCard}>
            <i className="bx bx-help-circle"></i>
            <h3>Help Center</h3>
            <p>Browse our knowledge base</p>
            <a href="/help" className={styles.optionLink}>Visit Help Center →</a>
          </div>

          <div className={styles.optionCard}>
            <i className="bx bx-bug"></i>
            <h3>Report Issue</h3>
            <p>Found a bug? Let us know</p>
            <a href="/report" className={styles.optionLink}>Report Issue →</a>
          </div>
        </div>

        <div className={styles.supportForm}>
          <h2>Contact Support</h2>
          <form onSubmit={handleSubmit}>
            <input {...honeypotProps} />
            <div className={styles.formGroup}>
              <label htmlFor="support-name">Name</label>
              <input
                id="support-name"
                type="text"
                autoComplete="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="support-email">Email</label>
              <input
                id="support-email"
                type="email"
                autoComplete="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="support-category">Category</label>
              <select
                id="support-category"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              >
                <option value="general">General Inquiry</option>
                <option value="technical">Technical Issue</option>
                <option value="account">Account or sign-in</option>
                <option value="feature">Feature Request</option>
              </select>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="support-subject">Subject</label>
              <input
                id="support-subject"
                type="text"
                value={formData.subject}
                onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="support-message">Message</label>
              <textarea
                id="support-message"
                rows={6}
                value={formData.message}
                onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                required
              />
            </div>

            {result && (
              <p role="status" style={{ margin: "0 0 14px", color: result.ok ? "var(--success-text)" : "var(--text-danger)", fontWeight: 600 }}>
                {result.message}
              </p>
            )}

            <button type="submit" className={styles.submitButton} disabled={sending}>
              {sending ? "Sending…" : "Send Message"}
            </button>
          </form>
        </div>
      </div>
    </PageLayout>
  );
};

export default Support;