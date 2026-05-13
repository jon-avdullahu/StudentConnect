const { pool } = require('../db');

class UserModel {
  static async create(email, passwordHash, fullName, university, role = 'student', verificationToken = null) {
    const result = await pool.query(
      `INSERT INTO users (email, password_hash, full_name, university, role, email_verified, verification_token, verification_token_expires)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, email, full_name, university, created_at, role, email_verified`,
      [
        email.toLowerCase(),
        passwordHash,
        fullName.trim(),
        university?.trim() || null,
        role,
        verificationToken == null, // if no token provided, mark as verified (e.g. admin seed)
        verificationToken || null,
        verificationToken ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null, // 24h expiry
      ]
    );
    return result.rows[0];
  }

  static async findByEmail(email) {
    const result = await pool.query(
      'SELECT id, email, password_hash, full_name, university, role, email_verified FROM users WHERE email = $1',
      [email.toLowerCase()]
    );
    return result.rows[0];
  }

  static async findById(id) {
    const result = await pool.query('SELECT role FROM users WHERE id = $1', [id]);
    return result.rows[0];
  }

  static async findProfileById(id) {
    const result = await pool.query(
      `SELECT id, email, full_name, university, role, bio, preferences, phone, created_at, email_verified
       FROM users WHERE id = $1`,
      [id]
    );
    return result.rows[0];
  }

  static async findByVerificationToken(token) {
    const result = await pool.query(
      `SELECT id, email, email_verified, verification_token_expires
       FROM users WHERE verification_token = $1`,
      [token]
    );
    return result.rows[0];
  }

  static async markEmailVerified(userId) {
    await pool.query(
      `UPDATE users SET email_verified = TRUE, verification_token = NULL, verification_token_expires = NULL
       WHERE id = $1`,
      [userId]
    );
  }

  static async storeVerificationToken(userId, token) {
    await pool.query(
      `UPDATE users SET verification_token = $2, verification_token_expires = $3
       WHERE id = $1`,
      [userId, token, new Date(Date.now() + 24 * 60 * 60 * 1000)]
    );
  }

  static async findByEmailForReset(email) {
    const result = await pool.query(
      `SELECT id, email, email_verified, password_reset_code, password_reset_code_expires
       FROM users WHERE email = $1`,
      [email.toLowerCase()]
    );
    return result.rows[0];
  }

  static async storePasswordResetCode(userId, code) {
    await pool.query(
      `UPDATE users SET password_reset_code = $2, password_reset_code_expires = $3 WHERE id = $1`,
      [userId, code, new Date(Date.now() + 15 * 60 * 1000)]
    );
  }

  static async updatePassword(userId, passwordHash) {
    await pool.query(
      `UPDATE users
       SET password_hash = $2, password_reset_code = NULL, password_reset_code_expires = NULL
       WHERE id = $1`,
      [userId, passwordHash]
    );
  }

  static async updateProfile(id, updates) {
    const parts = [];
    const values = [];
    let i = 1;
    if (updates.full_name !== undefined) {
      parts.push(`full_name = $${i++}`);
      values.push(updates.full_name);
    }
    if (updates.university !== undefined) {
      parts.push(`university = $${i++}`);
      values.push(updates.university);
    }
    if (updates.bio !== undefined) {
      parts.push(`bio = $${i++}`);
      values.push(updates.bio);
    }
    if (updates.preferences !== undefined) {
      parts.push(`preferences = $${i++}::jsonb`);
      values.push(JSON.stringify(updates.preferences));
    }
    if (updates.phone !== undefined) {
      parts.push(`phone = $${i++}`);
      values.push(updates.phone);
    }
    if (parts.length === 0) return null;
    values.push(id);
    const q = `UPDATE users SET ${parts.join(', ')} WHERE id = $${i} RETURNING id, email, full_name, university, role, bio, preferences, phone, created_at`;
    const result = await pool.query(q, values);
    return result.rows[0];
  }

  static async listPublicStudents({ excludeUserId, search, limit, offset }) {
    const params = [excludeUserId];
    let searchClause = '';
    if (search) {
      params.push(`%${search}%`);
      const s = `$${params.length}`;
      searchClause = ` AND (
        full_name ILIKE ${s}
        OR COALESCE(university, '') ILIKE ${s}
        OR COALESCE(bio, '') ILIKE ${s}
        OR COALESCE(preferences::text, '') ILIKE ${s}
      )`;
    }
    params.push(limit, offset);
    const lim = `$${params.length - 1}`;
    const off = `$${params.length}`;
    const q = `
      SELECT id, full_name, university, bio, preferences, created_at
      FROM users
      WHERE role = 'student' AND id <> $1
      ${searchClause}
      ORDER BY full_name ASC
      LIMIT ${lim} OFFSET ${off}
    `;
    const result = await pool.query(q, params);
    return result.rows;
  }

  static async getPublicStudentById(id) {
    const result = await pool.query(
      `SELECT id, full_name, university, bio, preferences, created_at
       FROM users WHERE id = $1 AND role = 'student'`,
      [id]
    );
    return result.rows[0];
  }
}

module.exports = UserModel;

