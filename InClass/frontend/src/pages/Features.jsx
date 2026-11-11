import React from "react";
import { useNavigate } from "react-router-dom";
import PageLayout from "../components/layout/PageLayout";
import styles from "./Features.module.css";

const FEATURES = [
  {
    icon: "fa-shield-alt",
    title: "Anti-Proxy Security",
    text: "Advanced browser-locked sessions prevent proxy attendance. Full-screen mode ensures students are physically present in the classroom.",
  },
  {
    icon: "fa-clock",
    title: "Time-Restricted Sessions",
    text: "Faculty creates time-sensitive attendance codes. Students must mark attendance within the specified window, preventing late entries.",
  },
  {
    icon: "fa-users",
    title: "Role-Based Dashboards",
    text: "Customized interfaces for Students, Faculty, and Administrators. Each role sees only relevant information and actions.",
  },
  {
    icon: "fa-chart-line",
    title: "Real-Time Analytics",
    text: "Instant attendance tracking and reporting. Faculty can see live attendance status as students mark their presence.",
  },
  {
    icon: "fa-database",
    title: "Secure Data Storage",
    text: "PostgreSQL database ensures data integrity and reliability. All attendance records are securely stored and easily accessible.",
  },
  {
    icon: "fa-mobile-alt",
    title: "Responsive Design",
    text: "Works seamlessly on desktop, tablet, and mobile devices. Access your attendance system from anywhere, anytime.",
  },
];

const Features = () => {
  const navigate = useNavigate();

  return (
    <PageLayout
      heroBadge="Features"
      heroTitle="Powerful Features for Modern Education"
      heroSubtitle="Discover how InClass transforms attendance management with cutting-edge technology and user-friendly design."
    >
      <div className={styles.page}>
        <section className={styles.section} aria-labelledby="features-title">
          <h2 id="features-title">What InClass Offers</h2>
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

        <section className={styles.cta}>
          <h2>Experience These Features Today</h2>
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

export default Features;