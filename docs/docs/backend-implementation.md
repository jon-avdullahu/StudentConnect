---
id: backend-implementation
title: Backend Implementation
sidebar_position: 4
---

# Backend Implementation

The Express API is organized as a strict MVC split across `controllers/`, `models/`, `routes/`, `services/`, and `middleware/`.

## Database Initialization

`server/db.js` runs DDL on every server start using `IF NOT EXISTS` and `DO $$ ... END $$` blocks for safe migrations. All new columns are added without dropping existing data.

## Services

### `services/socketService.js`
Socket.io singleton. Initialized once in `server.js` and shared across all controllers via `emitToUser(userId, event, data)`. Handles:
- **Presence** — tracks per-user socket count; broadcasts `presence_update` and `online_users` on connect/disconnect
- **Typing** — forwards `typing_start` / `typing_stop` client events as `peer_typing` / `peer_stopped_typing` to the recipient
- **Read receipts** — `messages_read` emitted by `messageController` after DB mark-as-read

### `services/emailService.js`
Nodemailer wrapper. Uses real SMTP in production (`SMTP_HOST` env var) and Ethereal auto-account in development (preview URL logged to console). Exposes:
- `sendVerificationEmail(to, token)` — link-based, 24-hour expiry
- `sendPasswordResetEmail(to, code)` — 6-digit code, 15-minute expiry

## API Endpoints

### Auth (`/api/auth`)
| Method | Path | Description |
|---|---|---|
| POST | `/register` | Create account; sends verification email |
| POST | `/login` | Returns JWT; blocks unverified accounts (403) |
| GET | `/verify-email?token=` | Marks account as verified |
| POST | `/resend-verification` | Re-sends verification link |
| POST | `/forgot-password` | Generates 6-digit code, emails it (anti-enumeration: always 200) |
| POST | `/reset-password` | Verifies code + expiry, updates password hash, clears code |

### Listings (`/api/listings`)
| Method | Path | Description |
|---|---|---|
| GET | `/` | Active listings with `?search`, `?min_price`, `?max_price` |
| GET | `/:id` | Single listing with photos |
| POST | `/` | Landlord-only; photo upload via multer (max 5 files, 5 MB each) |
| PUT | `/:id` | Owner edit; add/remove photos |
| DELETE | `/:id` | Owner delete |

### Messaging (`/api/messages`)
| Method | Path | Description |
|---|---|---|
| GET | `/` | Recent conversations with unread counts |
| GET | `/:chatUserId` | Thread; supports `?team=` for merged team threads; marks messages as read, emits `messages_read` to senders |
| POST | `/` | Send message; supports `as_team: true` for team→landlord messages; emits `new_message` + `conversations_update` via socket |

### Teams (`/api/teams`)
| Method | Path | Description |
|---|---|---|
| GET | `/mine` | Current user's team + members |
| POST | `/invite` | Invite a student; creates `team_invite` message |
| POST | `/invitations/:id/accept` | Accept invitation, form team |
| POST | `/invitations/:id/decline` | Decline invitation |
| POST | `/invitations/:id/cancel` | Cancel sent invitation |
| POST | `/leave` | Leave team; notifies partner via `team_update` socket event |

### Profile (`/api/me/profile`)
| Method | Path | Description |
|---|---|---|
| GET | `/` | Current user's full profile |
| PATCH | `/` | Update `full_name`, `university`, `bio`, `preferences` |

### Students (`/api/students`)
| Method | Path | Description |
|---|---|---|
| GET | `/` | Paginated student directory with `?search` |
| GET | `/:id` | Public student profile |

### Reports (`/api/reports`)
| Method | Path | Description |
|---|---|---|
| POST | `/` | Submit report (any authenticated user) |
| GET | `/` | Admin-only: list all reports |
| PUT | `/:id/status` | Admin-only: update report status |

## Real-time Event Reference

| Event (server → client) | Payload | Trigger |
|---|---|---|
| `online_users` | `{ userIds[] }` | On socket connect (full current list) |
| `presence_update` | `{ userId, online }` | User connects / disconnects |
| `new_message` | `{ from, message }` | Message sent |
| `conversations_update` | `{}` | Message sent (both sender + receiver) |
| `team_update` | `{}` | Team invite / accept / decline / leave |
| `peer_typing` | `{ from }` | `typing_start` forwarded from sender |
| `peer_stopped_typing` | `{ from }` | `typing_stop` forwarded from sender |
| `messages_read` | `{ readBy, messageIds[] }` | Receiver opens thread |

| Event (client → server) | Payload | Effect |
|---|---|---|
| `typing_start` | `{ toUserId }` | Forwarded as `peer_typing` to recipient |
| `typing_stop` | `{ toUserId }` | Forwarded as `peer_stopped_typing` to recipient |
