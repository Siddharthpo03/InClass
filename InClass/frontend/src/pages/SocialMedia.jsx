import React from "react";
import { Link } from "react-router-dom";
import PageLayout from "../components/layout/PageLayout";
import styles from "./SocialMedia.module.css";

// No official social accounts yet: point people to the ways that do reach us.
const SocialMedia = () => {
  return (
    <PageLayout
      heroTitle="Stay in touch"
      heroSubtitle="InClass doesn't have official social media accounts yet. Here's how to follow along or reach us."
    >
      <div className={styles.socialGrid}>
        <Link to="/blog" className={styles.socialCard}>
          <div className={styles.socialIcon} style={{ background: "var(--color-primary)", color: "var(--text-on-accent)" }}>
            <i className="bx bx-news" aria-hidden="true"></i>
          </div>
          <h3>Updates</h3>
          <p>What's new in InClass</p>
        </Link>
        <Link to="/newsletter" className={styles.socialCard}>
          <div className={styles.socialIcon} style={{ background: "var(--color-primary)", color: "var(--text-on-accent)" }}>
            <i className="bx bx-envelope" aria-hidden="true"></i>
          </div>
          <h3>Newsletter</h3>
          <p>An occasional email when something new ships</p>
        </Link>
        <Link to="/contact" className={styles.socialCard}>
          <div className={styles.socialIcon} style={{ background: "var(--color-primary)", color: "var(--text-on-accent)" }}>
            <i className="bx bx-chat" aria-hidden="true"></i>
          </div>
          <h3>Contact</h3>
          <p>Questions, demos and feedback</p>
        </Link>
      </div>
    </PageLayout>
  );
};

export default SocialMedia;