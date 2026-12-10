import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import PageLayout from "../components/layout/PageLayout";
import { honeypotProps, sendForm } from "../utils/sendForm";
import styles from "./Contact.module.css";

const INFO = [
  {
    icon: "fa-envelope",
    title: "Email",
    lines: [
      { text: "siddharthpulugujja@gmail.com", href: "mailto:siddharthpulugujja@gmail.com" },
      { text: "We usually reply within a day" },
    ],
  },
  {
    icon: "fa-phone",
    title: "Phone",
    lines: [
      { text: "+91 91547 50857", href: "tel:+919154750857" },
      { text: "Mon – Sat, 10:00 AM – 6:00 PM IST" },
    ],
  },
  {
    icon: "fa-map-marker-alt",
    title: "Location",
    lines: [{ text: "Hyderabad, Telangana" }, { text: "India" }],
  },
];

const Contact = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState("");

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setSubmitMessage("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSubmitMessage("");
    const result = await sendForm("contact", {
      ...formData,
      website: e.currentTarget.elements.website?.value,
    });
    setIsSubmitting(false);
    if (result.ok) {
      setSubmitMessage("Thanks! Your message has been sent. We'll reply to your email soon.");
      setFormData({ name: "", email: "", subject: "", message: "" });
    } else {
      setSubmitMessage(result.message);
    }
  };

  return (
    <PageLayout
      heroBadge="Contact Us"
      heroTitle="Get in Touch"
      heroSubtitle="Have questions or need support? We're here to help. Reach out to us and we'll respond as soon as possible."
    >
      <div className={styles.page}>
        <section className={styles.section} aria-labelledby="contact-title">
          <h2 id="contact-title">Reach Out</h2>
          <ul className={styles.list}>
            {INFO.map((c) => (
              <li key={c.title} className={styles.item}>
                <span className={styles.icon} aria-hidden="true">
                  <i className={`fas ${c.icon}`} />
                </span>
                <div className={styles.itemBody}>
                  <h3>{c.title}</h3>
                  {c.lines.map((l) =>
                    l.href ? (
                      <p key={l.text}>
                        <a href={l.href} className={styles.link}>
                          {l.text}
                        </a>
                      </p>
                    ) : (
                      <p key={l.text}>{l.text}</p>
                    )
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.formCard} aria-labelledby="contact-form-title">
          <h2 id="contact-form-title">Send a Message</h2>
          <form className={styles.form} onSubmit={handleSubmit}>
            <input {...honeypotProps} />
            <div className={styles.field}>
              <label htmlFor="name">Name</label>
              <input
                type="text"
                id="name"
                name="name"
                value={formData.name}
                onChange={handleChange}
                required
                autoComplete="name"
                placeholder="Your full name"
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="email">Email</label>
              <input
                type="email"
                id="email"
                name="email"
                inputMode="email"
                value={formData.email}
                onChange={handleChange}
                required
                autoComplete="email"
                placeholder="your.email@example.com"
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="subject">Subject</label>
              <input
                type="text"
                id="subject"
                name="subject"
                value={formData.subject}
                onChange={handleChange}
                required
                placeholder="What is this regarding?"
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="message">Message</label>
              <textarea
                id="message"
                name="message"
                value={formData.message}
                onChange={handleChange}
                required
                rows={6}
                placeholder="Tell us more about your inquiry..."
              />
            </div>
            {submitMessage && (
              <div className={styles.message} role="status">
                {submitMessage}
              </div>
            )}
            <button
              type="submit"
              className={styles.submitBtn}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Sending..." : "Send Message"}
            </button>
          </form>
        </section>

        <section className={styles.cta}>
          <h2>Ready to Get Started?</h2>
          <button
            type="button"
            className={styles.ctaBtn}
            onClick={() => navigate("/register")}
          >
            Create Account
          </button>
        </section>
      </div>
    </PageLayout>
  );
};

export default Contact;