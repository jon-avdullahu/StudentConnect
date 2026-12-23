---
id: security
title: Security
sidebar_position: 9
---

# Security

This page explains the security controls built into StudentConnect — what each one
protects against and why it was chosen. It is written for a security audience rather than
a developer audience, so implementation details are kept light.

---

## Identity & Access Control

### How users prove who they are (Authentication)

When a user logs in, the server issues a **signed token** (a JWT — JSON Web Token) that
acts like a digital badge. Every subsequent request the browser makes carries that badge
in the request header. The server verifies the badge's signature before doing anything
sensitive. If the badge is missing, forged, or expired, the request is rejected.

Tokens expire after **7 days**. There is no "remember me forever" option.

The real-time (WebSocket) channel uses the same token verification at connection time —
unauthenticated socket connections are dropped before any data flows.

### How passwords are stored

Passwords are never stored as plain text. Before saving, they are run through **bcrypt**,
a one-way hashing algorithm deliberately designed to be slow, which makes offline
brute-force attacks expensive even if the database is compromised. The stored value cannot
be reversed to reveal the original password.

### Email verification before first login

A new account cannot log in until the owner clicks a one-time verification link sent to
their email. This prevents:
- Bulk account creation with fake addresses
- Impersonation using someone else's email
- Losing the password-reset contact point before it is confirmed

The verification link is single-use and is invalidated the moment it is clicked.

### Password reset

Users who forget their password receive a **6-digit code** by email (not a link). The
code is valid for **15 minutes** only. This short window limits the exposure if the
email is intercepted.

Critically, both the "forgot password" and "resend verification" endpoints always return
the same generic success message — they never reveal whether an email address is
registered on the platform. This closes the common **account enumeration** vector where
an attacker probes which emails exist by looking at error responses.

### Who can do what (Authorisation)

The platform has three roles. The server checks the role on every sensitive operation —
it is not possible to escalate privileges by manipulating the token.

| Role | What they can access |
|------|---------------------|
| **Student** | Browse listings, message other users, form teams, manage their own profile |
| **Landlord** | Everything a student can browse, plus create and manage their own listings |
| **Admin** | View and action all moderation reports submitted by any user |

Beyond roles, **resource ownership** is also checked. A landlord cannot edit or delete
another landlord's listing even if they hold a valid token.

---

## Protecting Against Common Attacks

### SQL Injection

All database queries use **parameterised statements** — user-supplied input is never
concatenated directly into a SQL query. This means an attacker who enters something like
`' OR 1=1 --` in a form field cannot manipulate the database query. The input is treated
as data, never as SQL code.

### Brute Force & Credential Stuffing

Two controls work together here:

1. **Slow hashing** — Even if an attacker steals the password database, the bcrypt
   algorithm makes cracking each password individually time-consuming.
2. **Rate limiting** — Every IP address is limited to **400 API requests per 15-minute
   window**. Requests beyond that limit receive an HTTP 429 (Too Many Requests) response.
   This makes automated credential stuffing or enumeration attacks impractical.

### Malicious File Uploads

Users can upload photos when creating a listing. The server enforces strict controls:

| Control | Detail |
|---------|--------|
| Allowed file types | JPEG, PNG, and WebP images only — executables, scripts, and other file types are rejected |
| Maximum file size | 5 MB per file |
| Maximum files per request | 5 |
| Where files are stored | Cloudinary (a third-party cloud service) — files are never written to the application server itself |

Storing uploads in Cloudinary means that even if a file bypasses the type check, it
cannot be executed on the server, and Cloudinary applies its own scanning on top.

### Clickjacking

The client application sends an `X-Frame-Options: DENY` header with every page response.
This instructs browsers to refuse to load the application inside an iframe on another
site, blocking UI redress (clickjacking) attacks.

### MIME Sniffing

The `X-Content-Type-Options: nosniff` header tells browsers to respect the declared
content type of responses and not try to "guess" what a file is. This prevents a class
of attacks where a maliciously named file is interpreted as executable by the browser.

### Cross-Site Request Forgery (CSRF)

Authentication is done via a token in a request header (not a cookie), so the browser's
same-origin cookie rules do not apply here. A forged cross-site request cannot include
the token, so it will be rejected as unauthenticated.

---

## Network & Transport Security

### Encrypted in transit (TLS)

All traffic between the browser and the application — both the API and the WebSocket
connection — travels over **HTTPS / WSS** (TLS-encrypted). The database connection is
also SSL-encrypted in production. Data cannot be read or tampered with in transit.

### Origin Restriction (CORS)

The API will only respond to requests originating from the configured client URL. Any
other website trying to make API calls on behalf of a user (a common technique in
cross-origin attacks) will be blocked by the browser before the request even reaches the
server.

In production this is locked to a single allowed origin. Allowing all origins is only
permitted during local development.

### Information Leakage Prevention

The `Referrer-Policy: no-referrer` header ensures that when a user navigates from the
application to an external link, the target site does not receive the application's URL
in the request headers — preventing internal URL paths from leaking to third parties.

---

## Operational Controls

### Maintenance Mode

The platform can be placed into a read-only maintenance state by setting a single
configuration flag. While active, all API calls return HTTP 503 (Service Unavailable)
except the health-check endpoint, which stays live for uptime monitors. This allows safe
maintenance windows without taking down monitoring.

### Health Check Endpoint

A lightweight endpoint (`/healthz`) confirms the server is running and can reach the
database (it returns `503` otherwise, so a deploy with a broken `DATABASE_URL` fails
Render's health check instead of going live). It is excluded from rate limiting and
maintenance mode. External monitors can poll this
without affecting real users or consuming their rate-limit quota.

---

## Threat Model Summary

| Threat | Control in place |
|--------|-----------------|
| Credential stuffing / brute force login | Slow bcrypt hashing + rate limiting (400 req / 15 min per IP) |
| Password database breach | Bcrypt one-way hashing — plaintext is unrecoverable |
| SQL injection | Parameterised queries — user input never reaches SQL as code |
| Account enumeration via error messages | Identical generic responses on forgot-password and resend-verification |
| Unauthorised access to another user's data | Role check + ownership check on every sensitive operation |
| Token forgery / replay | Tokens are signed with a server-held secret; expiry enforced at 7 days |
| Malicious file upload (webshell, script) | Strict MIME allowlist + isolated Cloudinary storage |
| Clickjacking | `X-Frame-Options: DENY` on all client pages |
| MIME-type confusion attacks | `X-Content-Type-Options: nosniff` on all client pages |
| Man-in-the-middle / eavesdropping | TLS on all connections (HTTPS + WSS + database SSL) |
| Cross-origin API abuse | CORS restricted to the single production client URL |
| Internal URL leakage to third parties | `Referrer-Policy: no-referrer` |
| Unauthenticated WebSocket connections | JWT verified at handshake before any events are processed |
| DDoS / volumetric abuse | Rate limiting at application level + Render infrastructure-level protection |
