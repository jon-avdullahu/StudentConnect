---
id: architecture-mvc
title: System Design
sidebar_position: 3
---

# System Design

## System Overview

StudentConnect is a three-tier web application:

1. **Client** — A Vite + React 19 SPA served as a static site. Communicates with the API over HTTPS (REST) and a persistent Socket.io WebSocket connection.
2. **API** — A Node.js + Express 4 web service following strict MVC layering. Handles auth, business logic, file uploads, and real-time event emission.
3. **Database** — A managed PostgreSQL 16 instance. All access goes through parameterized queries in the model layer.

## Architecture Diagram

```
┌─────────────────────────────────────────────┐
│              Browser (React SPA)            │
│  Pages · Components · Context · api.js      │
└───────────────┬──────────────┬──────────────┘
                │  HTTPS/REST  │  Socket.io WS
                ▼              ▼
┌─────────────────────────────────────────────┐
│              Express API (Node.js)          │
│                                             │
│  CORS · Rate Limit · JSON · Auth Middleware │
│               │                             │
│  Routes ──► Controllers ──► Models          │
│                  │                          │
│            Services                         │
│         socketService  emailService         │
└───────────┬──────────────────────────────── ┘
            │  Parameterized SQL
            ▼
┌─────────────────────────────────────────────┐
│           PostgreSQL 16 (Render)            │
│  users · listings · photos · messages       │
│  teams · team_members · team_invitations    │
│  reports                                    │
└─────────────────────────────────────────────┘
```

## Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | Vite + React 19 | SPA framework and build tool |
| Routing | React Router 7 | Client-side routing |
| Styling | Tailwind CSS v4 | Utility-first CSS |
| Real-time client | Socket.io-client | Presence, typing, read receipts |
| Backend | Node.js + Express 4 | REST API server |
| Real-time server | Socket.io | Event broadcasting |
| Auth | JWT (jsonwebtoken) + bcrypt | Stateless auth + password hashing |
| Email | Nodemailer | Verification + password reset emails |
| File uploads | Multer | Multipart photo handling |
| Database | PostgreSQL 16 + `pg` | Primary data store |
| ORM/Query | Raw SQL (parameterized) | Zero abstraction, full control |
| CI | GitHub Actions | Lint + tests + build on every PR |
| Hosting | Render | API + static site + managed Postgres |
| Docs | Docusaurus | Developer documentation site |

## Main Modules / Components

### Server
| Module | Responsibility |
|---|---|
| `server.js` | Entry point — creates HTTP server, initialises Socket.io, starts DB, listens on port |
| `app.js` | Express factory — registers global middleware (CORS, rate limit, JSON, auth), mounts all routes |
| `routes/*` | Thin routers — define HTTP verb + path, attach `authMiddleware`, delegate to controller |
| `controllers/*` | Request validation, business logic, model calls, socket event emission, JSON responses |
| `models/*` | Parameterized SQL queries against PostgreSQL — no Express logic |
| `services/socketService` | Socket.io singleton, online user tracking, typing forwarding, `emitToUser` helper |
| `services/emailService` | Nodemailer wrapper for verification and password reset emails |
| `middleware/auth.js` | JWT verification — attaches `req.userId` or returns 401 |
| `db.js` | PostgreSQL pool + `initDb()` schema migration |

### Client
| Module | Responsibility |
|---|---|
| `api.js` | Centralized `fetch` helpers with auth headers and error parsing |
| `services/socket.js` | Socket.io-client singleton — connect/disconnect lifecycle |
| `context/TeamContext` | Global state for team, socket lifecycle, `onlineUsers`, socket event forwarding |
| `context/LocaleContext` | i18n — language selection, `t()` helper, ~160 keys × 2 languages |
| `pages/*` | 12 route-level page components |
| `components/Navbar` | Top navigation, auth state, language switcher |

## E-R Diagram

```
users
──────────────────────────────────────────────────────────
PK  id                  SERIAL
    email               VARCHAR(255) UNIQUE NOT NULL
    password_hash       VARCHAR(255) NOT NULL
    full_name           VARCHAR(255) NOT NULL
    university          VARCHAR(255)
    role                VARCHAR(50)   -- 'student' | 'landlord' | 'admin'
    bio                 TEXT
    preferences         JSONB
    email_verified      BOOLEAN DEFAULT FALSE
    verification_token  VARCHAR(255)
    verification_token_expires  TIMESTAMPTZ
    password_reset_code VARCHAR(10)
    password_reset_code_expires TIMESTAMPTZ
    created_at          TIMESTAMP

listings
──────────────────────────────────────────────────────────
PK  id          SERIAL
FK  owner_id    → users.id  (CASCADE DELETE)
    title       VARCHAR(255) NOT NULL
    description TEXT NOT NULL
    price       DECIMAL(10,2) NOT NULL
    location_lat DECIMAL(10,8)
    location_lng DECIMAL(11,8)
    status      VARCHAR(50) DEFAULT 'active'
    created_at  TIMESTAMP

photos
──────────────────────────────────────────────────────────
PK  id          SERIAL
FK  listing_id  → listings.id  (CASCADE DELETE)
    url         TEXT NOT NULL

messages
──────────────────────────────────────────────────────────
PK  id           SERIAL
FK  sender_id    → users.id    (CASCADE DELETE)
FK  receiver_id  → users.id    (CASCADE DELETE)
FK  listing_id   → listings.id (SET NULL on delete)
FK  team_id      → teams.id    (SET NULL on delete)
    content      TEXT NOT NULL
    timestamp    TIMESTAMP DEFAULT NOW()
    is_read      BOOLEAN DEFAULT FALSE
    message_type VARCHAR(40) DEFAULT 'text'  -- 'text' | 'team_invite' | 'team_system'
    metadata     JSONB

teams
──────────────────────────────────────────────────────────
PK  id          SERIAL
    created_at  TIMESTAMP

team_members
──────────────────────────────────────────────────────────
PK  (team_id, user_id)
FK  team_id  → teams.id  (CASCADE DELETE)
FK  user_id  → users.id  (CASCADE DELETE)
    joined_at TIMESTAMP

team_invitations
──────────────────────────────────────────────────────────
PK  id          SERIAL
FK  team_id     → teams.id    (CASCADE DELETE)
FK  inviter_id  → users.id    (CASCADE DELETE)
FK  invitee_id  → users.id    (CASCADE DELETE)
FK  message_id  → messages.id (SET NULL on delete)
    status      VARCHAR(32) DEFAULT 'pending'  -- 'pending' | 'accepted' | 'declined'
    created_at  TIMESTAMP

reports
──────────────────────────────────────────────────────────
PK  id                    SERIAL
FK  reporter_id           → users.id  (CASCADE DELETE)
    reported_entity_type  VARCHAR(50)  -- 'listing' | 'user' | 'message'
    entity_id             INTEGER
    reason                TEXT NOT NULL
    status                VARCHAR(50) DEFAULT 'pending'
    created_at            TIMESTAMP
```

### Relationships at a glance

```
users ──< listings          (one landlord → many listings)
listings ──< photos         (one listing → many photos)
users ──< messages          (one user → many sent messages)
users ──< messages          (one user → many received messages)
listings ──< messages       (one listing → many scoped messages)
users ──< team_members      (one user → at most one active team)
teams ──< team_members      (one team → exactly 2 members)
teams ──< team_invitations  (one team → many invitations)
teams ──< messages          (one team → many team messages)
users ──< reports           (one user → many submitted reports)
```

## API Design

Full endpoint reference is in the **[Backend Implementation](./backend-implementation)** page. All endpoints follow these conventions:

- Base path: `/api`
- Auth: `Authorization: Bearer <JWT>` header on all protected routes
- Content type: `application/json` for requests and responses
- Errors: `{ "error": "Human-readable message" }` with appropriate HTTP status codes
- File uploads: `multipart/form-data` on listing creation/edit endpoints only
