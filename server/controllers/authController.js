const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const UserModel = require('../models/userModel');
const { sendVerificationEmail, sendPasswordResetEmail } = require('../services/emailService');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-production';

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

exports.register = async (req, res) => {
  try {
    const { email, password, fullName, university, role } = req.body;
    if (!email || !password || !fullName) {
      return res.status(400).json({ error: 'Email, password, and full name are required.' });
    }
    if (!validateEmail(email)) {
      return res.status(400).json({ error: 'Invalid email format.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const validRole = role === 'landlord' ? 'landlord' : 'student';

    // Generate a secure random verification token (only for non-test envs)
    const verificationToken =
      process.env.NODE_ENV === 'test' ? null : crypto.randomBytes(32).toString('hex');

    const user = await UserModel.create(email, passwordHash, fullName, university, validRole, verificationToken);

    if (verificationToken) {
      console.log('[auth] register: sending verification email to', email);
      // Fire-and-forget — don't let email failure block registration
      sendVerificationEmail(email, verificationToken).then(() => {
        console.log('[auth] register: verification email dispatched OK to', email);
      }).catch((err) => {
        console.error('[auth] register: FAILED to send verification email to', email, '—', err.message);
        console.error('[auth] Full send error:', err);
      });
    }

    const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        university: user.university,
        role: user.role,
        email_verified: user.email_verified,
      },
      token,
      // Let the client know it should prompt for email verification
      emailVerificationRequired: !user.email_verified,
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed.' });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const user = await UserModel.findByEmail(email);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (!user.email_verified) {
      return res.status(403).json({
        error: 'Please verify your email before logging in. Check your inbox for the verification link.',
        emailNotVerified: true,
      });
    }
    const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '7d' });
    res.json({
      user: { id: user.id, email: user.email, full_name: user.full_name, university: user.university, role: user.role, email_verified: true },
      token,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed.' });
  }
};

exports.verifyEmail = async (req, res) => {
  try {
    const { token } = req.query;
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'Verification token is required.' });
    }
    const user = await UserModel.findByVerificationToken(token);
    if (!user) {
      return res.status(400).json({ error: 'Invalid or expired verification link.' });
    }
    if (user.email_verified) {
      return res.json({ message: 'Email already verified. You can log in.' });
    }
    if (user.verification_token_expires && new Date() > new Date(user.verification_token_expires)) {
      return res.status(400).json({ error: 'Verification link has expired. Please request a new one.' });
    }
    await UserModel.markEmailVerified(user.id);
    res.json({ message: 'Email verified successfully! You can now log in.' });
  } catch (err) {
    console.error('verifyEmail error:', err);
    res.status(500).json({ error: 'Verification failed.' });
  }
};

exports.resendVerification = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required.' });
    const user = await UserModel.findByEmail(email);
    // Always return 200 to prevent email enumeration
    if (!user || user.email_verified) {
      return res.json({ message: 'If that account exists and is unverified, a new link has been sent.' });
    }
    const token = crypto.randomBytes(32).toString('hex');
    await UserModel.storeVerificationToken(user.id, token);
    console.log('[auth] resendVerification: sending verification email to', user.email);
    sendVerificationEmail(user.email, token).then(() => {
      console.log('[auth] resendVerification: email dispatched OK to', user.email);
    }).catch((err) => {
      console.error('[auth] resendVerification: FAILED to send email to', user.email, '—', err.message);
      console.error('[auth] Full resend error:', err);
    });
    res.json({ message: 'If that account exists and is unverified, a new link has been sent.' });
  } catch (err) {
    console.error('resendVerification error:', err);
    res.status(500).json({ error: 'Failed to resend verification email.' });
  }
};

exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required.' });

    const user = await UserModel.findByEmail(email);
    // Always 200 — prevent email enumeration
    if (!user || !user.email_verified) {
      return res.json({ message: 'If that account exists, a reset code has been sent to your inbox.' });
    }

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    await UserModel.storePasswordResetCode(user.id, code);
    console.log('[auth] forgotPassword: sending reset code email to', user.email);
    sendPasswordResetEmail(user.email, code).then(() => {
      console.log('[auth] forgotPassword: reset email dispatched OK to', user.email);
    }).catch((err) => {
      console.error('[auth] forgotPassword: FAILED to send reset email to', user.email, '—', err.message);
      console.error('[auth] Full reset email error:', err);
    });

    res.json({ message: 'If that account exists, a reset code has been sent to your inbox.' });
  } catch (err) {
    console.error('forgotPassword error:', err);
    res.status(500).json({ error: 'Failed to process request.' });
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) {
      return res.status(400).json({ error: 'Email, code, and new password are required.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const user = await UserModel.findByEmailForReset(email);
    if (!user || !user.password_reset_code || user.password_reset_code !== String(code).trim()) {
      return res.status(400).json({ error: 'Invalid or expired reset code.' });
    }
    if (new Date() > new Date(user.password_reset_code_expires)) {
      return res.status(400).json({ error: 'Reset code has expired. Please request a new one.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await UserModel.updatePassword(user.id, passwordHash);

    res.json({ message: 'Password reset successfully. You can now log in.' });
  } catch (err) {
    console.error('resetPassword error:', err);
    res.status(500).json({ error: 'Failed to reset password.' });
  }
};
