import nodemailer from "nodemailer";

const smtpPort = Number(process.env.SMTP_PORT || 587);
const smtpSecure = process.env.SMTP_SECURE === "true";

export const emailTransporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: smtpPort,
  secure: smtpSecure,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export async function sendVerificationEmail({ email, token }) {
  const verificationUrl = new URL("/verify-email", process.env.FRONTEND_URL);

  verificationUrl.searchParams.set("token", token);

  await emailTransporter.sendMail({
    from: process.env.EMAIL_FROM,
    to: email,
    subject: "Verify your FixFlow account",
    text: [
      "Welcome to FixFlow!",
      "",
      "Verify your email address using this link:",
      verificationUrl.toString(),
      "",
      "This link expires in 30 minutes.",
      "If you did not create this account, ignore this email.",
    ].join("\n"),
    html: `
      <h2>Welcome to FixFlow!</h2>
      <p>Please verify your email address to activate your account.</p>
      <p>
        <a href="${verificationUrl.toString()}">
          Verify my email
        </a>
      </p>
      <p>This link expires in 30 minutes.</p>
      <p>If you did not create this account, ignore this email.</p>
    `,
  });
}

export async function sendPasswordResetEmail({ email, token }) {
  const resetUrl = new URL("/reset-password", process.env.FRONTEND_URL);

  resetUrl.searchParams.set("token", token);

  await emailTransporter.sendMail({
    from: process.env.EMAIL_FROM,
    to: email,
    subject: "Reset your FixFlow password",
    text: [
      "We received a request to reset your FixFlow password.",
      "",
      `Reset your password using this link: ${resetUrl.toString()}`,
      "",
      "This link expires in 15 minutes.",
      "If you did not request a password reset, ignore this email.",
    ].join("\n"),
    html: `
      <h2>Reset your FixFlow password</h2>
      <p>We received a request to reset your password.</p>
      <p>
        <a href="${resetUrl.toString()}">Reset my password</a>
      </p>
      <p>This link expires in 15 minutes.</p>
      <p>If you did not request this, you can safely ignore this email.</p>
    `,
  });
}

export async function sendInvitationEmail({
  email,
  companyName,
  role,
  token,
  expiresAt,
}) {
  const invitationUrl = new URL("/accept-invitation", env.FRONTEND_URL);
  invitationUrl.searchParams.set("token", token);

  await transporter.sendMail({
    from: env.EMAIL_FROM,
    to: email,
    subject: `Invitation to join ${companyName} on FixFlow`,
    text: [
      `You have been invited to join ${companyName} on FixFlow.`,
      `Assigned role: ${role}`,
      "",
      `Accept your invitation: ${invitationUrl.toString()}`,
      "",
      `This invitation expires at: ${expiresAt.toISOString()}`,
      "",
      "If you were not expecting this invitation, you can ignore this email.",
    ].join("\n"),
    html: `
      <h2>You're invited to FixFlow</h2>
      <p>You have been invited to join <strong>${escapeHtml(companyName)}</strong>.</p>
      <p>Assigned role: <strong>${escapeHtml(role)}</strong></p>
      <p>
        <a href="${escapeHtml(invitationUrl.toString())}">
          Accept invitation
        </a>
      </p>
      <p>This invitation expires at ${escapeHtml(expiresAt.toISOString())}.</p>
      <p>If you were not expecting this invitation, you can ignore this email.</p>
    `,
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}
