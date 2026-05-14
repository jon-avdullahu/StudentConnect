---
id: security
title: Security
sidebar_position: 9
---

# Security

## Authentication & Authorisation

### JWT

All protected endpoints require a valid **JSON Web Token** passed as a Bearer token:

```
Authorization: Bearer <token>
```

Tokens are signed with `JWT_SECRET` (HS256), expire after **7 days**, and carry a minimal
payload of `{ userId }`. The server re-reads the user's role from the database on
role-sensitive operations rather than trusting a role claim inside the token.

### Password Storage

Passwords are hashed with **bcrypt** at cost factor **10** before being stored.
Plaintext passwords are never persisted or logged. Password comparison uses
`bcrypt.compare()` which is resistant to timing attacks.

### Email Verification

Newly registered accounts cannot log in until their email address is verified. This
prevents account enumeration via registration and ensures a valid contact address exists
for password recovery. A unique random token is generated at registration and sent as a
one-time link; the token is cleared on use.

### Password Reset

Password resets use a **6-digit numeric code** (not a link) sent to the registered email.
Codes expire after **15 minutes**. Both the forgot-password and resend-verification
endpoints always return `200` regardless of whether the email exists, preventing
enumeration of registered addresses.

### Role Enforcement

Three roles are in use: `student`, `landlord`, `admin`. Role checks are performed in
controllers:

| Operation | Required role |
|-----------|--------------|
| Create / edit / delete listing | `landlord` + resource owner |
| View own listings (`/api/listings/mine`) | `landlord` |
| All team operations | `student` |
| Team-message a landlord | `student` who is team leader |
| View / action reports | `admin` |

### Socket.io Authentication

The Socket.io server requires a valid JWT on the **connection handshake** (`auth.token`).
Unauthenticated socket connections are rejected before any event is processed.

---

## Input Validation & SQL Safety

All database queries use **parameterised SQL** via the `pg` driver's `$1, $2, …`
placeholder syntax. Raw string interpolation into SQL is not used anywhere in the
codebase, preventing SQL injection.

Request body fields are validated in controller code before any database call. Invalid
types (e.g., non-numeric price) return `400 Bad Request`.

---

## File Upload Security

| Control | Value |
|---------|-------|
| Allowed MIME types | `image/jpeg`, `image/png`, `image/webp` |
| Maximum file size | 5 MB per file |
| Maximum files per request | 5 |
| Storage in production | Cloudinary (files are not written to the API server disk) |
| File serving | Cloudinary CDN URLs (no Express route needed for uploaded files in production) |

In development or when Cloudinary is not configured, files are written to
`server/uploads/` and served via `GET /uploads/*` with `Access-Control-Allow-Origin: *`
to support cross-origin dev setups. This route should not be relied on in production.

---

## Transport Security

- The production API runs on Render over **HTTPS/TLS** (managed by Render).
- The Socket.io connection uses **WSS** (WebSocket Secure) in production.
- PostgreSQL connections in production use **SSL** (`ssl: { rejectUnauthorized: false }`
  when `NODE_ENV === 'production'` or `PG_SSL` is set).

---

## CORS

Allowed origins are controlled by the `CORS_ORIGIN` environment variable
(comma-separated list). In production, this **must** be set to the client URL only.
If `CORS_ORIGIN` is unset the server falls back to allowing all origins — this
fallback is only acceptable during local development.

The Socket.io server uses the same CORS origin list.

---

## HTTP Security Headers

The React client is hosted as a Render Static Site. The following response headers are
set in `render.yaml`:

| Header | Value |
|--------|-------|
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `no-referrer` |

---

## Rate Limiting

All `/api/*` routes are protected by `express-rate-limit`:

- **Window:** 15 minutes
- **Max requests:** 400 per IP (configurable via `API_RATE_LIMIT_MAX`)
- **Response on limit exceeded:** `429 Too Many Requests`
- Rate limiting is **disabled** in `NODE_ENV=test` to allow integration tests to run freely.

---

## Threat Model Summary

| Threat | Mitigation |
|--------|-----------|
| Credential stuffing / brute force | bcrypt hashing; rate limiting on all API routes |
| SQL injection | Parameterised queries throughout |
| Unauthorised resource access | JWT middleware + owner/role checks in every mutating controller |
| Email enumeration | Anti-enumeration responses on forgot-password and resend-verification |
| Malicious file uploads | MIME-type allowlist + 5 MB cap + Cloudinary sandboxed storage |
| Session hijacking | Short-lived JWT (7 days); HTTPS in production |
| Clickjacking | `X-Frame-Options: DENY` on client |
| MIME sniffing | `X-Content-Type-Options: nosniff` on client |
| WebSocket abuse | JWT required on Socket.io handshake |
| DDoS / abuse | API rate limiting; Render DDoS protection at infrastructure level |
