import React from "react";
import PageLayout from "../components/layout/PageLayout";
import styles from "./Blog.module.css";

// Real product updates only, newest first.
const UPDATES = [
  {
    date: "10 December 2026",
    icon: "bx-time-five",
    title: "Students stay on the screen until the code expires",
    text:
      "After marking attendance, students now wait on a locked screen until the class code runs out, so the code can't be passed on to someone outside the room.",
  },
  {
    date: "10 December 2026",
    icon: "bx-palette",
    title: "A new look",
    text: "InClass has a calmer, easier-to-read design in light and dark mode, inspired by the classroom register.",
  },
  {
    date: "9 December 2026",
    icon: "bx-user-check",
    title: "A live head-turn check you can see",
    text:
      "The face check now follows your head as you turn and shows your progress step by step, so a photo or a still face can't get through.",
  },
  {
    date: "7 December 2026",
    icon: "bx-bar-chart-alt-2",
    title: "Reports and attendance alerts",
    text:
      "Faculty can print or export any date range, institutions get attendance reports by department and course, and students get an email when a course drops below the minimum.",
  },
];

const Blog = () => {
  return (
    <PageLayout heroTitle="Updates" heroSubtitle="What's new in InClass">
      <div className={styles.blogGrid}>
        {UPDATES.map((u) => (
          <article key={u.title} className={styles.blogCard}>
            <div className={styles.blogImage}>
              <i className={`bx ${u.icon}`} aria-hidden="true"></i>
            </div>
            <div className={styles.blogContent}>
              <span className={styles.blogDate}>{u.date}</span>
              <h3>{u.title}</h3>
              <p>{u.text}</p>
            </div>
          </article>
        ))}
      </div>
    </PageLayout>
  );
};

export default Blog;