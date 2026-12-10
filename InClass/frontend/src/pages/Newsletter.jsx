import React, { useState } from "react";
import PageLayout from "../components/layout/PageLayout";
import { honeypotProps, sendForm } from "../utils/sendForm";
import styles from "./Newsletter.module.css";

const Newsletter = () => {
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);

  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    setError("");
    const result = await sendForm("newsletter", { email, website: e.currentTarget.elements.website?.value });
    setSending(false);
    if (result.ok) {
      setSubscribed(true);
      setEmail("");
    } else {
      setError(result.message);
    }
  };

  return (
    <PageLayout
      heroTitle="Subscribe to Newsletter"
      heroSubtitle="Stay updated with the latest features, updates, and news from InClass"
    >
      <div className={styles.newsletterContent}>
        <div className={styles.newsletterForm}>
          {subscribed ? (
            <div className={styles.successMessage}>
              <i className="bx bx-check-circle"></i>
              <h3>Successfully Subscribed!</h3>
              <p>Thanks for subscribing. We'll email you when there's something new, not more than once a month.</p>
            </div>
          ) : (
            <>
              <h2>Get Updates</h2>
              <p>Join our newsletter to receive:</p>
              <ul>
                <li><i className="bx bx-check"></i> Latest feature announcements</li>
                <li><i className="bx bx-check"></i> System updates and improvements</li>
                <li><i className="bx bx-check"></i> Tips and best practices</li>
                <li><i className="bx bx-check"></i> Security updates</li>
              </ul>
              <form onSubmit={handleSubmit}>
                <input {...honeypotProps} />
                <div className={styles.inputGroup}>
                  <input
                    type="email"
                    aria-label="Email address"
                    autoComplete="email"
                    placeholder="Enter your email address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                  <button type="submit" disabled={sending}>{sending ? "Subscribing…" : "Subscribe"}</button>
                </div>
                {error && (
                  <p role="alert" style={{ marginTop: 12, color: "var(--text-danger)", fontWeight: 600 }}>
                    {error}
                  </p>
                )}
              </form>
            </>
          )}
        </div>
      </div>
    </PageLayout>
  );
};

export default Newsletter;