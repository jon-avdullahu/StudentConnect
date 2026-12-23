---
id: backend-code
title: Backend — Implementation
sidebar_position: 5
---

# Backend — Implementation

The Express API lives in `server/`. This page walks through every layer of the backend:
entry point, app setup, middleware, routes, controllers, models, and services.

---

## Entry Point — `server/server.js`

`server.js` is the process entry point. It:

1. Loads `.env` via `dotenv/config`.
2. Ensures the `server/uploads/` directory exists (for the local disk fallback).
3. Calls `createApp()` from `app.js` to get the Express instance.
4. Calls `initDb()` from `db.js` to create/migrate all database tables.
5. Wraps the Express app in `http.createServer()`.
6. Calls `socketService.init(httpServer)` to attach Socket.io.
7. Listens on `process.env.PORT` (default `5001`).

```
server.js
  └─ createApp()          → app.js
  └─ initDb()             → db.js
  └─ socketService.init() → services/socketService.js
```

---

## App Factory — `server/app.js`

`createApp()` builds and returns the Express app without starting the server, making it
importable in tests without binding a port.

### Middleware stack (in order)

| Middleware | Purpose |
|-----------|---------|
| `app.set('trust proxy', 1)` | Trust Render's proxy for accurate client IPs in rate limiting |
| `cors(corsOptions)` | Allows origins from `CORS_ORIGIN` (comma-separated); permits all origins if unset |
| `express.json({ limit: '1mb' })` | Parses JSON request bodies up to 1 MB |
| Maintenance mode guard | Returns `503` on all routes except `OPTIONS` and `/healthz` when `MAINTENANCE_MODE` is set |
| `express.static('uploads')` | Serves `/uploads/*` files with permissive CORS (disk fallback only) |
| `express-rate-limit` | 400 req / 15 min per IP on all `/api/*` routes; skipped in `NODE_ENV=test` |

### Routes mounted

| Prefix | Router file |
|--------|------------|
| `/api/auth` | `routes/auth.js` |
| `/api/listings` | `routes/listings.js` |
| `/api/messages` | `routes/messages.js` |
| `/api/me/profile` | `routes/profile.js` |
| `/api/students` | `routes/students.js` |
| `/api/teams` | `routes/teams.js` |
| `/api/reports` | `routes/reports.js` |
| `GET /api/me` | Inline in `app.js` — returns basic identity from JWT |
| `GET /healthz` | Inline in `app.js` — returns `{ status, database, uptime }`; `503` while the database is unreachable |
| `GET /` | Inline in `app.js` — API running confirmation |

---

## Database Layer — `server/db.js`

### Connection Pool

A single `pg.Pool` is created at module load and shared across all models:

```js
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: ... });
```

SSL rules:
- `sslmode=disable` in the connection string → no SSL.
- `NODE_ENV === 'production'` or `PG_SSL=true` → SSL with `rejectUnauthorized: false`
  (required for Render's managed Postgres).
- Otherwise → no SSL (local development).

### `initDb()`

Called once on server start. Creates all tables with `CREATE TABLE IF NOT EXISTS` and
adds new columns with `ALTER TABLE … ADD COLUMN IF NOT EXISTS`. This means the schema
self-migrates on every deploy with no separate migration runner.

**Tables created by `initDb()`:**

`users` · `listings` · `photos` · `messages` · `teams` · `team_members` · `team_invitations` · `team_messages` · `archived_conversations` · `reports`

Full schema is documented in the [API & Data Design](backend-implementation) page.

---

## Middleware — `server/middleware/auth.js`

JWT Bearer token extractor. Used on all protected routes.

**Flow:**
1. Reads `Authorization` header — returns `401` if missing.
2. Strips the `"Bearer "` prefix.
3. Calls `jwt.verify(token, process.env.JWT_SECRET)`.
4. Sets `req.userId = decoded.userId`.
5. Calls `next()`. Returns `401` on any verification failure.

Usage in a router:
```js
import authMiddleware from '../middleware/auth.js';
router.get('/mine', authMiddleware, listingController.getMyListings);
```

---

## Routes & Controllers

### `server/routes/auth.js` + `server/controllers/authController.js`

Handles all unauthenticated identity operations.

#### `register`

1. Validates `email`, `password`, `fullName`; optional `role` (defaults to `student`).
2. Checks for duplicate email — `409` if found.
3. Hashes password with `bcrypt.hash(password, 10)`.
4. Inserts user row.
5. Generates a random verification token, stores it with a 24-hour expiry.
6. Calls `emailService.sendVerificationEmail(email, token)` (skipped in `test`).
7. Signs a 7-day JWT with `{ userId }`.
8. Returns `201 { token, user, emailVerificationRequired: true }`.

#### `login`

1. Looks up user by email.
2. Returns `401` if not found.
3. Returns `403 { emailVerificationRequired: true }` if `email_verified` is false.
4. Compares password with `bcrypt.compare`.
5. Returns `200 { token, user }` on success.

#### `verifyEmail`

Reads `?token=` query param, finds matching unverified user, sets `email_verified = true`,
clears the token. Returns `400` on invalid or expired token.

#### `forgotPassword`

Generates a random 6-digit code, stores it with a 15-minute expiry, sends it via email.
Always returns `200` regardless of whether the email exists (anti-enumeration).

#### `resetPassword`

Finds user by `email` + matching unexpired code. Updates `password_hash`. Clears the code.

---

### `server/routes/listings.js` + `server/controllers/listingController.js`

#### `getListings` — `GET /api/listings`

Builds a dynamic SQL query based on the provided query parameters. Filters are applied
as `AND` clauses only when the parameter is present. Always filters `status = 'active'`.
Returns listings joined with their first photo URL.

**Supported filters:**

| Param | SQL clause |
|-------|-----------|
| `search` | `title ILIKE $n OR description ILIKE $n` |
| `min_price` | `price >= $n` |
| `max_price` | `price <= $n` |
| `property_type` | `property_type = $n` |
| `bedrooms` | `bedrooms = $n` |
| `furnished` | `furnished = $n` |
| `max_occupants` | `max_occupants <= $n` |

#### `getListing` — `GET /api/listings/:id`

Returns a single listing with all its photos as an array.

#### `getMyListings` — `GET /api/listings/mine`

Checks `role === 'landlord'` — returns `403` otherwise. Returns all listings by the
authenticated user regardless of status.

#### `createListing` — `POST /api/listings`

1. Role check: `landlord` only.
2. `uploadService.upload.array('photos', 5)` processes multipart files.
3. Validates required fields.
4. Inserts listing row.
5. Inserts photo rows from `req.files` (via `fileToUrl`) and/or `photosUrls` form field.
6. Returns `201` with the created listing.

#### `updateListing` — `PUT /api/listings/:id`

1. Fetches listing — `404` if not found.
2. Checks `owner_id === req.userId` — `403` otherwise.
3. Updates changed fields (only provided fields are updated).
4. Replaces photos if new files or a `photos` JSON array is provided.

#### `deleteListing` — `DELETE /api/listings/:id`

Owner check, then deletes the listing (cascade removes photos and sets `listing_id` to
NULL on related messages).

---

### `server/routes/messages.js` + `server/controllers/messageController.js`

#### `getConversations` — `GET /api/messages`

Queries the `messageModel` for all distinct conversation threads involving the
authenticated user, grouped by the other participant. Landlord threads include a
`team_id` column to distinguish solo from team enquiries. Applies archived filter if
`?archived=true`.

#### `getMessages` — `GET /api/messages/:chatUserId`

Selects all messages between the authenticated user and `:chatUserId`, optionally scoped
to a `listing_id` and `team_id` (from query params). Marks all unread messages as read
and emits `messages_read` to the sender via `socketService.emitToUser`.

#### `sendMessage` — `POST /api/messages`

Business rule enforcement:

```
if receiver is landlord:
  if no listing_id → 403
  if as_team:
    load team for sender
    if sender is not leader → 403
    if team.size > listing.max_occupants → 403
    insert message with team_id
    emit new_message to all team members
  else:
    insert message (solo)
    emit new_message to receiver
else (student → student):
  insert message
  emit new_message to receiver
```

#### `archiveConversation` / `unarchiveConversation`

Inserts or deletes a row in `archived_conversations` for the authenticated user
keyed by `(other_user_id, team_id, listing_id)`.

---

### `server/routes/teams.js` + `server/controllers/teamController.js`

All routes are JWT-protected. Non-student users calling student-only operations
receive `{ team: null }` or `403` as appropriate.

#### Team leader logic

The team leader is determined at query time — it is the `team_member` row with the
**earliest `joined_at`** timestamp. The first member to create or join a team
automatically becomes the leader.

#### `invite` vs `directInvite`

- `invite` — in-chat invite. Requires a prior message row between inviter and invitee.
  The API verifies this before creating the invitation. Also creates a `team_invite`
  system message in the DM thread.
- `directInvite` — no prerequisite. Creates the invitation directly. Used from the
  Team page's "Find Students" section.

Both create a row in `team_invitations` with `status = 'pending'`.

#### `acceptInvitation`

1. Verifies the invitation belongs to the authenticated user (invitee).
2. Sets `status = 'accepted'`.
3. Inserts the user into `team_members` with `joined_at = NOW()`.
4. Emits a `team_message` socket event to notify existing members.

#### `leaveTeam` / `removeTeamMember`

Deletes the `team_member` row. If the team has no remaining members, deletes the `teams`
row (cascade removes all related rows).

#### `postTeamChat`

Inserts into `team_messages`. Emits `team_message` to the `team:{id}` Socket.io room
so all connected team members receive it in real time.

---

### `server/routes/profile.js` + `server/controllers/profileController.js`

#### `getProfile` — `GET /api/me/profile`

Fetches the full user row plus any computed fields (e.g. team membership).

#### `patchProfile` — `PATCH /api/me/profile`

Accepts a partial update object. Fields available to all roles: `full_name`,
`university`, `phone`. Fields only applied for `role === 'student'`: `bio`,
`preferences`.

`preferences` is normalised before storage:
- `hobbies` — deduplicated array, maximum 20 items.
- `interests` — deduplicated array.
- `roommate_note` — plain text string.

Unknown keys in `preferences` are stripped.

---

### `server/routes/students.js` + `server/controllers/studentsController.js`

#### `getStudents` — `GET /api/students`

Selects from `users` where `role = 'student'` and `id != req.userId`. Applies a search
`ILIKE` across `full_name`, `university`, and `bio` when `?search=` is provided.
Pagination via `LIMIT` / `OFFSET` (max limit 80).

#### `getStudent` — `GET /api/students/:id`

Returns a single student's public profile. Requires JWT but does not require the
requester to be a student.

---

### `server/routes/reports.js` + `server/controllers/reportController.js`

#### `createReport` — `POST /api/reports`

Any authenticated user. Validates `reported_entity_type` ∈ `listing | user | message`.
Inserts into `reports` with `status = 'pending'`.

#### `getReports` — `GET /api/reports`

Admin only. Returns all reports joined with reporter email.

#### `updateReportStatus` — `PUT /api/reports/:id/status`

Admin only. Validates `status` ∈ `pending | reviewed | resolved | dismissed`.
Updates the row.

---

## Models — `server/models/`

Models are plain JavaScript modules that export functions executing parameterised SQL.
There is no ORM.

| Model file | Key exports |
|-----------|------------|
| `userModel.js` | `findByEmail`, `findById`, `createUser`, `updateUser`, `setEmailVerified`, `setVerificationToken`, `setPasswordResetCode`, `clearPasswordResetCode` |
| `listingModel.js` | `getAllListings(filters)`, `getListingById`, `getListingsByOwner`, `createListing`, `updateListing`, `deleteListing` |
| `photoModel.js` | `addPhotos(listingId, urls)`, `deletePhotosByListing`, `getPhotosByListing` |
| `messageModel.js` | `getConversations(userId, archived)`, `getMessages(userA, userB, opts)`, `createMessage`, `markMessagesRead`, `archiveConversation`, `unarchiveConversation` |
| `teamModel.js` | `getTeamByUserId`, `createTeam`, `addMember`, `removeMember`, `dissolveTeam`, `getTeamLeader`, `getTeamSize`, `createInvitation`, `getInvitation`, `updateInvitationStatus`, `getTeamChat`, `createTeamMessage`, `getLandlordConvos` — `TEAM_MAX = 6` |
| `reportModel.js` | `createReport`, `getAllReports`, `updateReportStatus` |

---

## Services — `server/services/`

### `uploadService.js`

```
On module load:
  if CLOUDINARY_URL or (CLOUD_NAME + API_KEY + API_SECRET):
    storage = CloudinaryStorage({ folder: 'studentconnect/listings',
                                   transformation: [{ width: 1200, height: 900,
                                                       crop: 'limit' }],
                                   allowed_formats: ['jpg','png','webp'] })
  else:
    storage = diskStorage({ destination: 'uploads/', filename: uuid + ext })

export upload = multer({ storage, limits: { fileSize: 5MB },
                          fileFilter: allowJpgPngWebp })
export fileToUrl(file):
  Cloudinary → file.path (already a full HTTPS URL)
  Disk       → '/uploads/' + file.filename
```

### `emailService.js`

```
On module load (transport selection):
  if SENDGRID_API_KEY → use @sendgrid/mail HTTP client
  else if SMTP_HOST   → create nodemailer SMTP transporter
  else if dev         → create nodemailer Ethereal transporter (auto-generated test account)
  else (test)         → no-op transport (emails are skipped)

export sendVerificationEmail(to, token)
  → sends HTML email with link: CLIENT_URL/verify-email?token=<token>

export sendPasswordResetEmail(to, code)
  → sends HTML email with the 6-digit code

export sendEmail({ to, subject, html })
  → low-level helper used by the above
```

### `socketService.js`

```
init(httpServer):
  io = new Server(httpServer, { cors: corsOptions })

  io.use(jwtMiddleware)  ← rejects connections without valid JWT

  io.on('connection', socket):
    join room: user:{socket.userId}
    emit 'user_online' broadcast
    socket.on('join_team', teamId) → join room: team:{teamId}
    socket.on('typing', data)      → relay to user:{data.to}
    socket.on('disconnect')        → emit 'user_offline' broadcast

export emitToUser(userId, event, data)
  → io.to('user:{userId}').emit(event, data)

export emitToTeam(teamId, event, data)
  → io.to('team:{teamId}').emit(event, data)
```

---

## Scripts — `server/scripts/`

### `seed-admin.js`

Creates or promotes an admin user. Run manually in the Render Shell or locally against
the production `DATABASE_URL`.

```bash
# Create a new admin user
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=StrongPass1! node scripts/seed-admin.js

# Promote an existing user to admin role
PROMOTE_EMAIL=existing@example.com node scripts/seed-admin.js
```

### `init-db.sql`

A reference SQL file with the full schema in plain SQL. Not used by the running server
(which uses `initDb()` in `db.js`) — provided as a human-readable reference and for
manual inspection or database restores.
