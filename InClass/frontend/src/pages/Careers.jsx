import React from "react";
import { useNavigate } from "react-router-dom";
import PageLayout from "../components/layout/PageLayout";
import styles from "./Careers.module.css";

const Careers = () => {
  const navigate = useNavigate();

  return (
    <PageLayout
      heroBadge="Careers"
      heroTitle="Work on InClass"
      heroSubtitle="InClass is a small, independent project right now. There are no open roles at the moment, but we'd like to hear from people who want to help build it."
    >
      <section className={styles.benefitsSection}>
        <h2>What you'd work on</h2>
        <div className={styles.benefitsGrid}>
          <div className={styles.benefitCard}>
            <div className={styles.benefitIcon}>
              <i className="fas fa-laptop-code" />
            </div>
            <h3>Web and mobile</h3>
            <p>React front end, Node.js and PostgreSQL back end.</p>
          </div>
          <div className={styles.benefitCard}>
            <div className={styles.benefitIcon}>
              <i className="fas fa-user-check" />
            </div>
            <h3>Face recognition</h3>
            <p>Face matching and live-face checks that run on our own servers.</p>
          </div>
          <div className={styles.benefitCard}>
            <div className={styles.benefitIcon}>
              <i className="fas fa-school" />
            </div>
            <h3>Real classrooms</h3>
            <p>Working with colleges and institutes that use it every day.</p>
          </div>
        </div>
      </section>

      <section className={styles.ctaSection}>
        <h2>Interested?</h2>
        <p>
          Send a short note and a link to your resume. We'll keep it on file and get in
          touch when there's a role that fits.
        </p>
        <button
          className={styles.contactButton}
          onClick={() => navigate("/apply")}
        >
          Send an application
        </button>
      </section>
    </PageLayout>
  );
};

export default Careers;