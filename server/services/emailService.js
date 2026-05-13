/**
 * Email service.
 *
 * Production  → SendGrid HTTP API (@sendgrid/mail, HTTPS port 443 — never blocked)
 * Development → Nodemailer + Ethereal fake SMTP (no real emails sent)
 *
 * Env vars:
 *   SENDGRID_API_KEY  — SendGrid API key (preferred; used when set)
 *   SMTP_HOST         — fallback SMTP host (legacy / local dev override)
 *   SMTP_PORT         — fallback SMTP port (default 587)
 *   SMTP_SECURE       — 'true' for port 465
 *   SMTP_USER         — fallback SMTP user
 *   SMTP_PASS         — fallback SMTP password
 *   SMTP_FROM         — sender address (used by both transports)
 *   CLIENT_URL        — base URL of the React app (for verification links)
 */
const nodemailer = require('nodemailer');

// ── Config snapshot logged once at module load ───────────────────────────────
console.log('[email] ── Config snapshot ──────────────────────────────────────');
console.log('[email] NODE_ENV        :', process.env.NODE_ENV || '(not set)');
console.log('[email] SENDGRID_API_KEY:', process.env.SENDGRID_API_KEY
  ? `set (${process.env.SENDGRID_API_KEY.length} chars, starts with ${process.env.SENDGRID_API_KEY.slice(0, 6)}…)`
  : '(not set)');
console.log('[email] SMTP_HOST       :', process.env.SMTP_HOST || '(not set)');
console.log('[email] SMTP_USER       :', process.env.SMTP_USER || '(not set)');
console.log('[email] SMTP_PASS       :', process.env.SMTP_PASS
  ? `set (${process.env.SMTP_PASS.length} chars)`
  : '(not set)');
console.log('[email] SMTP_FROM       :', process.env.SMTP_FROM || '(not set — using default)');
console.log('[email] CLIENT_URL      :', process.env.CLIENT_URL || '(not set — using http://localhost:5173)');
console.log('[email] ────────────────────────────────────────────────────────');

const FROM_RAW = process.env.SMTP_FROM || '"StudentConnect" <noreply@studentconnect.app>';
const CLIENT_URL = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');

// ── Transport selection ──────────────────────────────────────────────────────

// 1. SendGrid HTTP API (preferred — HTTPS/443, never blocked by firewalls)
let sgMail = null;
if (process.env.SENDGRID_API_KEY) {
  try {
    sgMail = require('@sendgrid/mail');
    sgMail.setApiKey(process.env.SENDGRID_API_KEY);
    console.log('[email] Transport: SendGrid HTTP API (HTTPS/443)');
  } catch (e) {
    console.error('[email] Failed to init @sendgrid/mail:', e.message);
    sgMail = null;
  }
}

// 2. Nodemailer SMTP (fallback / local dev)
let _smtpTransporter = null;

async function getSmtpTransporter() {
  if (_smtpTransporter) return _smtpTransporter;

  if (process.env.SMTP_HOST) {
    console.log('[email] Creating SMTP transporter for host:', process.env.SMTP_HOST);
    _smtpTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
    _smtpTransporter.verify((err, ok) => {
      if (err) console.error('[email] !! SMTP verify FAILED !!', err.message);
      else console.log('[email] SMTP verify OK:', ok);
    });
  } else {
    console.log('[email] No SENDGRID_API_KEY or SMTP_HOST — creating Ethereal test account…');
    const testAccount = await nodemailer.createTestAccount();
    _smtpTransporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      auth: { user: testAccount.user, pass: testAccount.pass },
    });
    console.log('[email] Ethereal account ready:', testAccount.user);
  }

  return _smtpTransporter;
}

// ── Generic send helper ──────────────────────────────────────────────────────

async function sendEmail({ to, subject, text, html }) {
  if (process.env.NODE_ENV === 'test') {
    console.log('[email] test env — skipping send to:', to);
    return;
  }

  // Parse "Name <address>" → components for SendGrid
  const toAddress = to.includes('<') ? (to.match(/<(.+)>/) || [])[1] || to : to;
  const fromAddress = FROM_RAW.includes('<')
    ? (FROM_RAW.match(/<(.+)>/) || [])[1] || FROM_RAW
    : FROM_RAW;
  const fromName = FROM_RAW.includes('<')
    ? FROM_RAW.replace(/<.+>/, '').replace(/"/g, '').trim()
    : 'StudentConnect';

  if (sgMail) {
    // ── SendGrid HTTP path ─────────────────────────────────────────────────
    console.log('[email] Sending via SendGrid HTTP API → to:', toAddress, '| from:', fromAddress);
    try {
      const [response] = await sgMail.send({
        to: toAddress,
        from: { email: fromAddress, name: fromName },
        subject,
        text,
        html,
      });
      console.log('[email] SendGrid HTTP response:', response.statusCode, '| to:', toAddress);
    } catch (err) {
      const sgErrors = err.response?.body?.errors;
      console.error('[email] SendGrid HTTP FAILED → to:', toAddress, '—', err.message);
      if (sgErrors) console.error('[email] SendGrid errors:', JSON.stringify(sgErrors));
      throw err;
    }
  } else {
    // ── Nodemailer SMTP path ───────────────────────────────────────────────
    const transporter = await getSmtpTransporter();
    console.log('[email] Sending via SMTP → to:', to);
    try {
      const info = await transporter.sendMail({ from: FROM_RAW, to, subject, text, html });
      console.log('[email] SMTP send OK — messageId:', info.messageId,
        '| accepted:', info.accepted, '| rejected:', info.rejected);
      if (!process.env.SMTP_HOST) {
        console.log('[email] Ethereal preview URL:', nodemailer.getTestMessageUrl(info));
      }
    } catch (err) {
      console.error('[email] SMTP send FAILED → to:', to, '—', err.message);
      console.error('[email] Full SMTP error:', err);
      throw err;
    }
  }
}

// ── Public API ───────────────────────────────────────────────────────────────

async function sendVerificationEmail(to, token) {
  console.log('[email] sendVerificationEmail → to:', to, '| CLIENT_URL:', CLIENT_URL);
  const link = `${CLIENT_URL}/verify-email?token=${encodeURIComponent(token)}`;
  console.log('[email] Verification link:', link);
  await sendEmail({
    to,
    subject: 'Verify your StudentConnect email',
    text: `Welcome to StudentConnect!\n\nVerify your email:\n${link}\n\nExpires in 24 hours.\n\nIf you did not register, ignore this email.`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto">
        <h2 style="color:#2563eb">Welcome to StudentConnect 🎓</h2>
        <p>Please verify your email address to activate your account.</p>
        <a href="${link}"
           style="display:inline-block;margin:16px 0;padding:12px 24px;background:#2563eb;color:#fff;border-radius:8px;text-decoration:none;font-weight:bold">
          Verify Email
        </a>
        <p style="color:#64748b;font-size:13px">Or copy: <a href="${link}" style="color:#2563eb">${link}</a></p>
        <p style="color:#94a3b8;font-size:12px">Expires in 24 hours. If you did not register, ignore this email.</p>
      </div>
    `,
  });
}

async function sendPasswordResetEmail(to, code) {
  console.log('[email] sendPasswordResetEmail → to:', to);
  await sendEmail({
    to,
    subject: 'Your StudentConnect password reset code',
    text: `Your password reset code: ${code}\n\nExpires in 15 minutes.\n\nIf you did not request this, ignore it.`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto">
        <h2 style="color:#2563eb">Reset your password</h2>
        <p>Use the code below to reset your StudentConnect password.</p>
        <div style="font-size:36px;font-weight:900;letter-spacing:10px;color:#2563eb;padding:20px;background:#eff6ff;border-radius:12px;text-align:center;margin:20px 0">
          ${code}
        </div>
        <p style="color:#64748b;font-size:13px">Expires in <strong>15 minutes</strong>.</p>
        <p style="color:#94a3b8;font-size:12px">If you did not request this, ignore it — your account is safe.</p>
      </div>
    `,
  });
}

module.exports = { sendVerificationEmail, sendPasswordResetEmail };
