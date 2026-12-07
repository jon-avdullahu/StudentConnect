---
id: frontend-product
title: Frontend — Pages & Components
sidebar_position: 5
---

# Frontend — Pages & Components

The React SPA lives in `client/src/`. Routing is handled by React Router v7 and configured
in `App.jsx`. All HTTP calls go through `api.js`; all real-time events go through the
Socket.io singleton in `services/socket.js`.

---

## Application Entry Point

| File | Purpose |
|------|---------|
| `client/src/main.jsx` | Mounts the app inside `LocaleProvider` → `TeamProvider` → `App` |
| `client/src/App.jsx` | Declares all client-side routes |

---

## Context Providers

### `LocaleContext` — `context/LocaleContext.jsx`

Provides internationalisation for the entire app.

- Active locale: `"en"` (English) or `"sq"` (Albanian/Shqip)
- Persisted in `localStorage` under the key `studentconnect_locale`
- `t(key, vars?)` — resolves a translation key from `i18n/locales.js` and supports
  variable interpolation
- Language toggle is available in the Navbar; switching is instant and persists on reload

### `TeamContext` — `context/TeamContext.jsx`

Manages the authenticated student's team state across the whole app.

- Loads team data from `GET /api/teams/mine` on mount
- Subscribes to Socket.io events and re-emits them as `window` CustomEvents so that
  individual page components can react without prop-drilling:

| Window Event | Triggered by Socket Event |
|---|---|
| `studentconnect-team-message` | `team_message` |
| `studentconnect-new-message` | `new_message` |
| `studentconnect-user-online` | `user_online` |
| `studentconnect-user-offline` | `user_offline` |
| `studentconnect-typing` | `typing` |
| `studentconnect-messages-read` | `messages_read` |

- Falls back to polling `GET /api/teams/mine` every **15 seconds** when the socket is
  disconnected

---

## Pages

### `/` — Home (Listing Feed)

**Component:** `pages/Home.jsx`

Displays all active listings in a responsive card grid. Provides a search and filter bar
(keyword, min/max price, property type, bedrooms, furnished, max occupants). Each card
links to the listing detail page. Skeleton cards are shown while data loads.

---

### `/login` — Login

**Component:** `pages/Login.jsx`

Email + password form. On success, writes `token` and `user` to `localStorage` and
dispatches the `studentconnect-auth` custom event so Navbar and other components update.

Handles two error states:
- Invalid credentials → red inline error banner
- Unverified email → amber banner with a "Resend verification email" action

---

### `/register` — Register

**Component:** `pages/Register.jsx`

Two-step registration:
1. Role selection (`student` / `landlord`)
2. Full registration form (email, full name, password)

On success, shows a "check your email" confirmation screen. The user cannot log in until
email is verified.

---

### `/verify-email` — Verify Email

**Component:** `pages/VerifyEmail.jsx`

Reads `?token=` from the URL query string and calls `GET /api/auth/verify-email`. Displays
success or error feedback, then redirects to Login.

---

### `/forgot-password` — Forgot Password

**Component:** `pages/ForgotPassword.jsx`

Two-step flow on a single page:
1. Enter email → `POST /api/auth/forgot-password`
2. Enter 6-digit code + new password → `POST /api/auth/reset-password`

---

### `/listing/:id` — Listing Detail

**Component:** `pages/ListingDetail.jsx`

Displays the full listing: photo gallery (scrollable), all property attributes, and
contact options.

- **Unauthenticated visitor** — prompted to sign in before contacting
- **Student (solo)** — "Message Landlord" button opens a DM thread for this listing
- **Student (team leader)** — additional "Message as Team" button, available when the
  team size does not exceed `max_occupants`
- **Landlord (owner)** — Edit and Delete buttons
- **Any authenticated user** — Report Listing button (via `ReportModal`)

---

### `/create` — Create Listing

**Component:** `pages/CreateListing.jsx`

Multipart form for landlords to create a new listing. Accepts all listing fields and up
to 5 photo uploads. Non-landlord users and unauthenticated visitors see a redirect or
access-denied message.

---

### `/listing/:id/edit` — Edit Listing

**Component:** `pages/EditListing.jsx`

Pre-populated edit form for the listing owner. Validates ownership (redirects if the
JWT user is not the listing owner). Supports replacing or adding photos.

---

### `/my-listings` — My Listings

**Component:** `pages/MyListings.jsx`

Landlord-only page listing all properties created by the authenticated user (all statuses:
active, inactive, rented). Each card links to the edit page.

---

### `/messages` and `/messages/:userId` — Messages

**Component:** `pages/Messages.jsx`

Split-pane layout:
- **Left pane** — conversation list (inbox by default; archived view toggled via a tab).
  Shows presence indicators (green dot), bold unread conversations, and team vs solo
  thread labels.
- **Right pane** — message thread with the selected user. Shows `?listing=` context
  header, typing indicators ("Student A is typing…"), and read receipts (✓ / ✓✓).

**URL params / query strings:**

| Param | Behaviour |
|-------|-----------|
| `:userId` | Opens the thread with this user |
| `?listing=<id>` | Scopes the thread to a specific listing |
| `?team=true` | Opens the team thread view |
| `?as_team=1` | Pre-selects "Send as team" mode |

**Additional features:**
- Inline team invitation card (accept / decline) when `message_type === 'team_invite'`
- Quick-reply templates for landlords responding to enquiries
- Archive / Unarchive action per thread

---

### `/team` — My Team

**Component:** `pages/Team.jsx`

Student-only page with four sections:

1. **Current Team** — member list with join date, online status, and a Remove Member
   button. Leave Team button (with confirm dialog).
2. **Invitations** — pending incoming and outgoing invitations with Accept / Decline /
   Cancel actions.
3. **Find Students** — search box → direct invite (no prior message required).
4. **Team Chat** — internal group chat with real-time Socket.io delivery.
5. **Landlord Convos** — list of landlord/listing threads the team has contacted;
   clicking opens the thread in `/messages`.

---

### `/roommates` — Find Roommates

**Component:** `pages/FindRoommates.jsx`

Student-only paginated directory of other students. Search across name, university, and
bio. Each card shows avatar, name, university, and bio excerpt, with a "Message" button
that navigates to `/messages/:userId`.

---

### `/students/:id` — Student Public Profile

**Component:** `pages/StudentPublicProfile.jsx`

Authenticated view of a peer student's public profile (name, university, bio,
preferences). Includes a Report User button.

---

### `/settings` — Profile Settings

**Component:** `pages/ProfileSettings.jsx`

Editable form loaded from `GET /api/me/profile`. PATCH updates on save.
Students see additional fields: bio, preferences (hobbies, interests, roommate note).
All users can update full name, university, and phone.

---

### `/admin/reports` — Admin Reports

**Component:** `pages/AdminReports.jsx`

Client-side role guard (`user.role === 'admin'`). Table of all submitted reports with
type, reason, status, and a status-update dropdown per row.

---

## Shared Components

| Component | Purpose |
|-----------|---------|
| `Navbar.jsx` | Top navigation. Links adapt by role (student: Roommates, Messages, Team pill; landlord: My Listings, Create). Reads auth state from `localStorage` and re-renders on `studentconnect-auth` event. |
| `ListingCard.jsx` | Reusable card for the listing grid. Uses `assetUrl()` to resolve photo URLs. |
| `ReportModal.jsx` | Modal dialog that posts a report to `POST /api/reports`. Used on listing detail and student profile pages. |

---

## Client-Side HTTP Helpers — `api.js`

| Function | API call |
|----------|----------|
| `fetchListings(filters)` | `GET /api/listings` |
| `fetchListing(id)` | `GET /api/listings/:id` |
| `fetchMyListings()` | `GET /api/listings/mine` |
| `createListing(formData)` | `POST /api/listings` |
| `updateListing(id, formData)` | `PUT /api/listings/:id` |
| `deleteListing(id)` | `DELETE /api/listings/:id` |
| `fetchConversations(archived?)` | `GET /api/messages[?archived=true]` |
| `fetchMessages(userId, opts)` | `GET /api/messages/:userId` |
| `sendMessage(body)` | `POST /api/messages` |
| `archiveConversation(body)` | `POST /api/messages/archive` |
| `unarchiveConversation(body)` | `DELETE /api/messages/archive` |
| `fetchStudents(params)` | `GET /api/students` |
| `fetchStudent(id)` | `GET /api/students/:id` |
| `fetchMyTeam()` | `GET /api/teams/mine` |
| `fetchTeamChat()` | `GET /api/teams/chat` |
| `sendTeamMessage(body)` | `POST /api/teams/chat` |
| `fetchTeamInvitations()` | `GET /api/teams/invitations` |
| `inviteToTeam(body)` | `POST /api/teams/invite` |
| `directInviteToTeam(body)` | `POST /api/teams/direct-invite` |
| `acceptInvitation(id)` | `POST /api/teams/invitations/:id/accept` |
| `declineInvitation(id)` | `POST /api/teams/invitations/:id/decline` |
| `cancelInvitation(id)` | `POST /api/teams/invitations/:id/cancel` |
| `leaveTeam()` | `POST /api/teams/leave` |
| `removeTeamMember(userId)` | `DELETE /api/teams/members/:userId` |
| `fetchLandlordConvos()` | `GET /api/teams/landlord-convos` |
| `fetchMyProfile()` | `GET /api/me/profile` |
| `patchMyProfile(body)` | `PATCH /api/me/profile` |
| `submitReport(body)` | `POST /api/reports` |
| `fetchReports()` | `GET /api/reports` (admin) |
| `updateReportStatus(id, status)` | `PUT /api/reports/:id/status` (admin) |
| `assetUrl(path)` | Prepends `VITE_API_URL` to relative `/uploads/...` paths in production |
