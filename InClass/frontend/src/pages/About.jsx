import React from "react";
import { Link, useNavigate } from "react-router-dom";
import PageLayout from "../components/layout/PageLayout";
import styles from "./About.module.css";

const FEATURES = [
  {
    icon: "fa-shield-alt",
    title: "Anti-Proxy Security",
    text: "Attendance is marked via a time-sensitive session code within a browser-locked, full-screen environment. Any attempt to switch tabs or exit fullscreen immediately invalidates the attendance, ensuring true presence.",
  },
  {
    icon: "fa-server",
    title: "Robust Backend",
    text: "Built with Node.js, Express, and PostgreSQL, ensuring high data integrity, reliability, and scalability for university-level operations.",
  },
  {
    icon: "fa-user-shield",
    title: "Role-Based Access",
    text: "Dedicated portals for Students, Faculty, and Administrators ensure users only access the tools and data relevant to their role.",
  },
  {
    icon: "fa-clock",
    title: "Real-Time Tracking",
    text: "Faculty receive instant feedback on attendance submission, and students have a limited, displayed window of time to mark their presence.",
  },
];

const InClassAbout = () => {
  const navigate = useNavigate();

  return (
    <PageLayout
      heroBadge="About InClass"
      heroTitle="Our Mission: Secure, Seamless Presence"
      heroSubtitle="InClass revolutionizes university attendance tracking by replacing outdated paper sheets and unreliable proximity methods with a modern, secure session-based system."
    >
      <div className={styles.page}>
        <section className={styles.section} aria-labelledby="about-features">
          <h2 id="about-features">Core Features & Technology</h2>
          <ul className={styles.list}>
            {FEATURES.map((f) => (
              <li key={f.title} className={styles.item}>
                <span className={styles.icon} aria-hidden="true">
                  <i className={`fas ${f.icon}`} />
                </span>
                <div className={styles.itemBody}>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.notice} aria-labelledby="about-ownership">
          <h2 id="about-ownership">Software Ownership & Business Rules</h2>
          <div className={styles.noticeGrid}>
            <article className={styles.noticeItem}>
              <h3>Ownership (BR02)</h3>
              <p>
                This Software Completely Belongs to{" "}
                <strong>InClass Powered By Variance Technologies</strong>. All
                patents and copyrights are reserved on Variance Technologies.
                If found any malpractices with the software, strict actions can
                be taken by our team on the college and the user.
              </p>
            </article>
            <article className={styles.noticeItem}>
              <h3>No Selling Policy (BR01)</h3>
              <p>
                The software is proprietary and may not be sold, distributed, or
                transferred without explicit written permission from Variance
                Technologies. Study purpose breakdowns and clones are only
                accepted by the approval on Variance Technologies only.
              </p>
            </article>
          </div>
          <p className={styles.noticeNote}>
            For questions about licensing, partnerships, or study purposes,
            please contact <Link to="/contact">Variance Technologies</Link>.
          </p>
        </section>

        <section className={styles.cta}>
          <h2>Ready to Experience Smart Attendance?</h2>
          <button
            type="button"
            className={styles.ctaBtn}
            onClick={() => navigate("/register")}
          >
            Get Started Today
          </button>
        </section>
      </div>
    </PageLayout>
  );
};

export default InClassAbout;