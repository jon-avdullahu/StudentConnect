---
id: security
title: Security
sidebar_position: 8
---

# Security

## Authentication & Password Storage

- Passwords hashed with **bcrypt** (10 salt rounds) — never stored in plain text
- Auth tokens are **JWTs** signed with `JWT_SECRET` (HS256), 7-day expiry
- Tokens stored in `localStorage` on the client; sent as `Authorization: Bearer <token>`
- `authMiddleware` verifies every protected route — no controller sees raw credentials

## Email Verification

New accounts are created with `email_verified = false`. Login is blocked (HTTP 403) until the user clicks the verification link sent to their inbox. The link contains a 64-character random hex token with a 24-hour expiry stored in the DB. Resend is available from the login page with anti-enumeration messaging (always HTTP 200).

## Password Reset

Users request a reset by submitting their email. If the account exists and is verified, a **6-digit numeric code** is generated, stored hashed-equivalent in `password_reset_code`, and emailed with a 15-minute expiry (`password_reset_code_expires`). The reset endpoint verifies the code + expiry before updating `password_hash` and clearing the code. The request endpoint always returns HTTP 200 to prevent email enumeration.

## Authorization & IDOR Prevention

Every mutating endpoint checks ownership before acting:

```js
const listing = await pool.query('SELECT owner_id FROM listings WHERE id = $1', [id]);
if (listing.rows[0].owner_id !== req.userId) {
  return res.status(403).json({ error: 'You do not have permission' });
}
```

Role checks (`student` / `landlord` / `admin`) are enforced at the controller level — e.g. only landlords can create listings, only admins can access `/api/reports` management endpoints.

## SQL Injection Prevention

All database queries use **parameterized queries** via `pg`'s native `$1`, `$2` placeholders. User input is never interpolated into query strings.

## Rate Limiting

`express-rate-limit` is applied globally to all `/api/` routes — default 400 requests per 15-minute window per IP, configurable via `API_RATE_LIMIT_MAX`. This defends against brute-force login attempts while accommodating Socket.io polling and multi-tab development.

## CORS

`CORS_ORIGIN` env var restricts allowed origins in production. Socket.io uses the same origin whitelist on the handshake.

## File Uploads

Multer restricts uploads to images only (`image/jpeg`, `image/png`, etc.), max 5 files per request, 5 MB per file. Files are stored in `/uploads/` on the server filesystem.
