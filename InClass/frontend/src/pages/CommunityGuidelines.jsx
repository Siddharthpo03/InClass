import React from "react";
import PageLayout from "../components/layout/PageLayout";
import styles from "./CommunityGuidelines.module.css";

const CommunityGuidelines = () => {
  return (
    <PageLayout
      heroTitle="Community Guidelines"
      heroSubtitle="Our standards for a respectful and productive community"
    >
      <div className={styles.contentSection}>
        <h2>Be Respectful</h2>
        <p>
          Treat all members of the InClass community with respect and kindness.
          We value diverse perspectives and encourage constructive discussions.
        </p>

        <h2>Be Honest</h2>
        <p>
          Use the attendance system honestly. Marking attendance for others or
          providing false information violates our terms of service.
        </p>

        <h2>Protect Privacy</h2>
        <p>
          Respect the privacy of others. Do not share personal information,
          attendance codes, or session details with unauthorized individuals.
        </p>

        <h2>Report Issues</h2>
        <p>
          If you encounter inappropriate behavior or technical issues, please
          report them through our <a href="/report">report system</a> or{" "}
          <a href="/support">contact support</a>.
        </p>

        <h2>Follow Terms of Service</h2>
        <p>
          All users must comply with our <a href="/terms">Terms of Use</a> and{" "}
          <a href="/privacy">Privacy Policy</a>. Violations may result in
          account suspension or termination.
        </p>

        <h2>Prohibited Activities</h2>
        <ul>
          <li>Sharing attendance codes publicly</li>
          <li>Marking attendance for others</li>
          <li>Attempting to bypass security measures</li>
          <li>Harassment or discrimination</li>
          <li>Spam or unsolicited communications</li>
          <li>Unauthorized access to accounts</li>
          <li>Selling, distributing, or transferring the software</li>
          <li>Copying or recreating the software without written permission</li>
          <li>Engaging in any malpractice or fraudulent activities</li>
          <li>Reverse engineering, decompiling, or disassembling the software</li>
        </ul>

        <h2>Business Rules & Ownership</h2>
        <div className={styles.businessRules}>
          <div className={styles.ruleCard}>
            <h3>No reselling or copying</h3>
            <p>
              The InClass software may not be sold, distributed, copied or transferred without
              written permission. Breaking this rule can lead to access being withdrawn and
              possible legal action.
            </p>
          </div>
          <div className={styles.ruleCard}>
            <h3>Ownership</h3>
            <p>
              InClass is created and owned by Siddharth Pulugujja. The software, its design and
              its content are protected by copyright, and all rights are reserved.
            </p>
            <p>
              Studying or recreating it, including for academic purposes, needs written
              permission first.
            </p>
          </div>
        </div>

        <h2>Consequences of Violations</h2>
        <p>
          Breaking these guidelines, especially misusing the software, can lead to action
          against the institution or the user involved, such as:
        </p>
        <ul>
          <li>Immediate account suspension or termination</li>
          <li>Legal action and reporting to relevant authorities</li>
          <li>Permanent ban from using InClass services</li>

          <li>Notification to educational institutions about violations</li>
        </ul>
      </div>
    </PageLayout>
  );
};

export default CommunityGuidelines;