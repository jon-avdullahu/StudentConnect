/**
 * Email service — wraps Nodemailer.
 * Configure via env vars (see .env.example).
 * Falls back to Ethereal (fake SMTP) in development if no SMTP_HOST is set.
 */
const nodemailer = require('nodemailer');

let _transporter = null;

async function getTransporter() {
  if (_transporter) return _transporter;

  if (process.env.SMTP_HOST) {
    // Production / configured SMTP (SendGrid, Mailgun, Gmail SMTP, etc.)
    _transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_SECURE === 'true', // true for 465, false for others
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  } else {
    // Development: Ethereal (messages are captured but never delivered — preview URL logged)
    const testAccount = await nodemailer.createTestAccount();
    _transporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
    console.log('[email] No SMTP_HOST set — using Ethereal test account:', testAccount.user);
  }

  return _transporter;
}

const FROM = process.env.SMTP_FROM || '"StudentConnect" <noreply@studentconnect.app>';
const CLIENT_URL = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');

async function sendVerificationEmail(to, token) {
  if (process.env.NODE_ENV === 'test') return; // never send real emails in tests
  const transporter = await getTransporter();
  const link = `${CLIENT_URL}/verify-email?token=${encodeURIComponent(token)}`;
  const info = await transporter.sendMail({
    from: FROM,
    to,
    subject: 'Verify your StudentConnect email',
    text: `Welcome to StudentConnect!\n\nPlease verify your email by visiting:\n${link}\n\nThe link expires in 24 hours.\n\nIf you did not register, you can safely ignore this email.`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto">
        <h2 style="color:#2563eb">Welcome to StudentConnect 🎓</h2>
        <p>Please verify your email address to activate your account.</p>
        <a href="${link}"
           style="display:inline-block;margin:16px 0;padding:12px 24px;background:#2563eb;color:#fff;border-radius:8px;text-decoration:none;font-weight:bold">
          Verify Email
        </a>
        <p style="color:#64748b;font-size:13px">
          Or copy and paste this link:<br>
          <a href="${link}" style="color:#2563eb">${link}</a>
        </p>
        <p style="color:#94a3b8;font-size:12px">Link expires in 24 hours. If you did not register, ignore this email.</p>
      </div>
    `,
  });

  // In dev (Ethereal) log the preview URL so you can inspect the email in the browser
  if (!process.env.SMTP_HOST) {
    console.log('[email] Preview URL:', nodemailer.getTestMessageUrl(info));
  }
}

async function sendPasswordResetEmail(to, code) {
  if (process.env.NODE_ENV === 'test') return;
  const transporter = await getTransporter();
  const info = await transporter.sendMail({
    from: FROM,
    to,
    subject: 'Your StudentConnect password reset code',
    text: `Your password reset code is: ${code}\n\nThis code expires in 15 minutes.\n\nIf you did not request a password reset, you can safely ignore this email.`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto">
        <h2 style="color:#2563eb">Reset your password</h2>
        <p>Use the verification code below to reset your StudentConnect password.</p>
        <div style="font-size:36px;font-weight:900;letter-spacing:10px;color:#2563eb;padding:20px;background:#eff6ff;border-radius:12px;text-align:center;margin:20px 0">
          ${code}
        </div>
        <p style="color:#64748b;font-size:13px">This code expires in <strong>15 minutes</strong>.</p>
        <p style="color:#94a3b8;font-size:12px">If you did not request a password reset, ignore this email — your account remains secure.</p>
      </div>
    `,
  });

  if (!process.env.SMTP_HOST) {
    console.log('[email] Password reset preview URL:', nodemailer.getTestMessageUrl(info));
  }
}

module.exports = { sendVerificationEmail, sendPasswordResetEmail };
