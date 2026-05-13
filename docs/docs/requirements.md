---
id: requirements
title: Requirements
sidebar_position: 2
---

# Requirements

## Functional Requirements

### Authentication & Accounts

| ID | Requirement |
|---|---|
| F-01 | Users can register with email, password, full name, university, and role (student or landlord) |
| F-02 | Newly registered accounts receive an email verification link before being permitted to log in |
| F-03 | Unverified users can request a new verification email from the login page |
| F-04 | Users can request a password reset; a 6-digit code is sent to their registered email |
| F-05 | Password reset codes expire after 15 minutes; expired codes are rejected |
| F-06 | Authenticated sessions are maintained via a JWT stored on the client (7-day expiry) |
| F-07 | Users can log out, which clears the local session and disconnects the real-time socket |

### Housing Listings

| ID | Requirement |
|---|---|
| F-08 | Landlords can create a listing with title, description, price, optional GPS coordinates, and up to 5 photos |
| F-09 | All users (including unauthenticated) can browse active listings on the home feed |
| F-10 | The listing feed supports free-text search and min/max price filtering |
| F-11 | A listing detail page shows all photos, full description, price, and a contact button |
| F-12 | Landlords can edit or delete their own listings |

### Messaging

| ID | Requirement |
|---|---|
| F-13 | Students can message a landlord scoped to a specific listing |
| F-14 | Landlords can reply to any student who has messaged them |
| F-15 | The conversation sidebar shows all active threads with the latest message and unread count |
| F-16 | Messages are delivered in real time via Socket.io without requiring a page refresh |
| F-17 | Opening a thread marks all unread messages as read and notifies the sender via a real-time read receipt |
| F-18 | Sent messages show `✓` (delivered) and `✓✓` (read) status indicators |
| F-19 | The thread header shows "X is typing…" while the other user is composing a message |

### Roommate Teams

| ID | Requirement |
|---|---|
| F-20 | A student can invite another student to form a 2-person roommate team via an in-chat invitation card |
| F-21 | The invited student can accept or decline the invitation from within the chat thread |
| F-22 | Once a team is formed (2/2), both members can message a landlord jointly under a shared team identity |
| F-23 | A team member can leave the team at any time; the remaining partner is notified in real time |
| F-24 | A student can only belong to one team at a time |

### Roommate Discovery

| ID | Requirement |
|---|---|
| F-25 | Students can browse a paginated directory of other registered students |
| F-26 | The directory supports free-text search by name, university, or bio |
| F-27 | Each student has a public profile showing their name, university, bio, and living preferences |

### Profiles

| ID | Requirement |
|---|---|
| F-28 | Students can update their bio, university, and living preferences (JSONB) from a settings page |
| F-29 | Profile changes are immediately reflected on the public student profile |

### Presence

| ID | Requirement |
|---|---|
| F-30 | A green online indicator is shown next to contacts who are currently connected |
| F-31 | Presence updates (online/offline) are broadcast in real time to all connected clients |

### Moderation & Reports

| ID | Requirement |
|---|---|
| F-32 | Any authenticated user can report a listing, user, or message with a written reason |
| F-33 | Admins can view all reports and update their status (`pending`, `reviewed`, `resolved`, `dismissed`) |
| F-34 | Non-admin users cannot access the admin reports dashboard |

### Localisation

| ID | Requirement |
|---|---|
| F-35 | The UI is fully available in English and Albanian (Shqip) |
| F-36 | The selected language persists across page reloads |

---

## Non-Functional Requirements

### Performance

| ID | Requirement |
|---|---|
| NF-01 | API responses for read-only endpoints (listings, messages) must complete within 500 ms under normal load |
| NF-02 | Real-time events (new message, typing, presence) must propagate to connected clients within 1 second |
| NF-03 | The client bundle must produce a production build in under 60 seconds on CI |
| NF-04 | Socket.io is configured with WebSocket + polling fallback to maintain connectivity in restricted network environments |

### Security

| ID | Requirement |
|---|---|
| NF-05 | All passwords are hashed with bcrypt (cost factor 10) before storage; plain-text passwords are never persisted |
| NF-06 | All protected API endpoints require a valid JWT; requests without one return HTTP 401 |
| NF-07 | Ownership is verified on every mutating operation (edit/delete listing, leave team, etc.) to prevent IDOR attacks |
| NF-08 | All database queries use parameterized placeholders (`$1`, `$2`) — no string interpolation of user input |
| NF-09 | A global rate limit of 400 requests per 15-minute window per IP is applied across all `/api/*` routes |
| NF-10 | File uploads are restricted to image MIME types with a maximum of 5 files × 5 MB per request |
| NF-11 | CORS origin is explicitly whitelisted in production via `CORS_ORIGIN` env var |
| NF-12 | Password reset and email resend endpoints always return HTTP 200 regardless of whether the email exists (anti-enumeration) |

### Usability

| ID | Requirement |
|---|---|
| NF-13 | The UI is fully responsive and usable on mobile screen widths (≥ 375 px) |
| NF-14 | All data-fetching states display skeleton loaders to prevent layout shift |
| NF-15 | Form error messages are displayed inline, close to the relevant field |
| NF-16 | Destructive actions (leave team, delete listing) require an explicit confirmation step |
| NF-17 | The application respects the operating system's preferred color scheme (light/dark) |
| NF-18 | All interactive elements are keyboard-accessible and have visible focus states |

### Reliability

| ID | Requirement |
|---|---|
| NF-19 | The database schema is migrated automatically on server start using idempotent `IF NOT EXISTS` / `DO $$ ... END $$` blocks |
| NF-20 | The client falls back to HTTP polling (15 s interval for teams, 8 s for messages) if the WebSocket connection is lost |
| NF-21 | Server-side email sending failures are fire-and-forget — they log an error but do not block the primary request |
