const nodemailer = require("nodemailer");
const logger = require("./logger");

const GMAIL_USER = process.env.EMAIL_USER || "";
const GMAIL_APP_PASSWORD = (process.env.EMAIL_PASS || "").replace(/\s+/g, "");

let transporter = null;

function getTransporter() {
  if (transporter) {
    return transporter;
  }

  if (!GMAIL_USER || !GMAIL_APP_PASSWORD) {
    return null;
  }

  transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: GMAIL_USER,
      pass: GMAIL_APP_PASSWORD,
    },
  });

  return transporter;
}

const emailConfigured = () => Boolean(GMAIL_USER && GMAIL_APP_PASSWORD);

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// purpose: "verify" (signup), "reset" (forgot password), "login" (new device)
function buildOtpEmailMessage({ name, otp, expiresInMinutes, purpose = "verify", device = "" }) {
  const displayName = escapeHtml(name || "there");
  const expiryText = `${expiresInMinutes} minutes`;
  const isReset = purpose === "reset";
  const isLogin = purpose === "login";
  const heading = isLogin ? "Sign in on a new device" : isReset ? "Reset your password" : "Verify your email address";
  const intro = isLogin
    ? `Someone signed in to your InClass account from a device we don't recognise${device ? ` (${escapeHtml(device)})` : ""}. If that was you, enter this code to finish signing in.`
    : isReset
      ? "Someone asked to reset the password of your InClass account. Use this code to choose a new password."
      : "Use the verification code below to continue with your InClass account setup.";

  return {
    subject: isLogin
      ? "Your InClass sign-in code"
      : isReset
        ? "Your InClass password reset code"
        : "Your InClass verification code",
    text: [
      `Hello ${displayName},`,
      "",
      intro,
      "",
      `Your code is: ${otp}`,
      `This code expires in ${expiryText}.`,
      "",
      "Do not share this code with anyone.",
      isLogin
        ? "If this wasn't you, someone knows your password: reset it now from the sign-in page."
        : isReset
          ? "If you didn't ask for this, ignore this email: your password stays the same."
          : "If you did not request this code, please ignore this email.",
      "",
      "Regards,",
      "InClass Team",
    ].join("\n"),
    html: `
      <div style="font-family: Arial, Helvetica, sans-serif; background: #f7fafc; padding: 24px; color: #1f2937;">
        <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);">
          <div style="background: #0b1626; padding: 24px; color: #ffffff;">
            <div style="font-size: 14px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.9;">InClass</div>
            <h1 style="margin: 8px 0 0; font-size: 24px; line-height: 1.2;">${heading}</h1>
          </div>
          <div style="padding: 32px 24px;">
            <p style="margin: 0 0 16px; font-size: 16px;">Hello ${displayName},</p>
            <p style="margin: 0 0 20px; font-size: 15px; line-height: 1.6; color: #4b5563;">
              ${intro}
            </p>
            <div style="text-align: center; margin: 28px 0;">
              <div style="display: inline-block; padding: 16px 28px; border-radius: 14px; background: #ecfdf5; border: 1px solid #a7f3d0; font-size: 32px; font-weight: 700; letter-spacing: 0.18em; color: #047857;">
                ${otp}
              </div>
            </div>
            <p style="margin: 0 0 12px; font-size: 14px; color: #374151;"><strong>Expires in:</strong> ${expiryText}</p>
            <p style="margin: 0; font-size: 14px; color: #b91c1c;"><strong>Warning:</strong> Never share this code with anyone.</p>
          </div>
        </div>
      </div>
    `,
  };
}

async function sendOtpEmail({ to, name, otp, expiresInMinutes = 10, purpose = "verify", device = "" }) {
  const mailTransporter = getTransporter();

  if (!mailTransporter) {
    return {
      success: false,
      error:
        "Gmail SMTP is not configured. Please set EMAIL_USER and EMAIL_PASS in .env.",
    };
  }

  if (!to || !otp) {
    return {
      success: false,
      error: "Recipient email and OTP are required.",
    };
  }

  try {
    const { subject, text, html } = buildOtpEmailMessage({
      name,
      otp,
      expiresInMinutes,
      purpose,
      device,
    });

    const info = await mailTransporter.sendMail({
      from: `InClass <${GMAIL_USER}>`,
      to,
      subject,
      text,
      html,
    });

    logger.info("OTP email sent", { purpose, messageId: info.messageId });

    return {
      success: true,
      messageId: info.messageId,
    };
  } catch (error) {
    logger.error("Failed to send OTP email: " + (error.message || error));
    return {
      success: false,
      error: error.message || "Failed to send OTP email.",
    };
  }
}

// Plain notice emails (sign-in alert, admin invite) share one layout.
async function sendNotice({ to, subject, heading, paragraphs, logLabel }) {
  const mailTransporter = getTransporter();
  if (!mailTransporter || !to) return { success: false };
  const text = [...paragraphs, "", "Regards,", "InClass Team"].join("\n\n");
  const html = `
      <div style="font-family: Arial, Helvetica, sans-serif; background: #f7fafc; padding: 24px; color: #1f2937;">
        <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);">
          <div style="background: #0b1626; padding: 24px; color: #ffffff;">
            <div style="font-size: 14px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.9;">InClass</div>
            <h1 style="margin: 8px 0 0; font-size: 22px; line-height: 1.25;">${escapeHtml(heading)}</h1>
          </div>
          <div style="padding: 28px 24px;">
            ${paragraphs
      .map((p) => `<p style="margin: 0 0 14px; font-size: 15px; line-height: 1.6; color: #374151;">${escapeHtml(p)}</p>`)
      .join("")}
          </div>
        </div>
      </div>`;
  try {
    const info = await mailTransporter.sendMail({ from: `InClass <${GMAIL_USER}>`, to, subject, text, html });
    logger.info(`${logLabel} email sent`, { messageId: info.messageId });
    return { success: true };
  } catch (error) {
    logger.error(`Failed to send ${logLabel} email: ` + (error.message || error));
    return { success: false };
  }
}

function sendSignInAlert({ to, name, device, ip }) {
  const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  return sendNotice({
    to,
    subject: "New sign-in to your InClass account",
    heading: "New sign-in to your account",
    logLabel: "Sign-in alert",
    paragraphs: [
      `Hello ${name || "there"},`,
      `Your InClass account was just signed in on ${device || "a new device"} (${when} IST${ip ? `, network ${ip}` : ""}).`,
      "If this was you, you don't need to do anything.",
      "If it wasn't you, reset your password from the sign-in page (Forgot password). That signs out every device.",
    ],
  });
}

function sendAdminInvite({ to, name, scopeLabel, loginUrl }) {
  return sendNotice({
    to,
    subject: "You're an InClass admin",
    heading: "Your InClass admin account",
    logLabel: "Admin invite",
    paragraphs: [
      `Hello ${name || "there"},`,
      `An admin account was created for you on InClass (${scopeLabel}).`,
      `To set your password, open ${loginUrl}, choose "Forgot password" and enter this email address. You'll get a code to choose a password.`,
      "If you weren't expecting this, you can ignore this email.",
    ],
  });
}

module.exports = {
  emailConfigured,
  sendOtpEmail,
  sendSignInAlert,
  sendAdminInvite,
};