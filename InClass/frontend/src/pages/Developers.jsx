import React from "react";
import { Link } from "react-router-dom";
import PageLayout from "../components/layout/PageLayout";
import styles from "./Developers.module.css";

const Developers = () => {
  return (
    <PageLayout
      heroTitle="For developers"
      heroSubtitle="InClass doesn't have a public API yet. Here's what you can use today."
    >
      <div className={styles.resourcesGrid}>
        <div className={styles.resourceCard}>
          <div className={styles.resourceIcon}>
            <i className="bx bx-spreadsheet" aria-hidden="true"></i>
          </div>
          <h3>CSV exports</h3>
          <p>
            Faculty can export a course register for any date range, and admins can export attendance
            reports and people lists. These open in Excel or any spreadsheet tool.
          </p>
        </div>

        <div className={styles.resourceCard}>
          <div className={styles.resourceIcon}>
            <i className="bx bx-plug" aria-hidden="true"></i>
          </div>
          <h3>Integrations</h3>
          <p>
            Need attendance in your college ERP or another system? Tell us what you use and we'll work out
            the best way to connect it.
          </p>
          <Link to="/contact" className={styles.resourceLink}>
            Contact us →
          </Link>
        </div>

        <div className={styles.resourceCard}>
          <div className={styles.resourceIcon}>
            <i className="bx bx-shield-quarter" aria-hidden="true"></i>
          </div>
          <h3>Security issues</h3>
          <p>Found a security problem? Please report it privately so we can fix it before it's shared.</p>
          <Link to="/report" className={styles.resourceLink}>
            Report it →
          </Link>
        </div>
      </div>
    </PageLayout>
  );
};

export default Developers;