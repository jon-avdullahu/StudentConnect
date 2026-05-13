---
id: frontend-product
title: Frontend
sidebar_position: 5
---

# Frontend

The client is a Vite + React 19 SPA (`/client`) using Tailwind CSS v4 for styling and React Router v7 for routing.

## Pages

| Route | Component | Description |
|---|---|---|
| `/` | `Home` | Listing feed with search, price filters, lazy-load skeletons |
| `/login` | `Login` | JWT auth; handles unverified email state + resend link; "Forgot password?" link |
| `/register` | `Register` | Role selection (student / landlord); prompts inbox check after signup |
| `/verify-email` | `VerifyEmail` | Consumes `?token=` from email link; shows resend form on failure |
| `/forgot-password` | `ForgotPassword` | Two-step: enter email → receive 6-digit code → enter code + new password |
| `/create` | `CreateListing` | Landlord-only listing form with photo upload |
| `/listing/:id` | `ListingDetail` | Full listing view, photo gallery, contact landlord |
| `/messages` | `Messages` | Conversations sidebar + thread view |
| `/messages/:userId` | `Messages` | Direct thread; supports `?listing=` and `?team=` params |
| `/roommates` | `FindRoommates` | Paginated student directory with search |
| `/students/:id` | `StudentPublicProfile` | Public student profile |
| `/settings` | `ProfileSettings` | Edit bio, university, preferences |
| `/admin/reports` | `AdminReports` | Admin-only report management dashboard |

## Real-time Features (Messages page)

All real-time features use the Socket.io connection managed by `TeamContext` and forwarded as `window` custom events.

### Presence
- Online users tracked in `TeamContext` via `online_users` (initial list on connect) and `presence_update` events
- Green dot shown next to online contacts in the sidebar and thread header

### Typing indicators
- Client emits `typing_start` on textarea input (debounced 2.5 s), `typing_stop` on blur/send
- Server forwards to recipient; "X is typing…" shown in thread header
- Auto-clears after 4 s if stop event is missed

### Read receipts
- `✓` on sent messages (delivered)
- Flips to `✓✓` in green in real time when recipient opens the thread
- Driven by `messages_read` socket event emitted by the server after DB mark-as-read

## TeamContext

`src/context/TeamContext.jsx` is the global socket + team state manager:
- Connects the Socket.io client on login, disconnects on logout
- Maintains `onlineUsers` (Set of user IDs)
- Bridges socket events to `window` custom events consumed by `Messages.jsx`
- Exposes `team`, `loading`, `leaving`, `onlineUsers`, `refresh`, `handleLeaveTeam`
- Falls back to 15 s polling when socket is disconnected

## API Layer

`src/api.js` centralises all `fetch` calls with:
- `API_BASE` from `VITE_API_URL` env var (empty in dev — Vite proxy handles `/api`)
- `getAuthHeaders()` — injects `Authorization: Bearer <token>` from localStorage
- `parseJsonResponse()` — unified error extraction from JSON or plain text responses

## Visual Standard

- **Tailwind CSS v4** throughout — no custom CSS framework
- Rounded cards, soft shadows, blue primary palette
- Skeleton loaders on all data-fetching states
- Fully responsive — mobile sidebar collapses, thread takes full width
