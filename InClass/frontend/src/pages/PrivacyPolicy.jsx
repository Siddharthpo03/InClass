import React from "react";
import PageLayout from "../components/layout/PageLayout";
import styles from "./PrivacyPolicy.module.css";

const PrivacyPolicy = () => {
  return (
    <PageLayout
      heroBadge="Privacy"
      heroTitle="Privacy Policy"
      heroSubtitle="Your privacy is important to us. This policy explains how we collect, use, and protect your personal information."
    >
      <div className={styles.lastUpdated}>
        Last Updated: {new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
      </div>
      <div className={styles.contentSection}>
        <section className={styles.policySection}>
          <h2>Information We Collect</h2>
          <p>
            We collect information that you provide directly to us, including:
          </p>
          <ul>
            <li>Name, email address, and contact information</li>
            <li>Student ID, Faculty ID, or Admin credentials</li>
            <li>College and department information</li>
            <li>Attendance records and session data</li>
          </ul>
        </section>

        <section className={styles.policySection}>
          <h2>How We Use Your Information</h2>
          <p>We use the information we collect to:</p>
          <ul>
            <li>Provide and maintain our attendance management service</li>
            <li>Process and track attendance records</li>
            <li>Send you important updates and notifications</li>
            <li>Improve our services and user experience</li>
            <li>Ensure security and prevent fraud</li>
          </ul>
        </section>

        <section className={styles.policySection}>
          <h2>Data Security</h2>
          <p>
            We implement appropriate technical and organizational measures to
            protect your personal information against unauthorized access,
            alteration, disclosure, or destruction. This includes:
          </p>
          <ul>
            <li>Encrypted data transmission (SSL/TLS)</li>
            <li>Secure database storage</li>
            <li>Regular security audits</li>
            <li>Access controls and authentication</li>
          </ul>
        </section>

        <section className={styles.policySection}>
          <h2>Data Retention</h2>
          <p>
            We retain your personal information for as long as necessary to
            provide our services and comply with legal obligations. Attendance
            records are maintained according to institutional requirements.
          </p>
        </section>

        <section className={styles.policySection}>
          <h2>Your Rights</h2>
          <p>You have the right to:</p>
          <ul>
            <li>Access your personal information</li>
            <li>Request correction of inaccurate data</li>
            <li>Request deletion of your data</li>
            <li>Object to processing of your data</li>
            <li>Data portability</li>
          </ul>
        </section>

        <section className={styles.policySection}>
          <h2>Cookies and Tracking</h2>
          <p>
            We use cookies and similar technologies to enhance your experience,
            analyze usage, and assist with security. You can control cookies
            through your browser settings.
          </p>
        </section>

        <section className={styles.policySection}>
          <h2>Third-Party Services</h2>
          <p>
            We may use third-party services for analytics, hosting, and other
            functions. These services have their own privacy policies governing
            the use of your information.
          </p>
        </section>

        <section className={styles.policySection}>
          <h2>Software Ownership & Business Rules</h2>
          <p>
            <strong>Ownership:</strong> InClass is created and owned by Siddharth Pulugujja.
            The software, its design and its content are protected by copyright, and all rights
            are reserved. Misuse of the software can lead to access being withdrawn for the
            institution or the user involved.
          </p>
          <p>
            <strong>No reselling or copying:</strong> The software may not be sold, distributed,
            copied or transferred without written permission. Studying or recreating it, including
            for academic purposes, also needs written permission first.
          </p>
          <p>
            We reserve the right to monitor usage patterns and take appropriate action against
            any misuse, malpractice, or violation of these business rules, including but not
            limited to account suspension, termination, and legal proceedings.
          </p>
        </section>

        <section className={styles.policySection}>
          <h2>Contact Us</h2>
          <p>
            If you have questions about this Privacy Policy, please contact us:
          </p>
          <div className={styles.contactInfo}>
            <p><strong>Owner:</strong> Siddharth Pulugujja (InClass)</p>
            <p><strong>Email:</strong> <a href="mailto:siddharthpulugujja@gmail.com">siddharthpulugujja@gmail.com</a></p>
            <p><strong>Phone:</strong> <a href="tel:+919154750857">+91 91547 50857</a></p>
            <p><strong>Location:</strong> Hyderabad, Telangana, India</p>
          </div>
        </section>
      </div>
    </PageLayout>
  );
};

export default PrivacyPolicy;