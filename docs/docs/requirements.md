---
id: requirements
title: Requirements
sidebar_position: 2
---

# Requirements

## Functional Requirements

### FR-1 — Authentication

| ID | Requirement |
|----|-------------|
| FR-1.1 | Users can register with an email address, password, full name, and role (`student` or `landlord`). |
| FR-1.2 | A verification email is sent on registration. The account cannot be used until the email is verified. |
| FR-1.3 | Registered users can log in with email and password and receive a JWT valid for 7 days. |
| FR-1.4 | Users whose email is not yet verified receive a dedicated error on login with the option to resend the verification email. |
| FR-1.5 | Users can request a password reset by entering their email. A 6-digit code valid for 15 minutes is sent. |
| FR-1.6 | Users submit the 6-digit code plus a new password to complete the reset. |
| FR-1.7 | The system does not reveal whether an email address is registered (anti-enumeration on forgot-password and resend endpoints). |

### FR-2 — Listings

| ID | Requirement |
|----|-------------|
| FR-2.1 | Any visitor (authenticated or not) can browse active listings. |
| FR-2.2 | Listings can be filtered by keyword search, minimum price, maximum price, property type, number of bedrooms, furnished status, and maximum occupants. |
| FR-2.3 | Each listing has a detail page with a photo gallery and full property information. |
| FR-2.4 | Landlords can create a listing with: title, description, price, location (lat/lng optional), property type, bedrooms, bathrooms, max occupants, furnished, utilities included, available-from date, and up to 5 photos. |
| FR-2.5 | Landlords can edit and delete their own listings. |
| FR-2.6 | Landlords can view all their own listings regardless of status (`active`, `inactive`, `rented`). |
| FR-2.7 | Property type must be one of: `apartment`, `house`, `studio`, `shared_room`. |

### FR-3 — Messaging

| ID | Requirement |
|----|-------------|
| FR-3.1 | Any two authenticated users can exchange direct messages. |
| FR-3.2 | A student can message a landlord about a specific listing individually. |
| FR-3.3 | A student who is a team leader can message a landlord **as a team**. The team size must not exceed the listing's maximum occupants. |
| FR-3.4 | Students cannot message a landlord as a team without specifying a listing. |
| FR-3.5 | Messages are delivered in real time via Socket.io. Typing indicators and read receipts are emitted to connected clients. |
| FR-3.6 | Unread messages are marked as read when the recipient opens a thread. |
| FR-3.7 | Users can archive and unarchive individual conversations. Archived conversations are excluded from the default inbox view. |
| FR-3.8 | A landlord can distinguish solo enquiries from team enquiries in the conversation list. |

### FR-4 — Roommate Teams

| ID | Requirement |
|----|-------------|
| FR-4.1 | A student can invite another student to form a team (up to **6 members** total). |
| FR-4.2 | Invitations can be sent via the in-chat invite action (requires a prior message exchange) or via a direct invite on the Team page (no prior message required). |
| FR-4.3 | The invited student can accept, decline, or the inviter can cancel the invitation. |
| FR-4.4 | Accepted invitations result in the invitee joining the inviter's team. |
| FR-4.5 | Team members can send messages in an internal team group chat. |
| FR-4.6 | A student can leave a team. If the last member leaves, the team is dissolved. |
| FR-4.7 | Any team member can remove another member from the team. |
| FR-4.8 | The team leader is the member with the earliest join date. |
| FR-4.9 | Team members can view landlord conversations sent by the team, grouped by landlord and listing. |

### FR-5 — Profile

| ID | Requirement |
|----|-------------|
| FR-5.1 | All authenticated users can view and edit their own profile (full name, university, phone). |
| FR-5.2 | Students can additionally update their bio, hobbies (array), interests, and a roommate note. |
| FR-5.3 | Public student profiles are visible to other authenticated users. |
| FR-5.4 | Any authenticated user can report a student's profile. |

### FR-6 — Roommate Directory

| ID | Requirement |
|----|-------------|
| FR-6.1 | Students can browse a paginated directory of other students (excluding themselves). |
| FR-6.2 | The directory supports a search query across name, university, and bio. Results are limited to 80 per page. |

### FR-7 — Reports & Moderation

| ID | Requirement |
|----|-------------|
| FR-7.1 | Any authenticated user can submit a report against a listing, a user, or a message, with a reason. |
| FR-7.2 | Admins can view all submitted reports. |
| FR-7.3 | Admins can update a report's status: `pending`, `reviewed`, `resolved`, or `dismissed`. |

---

## Non-Functional Requirements

### NFR-1 — Performance

| ID | Requirement |
|----|-------------|
| NFR-1.1 | API requests are rate-limited to **400 requests per 15-minute window** per IP address (configurable via `API_RATE_LIMIT_MAX`). |
| NFR-1.2 | The server exposes a lightweight health-check endpoint (`GET /healthz`) that responds in < 50 ms and is excluded from rate limiting and maintenance mode. |
| NFR-1.3 | Listing photos are stored on Cloudinary and served over a CDN in production, removing static-file load from the API server. |
| NFR-1.4 | Real-time events (messages, typing, presence) are delivered via persistent Socket.io connections to avoid polling overhead. A 15-second polling fallback exists for Team context. |

### NFR-2 — Security

| ID | Requirement |
|----|-------------|
| NFR-2.1 | Passwords are hashed with **bcrypt** (cost factor 10) before storage. Plaintext passwords are never stored or logged. |
| NFR-2.2 | All protected API endpoints require a valid **JWT Bearer token** in the `Authorization` header. |
| NFR-2.3 | Email verification is required before a newly registered account can authenticate. |
| NFR-2.4 | All database queries use parameterised SQL statements, preventing SQL injection. |
| NFR-2.5 | CORS is restricted to the origins listed in `CORS_ORIGIN`. In production this must be set to the client URL only. |
| NFR-2.6 | The production static-client deployment sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer` response headers. |
| NFR-2.7 | File uploads are validated by MIME type (`image/jpeg`, `image/png`, `image/webp`) and capped at **5 MB** per file and **5 files** per request. |
| NFR-2.8 | The Socket.io server requires a valid JWT on connection handshake; unauthenticated socket connections are rejected. |
| NFR-2.9 | Password reset codes expire after **15 minutes**. Email verification tokens are single-use. |

### NFR-3 — Usability

| ID | Requirement |
|----|-------------|
| NFR-3.1 | The UI is **mobile-first**, adapting from 375 px upward with responsive breakpoints for tablet and desktop. |
| NFR-3.2 | The interface is fully bilingual: **English** and **Albanian (Shqip)**. Language preference persists across sessions. |
| NFR-3.3 | Every data-fetching state displays a skeleton loader to prevent content flashes. |
| NFR-3.4 | Form validation errors are shown inline, adjacent to the offending field. |
| NFR-3.5 | Destructive actions (Leave Team, Delete Listing) require an explicit confirmation dialog. |
| NFR-3.6 | The UI respects the operating system's `prefers-color-scheme` setting (light / dark mode). |

### NFR-4 — Reliability & Maintainability

| ID | Requirement |
|----|-------------|
| NFR-4.1 | A **maintenance mode** flag (`MAINTENANCE_MODE=true`) returns HTTP 503 on all API and upload routes while keeping `/healthz` reachable for uptime monitors. |
| NFR-4.2 | Database schema is managed via code (`initDb()` in `server/db.js`) using `CREATE TABLE IF NOT EXISTS` and `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements, ensuring zero-downtime schema evolution. |
| NFR-4.3 | The email service degrades gracefully: SendGrid HTTP API is preferred; falls back to SMTP (Nodemailer) if `SENDGRID_API_KEY` is absent; uses an Ethereal catch-all in development. |
| NFR-4.4 | File storage degrades gracefully: Cloudinary is used when configured; falls back to local disk storage. |
| NFR-4.5 | CI pipeline (`ci.yml`) runs the full server test suite and client lint+build on every push and pull request. |
