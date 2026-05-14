---
id: architecture-mvc
title: System Design
sidebar_position: 3
---

# System Design

## System Overview

StudentConnect is a monorepo with three independently deployable units:

| Unit | Technology | Deployment |
|------|-----------|------------|
| **API server** | Node.js + Express + Socket.io | Render Web Service |
| **React client** | Vite + React 19 | Render Static Site |
| **PostgreSQL database** | pg (node-postgres) | Render Managed Postgres |

The React SPA communicates with the API over HTTP/REST for data operations and over a persistent
Socket.io WebSocket connection for real-time events (messages, typing, presence).

---

## Architecture Diagram

```
┌──────────────────────────────────────────────────────────────┐
│                        CLIENT (Browser)                       │
│                                                              │
│   React 19 SPA (Vite)                                        │
│   ┌────────────┐  ┌──────────────┐  ┌─────────────────────┐ │
│   │   Pages    │  │  Context /   │  │   api.js (REST)     │ │
│   │  (Router)  │  │  Providers   │  │   socket.js (WS)    │ │
│   └────────────┘  └──────────────┘  └──────────┬──────────┘ │
└──────────────────────────────────────┬──────────┼────────────┘
                                       │ HTTPS    │ WSS
                              REST /api/*     Socket.io
                                       │          │
┌──────────────────────────────────────┼──────────┼────────────┐
│                       API SERVER (Express)                    │
│                                       │          │            │
│   app.js ─── Middleware ─────────────┘          │            │
│   │           (CORS, rate-limit, auth JWT)       │            │
│   │                                             │            │
│   ├── routes/auth.js       authController       │            │
│   ├── routes/listings.js   listingController    │            │
│   ├── routes/messages.js   messageController    │            │
│   ├── routes/teams.js      teamController       │            │
│   ├── routes/profile.js    profileController    │            │
│   ├── routes/students.js   studentsController   │            │
│   ├── routes/reports.js    reportController     │            │
│   │                                             │            │
│   ├── services/uploadService.js (Multer+Cloud.) │            │
│   ├── services/emailService.js  (SendGrid/SMTP) │            │
│   └── services/socketService.js ────────────────┘            │
│                                                               │
│   db.js ── pg.Pool ──────────────────────────────────────┐   │
└─────────────────────────────────────────────────────────┼───┘
                                                          │
┌─────────────────────────────────────────────────────────┼───┐
│                    PostgreSQL Database                   │   │
│                                                          │   │
│  users · listings · photos · messages · team_messages   │   │
│  teams · team_members · team_invitations                 │   │
│  archived_conversations · reports                        ◄───┘
└──────────────────────────────────────────────────────────────┘

                    ┌────────────────┐
                    │   Cloudinary   │  (photo CDN)
                    └───────▲────────┘
                            │  upload (server-side)
                            │  serve  (direct CDN URL → client)
```

---

## Technology Stack

### Backend

| Technology | Version | Role |
|-----------|---------|------|
| Node.js | 20 LTS | Runtime |
| Express | 4.x | HTTP framework |
| Socket.io | 4.x | WebSocket / real-time |
| node-postgres (`pg`) | 8.x | PostgreSQL client |
| jsonwebtoken | 9.x | JWT sign/verify |
| bcrypt | 5.x | Password hashing |
| Multer | 1.x | Multipart file parsing |
| multer-storage-cloudinary | 4.x | Cloudinary upload storage |
| @sendgrid/mail | 8.x | Transactional email (preferred) |
| Nodemailer | 6.x | SMTP email fallback |
| express-rate-limit | 7.x | API rate limiting |
| dotenv | 16.x | Environment configuration |

### Frontend

| Technology | Version | Role |
|-----------|---------|------|
| React | 19.x | UI framework |
| Vite | 7.x | Build tool + dev server |
| React Router | 7.x | Client-side routing |
| Socket.io-client | 4.x | Real-time connection |
| Tailwind CSS | 4.x | Utility-first styling |

### Infrastructure

| Service | Role |
|---------|------|
| Render Web Service | API server hosting |
| Render Static Site | React SPA hosting with SPA rewrites |
| Render Managed Postgres | PostgreSQL database (Frankfurt region) |
| Cloudinary | Photo storage + CDN delivery |
| SendGrid | Transactional email (verification, password reset) |
| GitHub Actions | CI (`ci.yml`) + Docs deployment (`docs.yml`) |
| GitHub Pages | Docusaurus documentation site |

---

## Main Modules / Components

### Backend Modules

#### `server/db.js` — Database Layer
Single `pg.Pool` instance shared across all models. The exported `initDb()` function
creates all tables using `CREATE TABLE IF NOT EXISTS` and safely adds new columns with
`ALTER TABLE … ADD COLUMN IF NOT EXISTS`. This means the production schema always
matches the code without running separate migration scripts.

#### `server/middleware/auth.js` — JWT Middleware
Extracts the `Authorization: Bearer <token>` header, verifies the token against
`JWT_SECRET`, and attaches `req.userId` for downstream route handlers. Responds with
HTTP 401 on missing or invalid tokens.

#### `server/routes/` + `server/controllers/` — MVC Route Handlers
Each feature area has a dedicated router (`auth`, `listings`, `messages`, `teams`,
`profile`, `students`, `reports`) paired with a controller that contains the business
logic. Controllers call raw SQL models in `server/models/`.

#### `server/models/` — Data Access Layer
Plain JavaScript modules that execute parameterised SQL queries against the `pg.Pool`.
No ORM is used. Each model file corresponds to a domain entity
(`userModel`, `listingModel`, `messageModel`, `teamModel`, `reportModel`).

#### `server/services/uploadService.js` — File Upload Service
Multer middleware factory. Detects whether Cloudinary credentials are present at startup
and selects `CloudinaryStorage` (production) or local disk (`server/uploads/`) as the
Multer storage engine. Enforces MIME-type allowlist and 5 MB per-file limit. Exports
`upload` (Multer instance) and `fileToUrl()` (normalises Cloudinary URL vs relative path).

#### `server/services/emailService.js` — Email Service
Provides a single `sendEmail({ to, subject, html })` interface. Transport selection at
module load:
1. **SendGrid HTTP API** — if `SENDGRID_API_KEY` is set (preferred in production).
2. **SMTP via Nodemailer** — if `SMTP_HOST` is set (self-hosted or third-party SMTP).
3. **Ethereal (catch-all)** — auto-created test account in `development`; skips send
   entirely in `test`.

#### `server/services/socketService.js` — Real-Time Service
Initialises a Socket.io server on the shared `http.Server`. Authenticates connections
via JWT handshake. Manages presence (connected/disconnected events), per-user rooms
(`user:{id}`), per-team rooms (`team:{id}`), typing relay, and read-receipt broadcasting.
Exposes `emitToUser(userId, event, data)` and `emitToTeam(teamId, event, data)` helpers
used by route controllers.

### Frontend Modules

#### `client/src/api.js` — HTTP Client
Centralised REST helper with `getAuthHeaders()` (reads `localStorage` token). All
page-level data fetching goes through named functions exported from this file
(`fetchListings`, `fetchMyProfile`, `sendMessage`, etc.). `assetUrl(path)` prefixes
relative upload paths with `VITE_API_URL` in production.

#### `client/src/services/socket.js` — WebSocket Client
Singleton Socket.io-client instance. Connects to `VITE_API_URL` (or
`window.location.origin` in development) and attaches the JWT auth token.

#### `client/src/context/LocaleContext.jsx` — i18n Context
Holds the active locale (`en` / `sq`), persisted in `localStorage`. Provides a `t(key)`
translation function used by all UI strings.

#### `client/src/context/TeamContext.jsx` — Team State Context
Loads the current student's team on mount. Subscribes to Socket.io events
(`team_message`, `studentconnect-new-message`, `user_online`, `user_offline`, `typing`,
`messages_read`) and re-emits them as `window` custom events consumed by page components.
Falls back to 15-second polling when the socket is unavailable.

#### `client/src/App.jsx` — Router
Declares all React Router v7 routes and maps them to page components.
