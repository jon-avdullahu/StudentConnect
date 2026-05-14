---
id: backend-implementation
title: API & Data Design
sidebar_position: 4
---

# API & Data Design

## E-R Diagram

```mermaid
erDiagram
    users {
        serial id PK
        varchar email UK
        text password_hash
        varchar full_name
        varchar university
        varchar role
        text bio
        jsonb preferences
        varchar phone
        boolean email_verified
        text verification_token
        timestamptz verification_token_expires
        varchar password_reset_code
        timestamptz password_reset_code_expires
        timestamptz created_at
    }

    listings {
        serial id PK
        int owner_id FK
        varchar title
        text description
        numeric price
        float location_lat
        float location_lng
        varchar status
        varchar property_type
        smallint bedrooms
        smallint bathrooms
        int max_occupants
        boolean furnished
        boolean utilities_included
        date available_from
        timestamptz created_at
    }

    photos {
        serial id PK
        int listing_id FK
        text url
    }

    messages {
        serial id PK
        int sender_id FK
        int receiver_id FK
        int listing_id FK
        int team_id FK
        text content
        timestamptz timestamp
        boolean is_read
        varchar message_type
        jsonb metadata
    }

    teams {
        serial id PK
        timestamptz created_at
    }

    team_members {
        int team_id FK
        int user_id FK
        timestamptz joined_at
    }

    team_invitations {
        serial id PK
        int team_id FK
        int inviter_id FK
        int invitee_id FK
        int message_id FK
        varchar status
        timestamptz created_at
    }

    team_messages {
        serial id PK
        int team_id FK
        int sender_id FK
        text content
        varchar message_type
        jsonb metadata
        timestamptz timestamp
    }

    archived_conversations {
        int user_id FK
        int other_user_id FK
        int team_id FK
        int listing_id FK
    }

    reports {
        serial id PK
        int reporter_id FK
        varchar reported_entity_type
        int entity_id
        text reason
        varchar status
        timestamptz created_at
    }

    users ||--o{ listings : "owns"
    listings ||--o{ photos : "has"
    users ||--o{ messages : "sends"
    users ||--o{ messages : "receives"
    listings ||--o{ messages : "referenced in"
    teams ||--o{ team_members : "has"
    users ||--o{ team_members : "belongs to"
    teams ||--o{ team_invitations : "has"
    users ||--o{ team_invitations : "invites"
    users ||--o{ team_invitations : "invited by"
    teams ||--o{ team_messages : "has"
    users ||--o{ team_messages : "sends"
    teams ||--o{ messages : "team thread"
    users ||--o{ reports : "submits"
    users ||--o{ archived_conversations : "archives"
```

### Key Relationship Notes

- `listings.owner_id` → `users.id` with `ON DELETE CASCADE` — deleting a user removes all their listings.
- `photos.listing_id` → `listings.id` with `ON DELETE CASCADE`.
- `messages.listing_id` → `listings.id` with `ON DELETE SET NULL` — listing deletion preserves message history.
- `messages.team_id` — distinguishes **team** landlord threads from **solo** landlord threads (NULL = solo).
- `team_members` uses a composite primary key `(team_id, user_id)`. The **team leader** is the member with the earliest `joined_at` timestamp.
- `team_invitations.status` ∈ `pending | accepted | declined | cancelled`.
- `archived_conversations` uses a composite PK `(user_id, other_user_id, team_id, listing_id)` — archiving is per-user per-thread.
- `users.preferences` is a **JSONB** column storing `{ hobbies: string[], interests: string[], roommate_note: string }`.

---

## API Design / Specification

All API endpoints are prefixed with `/api`. Protected endpoints require:

```
Authorization: Bearer <JWT>
```

Tokens are issued by `POST /api/auth/login` and `POST /api/auth/register`, valid for **7 days**.

---

### Authentication — `/api/auth`

#### `POST /api/auth/register`

Register a new user.

**Auth required:** No

**Request body:**
```json
{
  "email": "student@example.com",
  "password": "SecurePass1!",
  "fullName": "Ana Berisha",
  "role": "student"
}
```
`role` must be `"student"` or `"landlord"`. Omitting `role` defaults to `"student"`.

**Responses:**

| Status | Meaning |
|--------|---------|
| 201 | User created. Returns `{ token, user, emailVerificationRequired: true }`. |
| 400 | Validation error (missing fields, invalid email, weak password). |
| 409 | Email already registered. |

---

#### `POST /api/auth/login`

Authenticate an existing user.

**Auth required:** No

**Request body:**
```json
{
  "email": "student@example.com",
  "password": "SecurePass1!"
}
```

**Responses:**

| Status | Meaning |
|--------|---------|
| 200 | Returns `{ token, user }`. |
| 401 | Invalid credentials. |
| 403 | Account exists but email is not verified. Returns `{ emailVerificationRequired: true }`. |

---

#### `GET /api/auth/verify-email?token=<token>`

Verify email address from the link sent on registration.

**Auth required:** No

**Query params:** `token` (string, required)

**Responses:** `200` on success · `400` invalid or expired token

---

#### `POST /api/auth/resend-verification`

Re-send the email verification link.

**Auth required:** No

**Request body:** `{ "email": "..." }`

**Response:** Always `200` with a generic success message (anti-enumeration).

---

#### `POST /api/auth/forgot-password`

Request a 6-digit password reset code by email.

**Auth required:** No

**Request body:** `{ "email": "..." }`

**Response:** Always `200` (anti-enumeration). Code is valid for 15 minutes.

---

#### `POST /api/auth/reset-password`

Complete a password reset.

**Auth required:** No

**Request body:**
```json
{
  "email": "student@example.com",
  "code": "123456",
  "newPassword": "NewSecurePass1!"
}
```

**Responses:** `200` on success · `400` invalid/expired code

---

### Current User — `/api/me`

#### `GET /api/me`

Return the authenticated user's basic identity.

**Auth required:** Yes

**Response:**
```json
{
  "userId": 42,
  "email": "student@example.com",
  "full_name": "Ana Berisha",
  "role": "student",
  "university": "University of Prishtina"
}
```

---

### Profile — `/api/me/profile`

#### `GET /api/me/profile`

Return the full profile of the authenticated user.

**Auth required:** Yes

---

#### `PATCH /api/me/profile`

Update the authenticated user's profile.

**Auth required:** Yes

**Request body (all fields optional):**
```json
{
  "full_name": "Ana Berisha",
  "university": "University of Prishtina",
  "phone": "+38344000000",
  "bio": "Looking for a quiet flatmate.",
  "preferences": {
    "hobbies": ["reading", "cycling"],
    "interests": ["sustainability"],
    "roommate_note": "Early riser, non-smoker."
  }
}
```
`bio` and `preferences` are accepted only for `role === 'student'`.

---

### Listings — `/api/listings`

#### `GET /api/listings`

Browse active listings with optional filters.

**Auth required:** No

**Query parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `search` | string | Full-text search on title and description |
| `min_price` | number | Minimum monthly price |
| `max_price` | number | Maximum monthly price |
| `property_type` | string | `apartment \| house \| studio \| shared_room` |
| `bedrooms` | number | Exact number of bedrooms |
| `furnished` | boolean | Filter by furnished status |
| `max_occupants` | number | Filter by max occupants |

**Response:** Array of listing objects including photos.

---

#### `GET /api/listings/mine`

Return all listings owned by the authenticated landlord.

**Auth required:** Yes (landlord only)

**Response:** `403` if the user is not a landlord.

---

#### `GET /api/listings/:id`

Return a single listing with its photos.

**Auth required:** No

---

#### `POST /api/listings`

Create a new listing.

**Auth required:** Yes (landlord only)

**Content-Type:** `multipart/form-data`

**Form fields:**

| Field | Type | Required |
|-------|------|----------|
| `title` | string | Yes |
| `description` | string | Yes |
| `price` | number | Yes |
| `property_type` | string | Yes |
| `bedrooms` | number | Yes |
| `bathrooms` | number | No |
| `max_occupants` | number | No |
| `furnished` | boolean | No |
| `utilities_included` | boolean | No |
| `available_from` | date (ISO) | No |
| `location_lat` | number | No |
| `location_lng` | number | No |
| `photos` | file (repeat) | No — up to 5 |
| `photosUrls` | string (comma-separated URLs) | No — alternative to file upload |

---

#### `PUT /api/listings/:id`

Update an existing listing. Owner-only.

**Auth required:** Yes

**Content-Type:** `multipart/form-data` (same fields as POST, all optional)

`photos` JSON array body field replaces existing photo URLs if provided.

---

#### `DELETE /api/listings/:id`

Delete a listing. Owner-only.

**Auth required:** Yes

---

### Messages — `/api/messages`

#### `GET /api/messages`

Return all conversation threads for the authenticated user.

**Auth required:** Yes

**Query parameters:**

| Parameter | Description |
|-----------|-------------|
| `archived=true` | Return archived threads instead of inbox threads |

---

#### `GET /api/messages/:chatUserId`

Return the message history with a specific user.

**Auth required:** Yes

**Query parameters:**

| Parameter | Description |
|-----------|-------------|
| `team` | `"true"` — load the team thread with this user |
| `listing` | Listing ID — load the thread scoped to a listing |

Marks unread messages as read and emits `messages_read` to the sender via Socket.io.

---

#### `POST /api/messages`

Send a message.

**Auth required:** Yes

**Request body:**
```json
{
  "receiver_id": 7,
  "content": "Is the apartment still available?",
  "listing_id": 3,
  "as_team": false,
  "team_id": null
}
```

**Business rules:**
- Student → Landlord without `listing_id`: **403**.
- Student → Landlord `as_team: true`: sender must be the team leader; team size must not exceed `listing.max_occupants`.
- Student → Student: always allowed without a listing.
- On delivery, emits `new_message` to the recipient's user room via Socket.io.

---

#### `POST /api/messages/archive`

Archive a conversation thread.

**Auth required:** Yes

**Request body:**
```json
{
  "other_user_id": 7,
  "team_id": null,
  "listing_id": 3
}
```

---

#### `DELETE /api/messages/archive`

Unarchive a conversation thread.

**Auth required:** Yes (same body shape as archive)

---

### Students — `/api/students`

#### `GET /api/students`

Browse the student directory (excludes the authenticated user).

**Auth required:** Yes

**Query parameters:**

| Parameter | Default | Description |
|-----------|---------|-------------|
| `search` | — | Search across name, university, bio |
| `limit` | 20 | Results per page (max 80) |
| `offset` | 0 | Pagination offset |

---

#### `GET /api/students/:id`

Return a public student profile.

**Auth required:** Yes

---

### Teams — `/api/teams`

All team endpoints require JWT.

#### `GET /api/teams/mine`

Return the authenticated student's current team, or `{ team: null }` if not in a team
(or if the user is not a student).

---

#### `GET /api/teams/search?q=<query>`

Search students by name to invite. Query must be at least 2 characters.

---

#### `GET /api/teams/invitations`

Return pending invitations where the authenticated user is either the inviter or invitee.

---

#### `GET /api/teams/chat`

Return the internal group chat history for the authenticated user's team.

---

#### `GET /api/teams/landlord-convos`

Return distinct landlord/listing threads sent by the team.

---

#### `POST /api/teams/invite`

Invite a student to form/join a team via in-chat action.

**Prerequisite:** A prior message exchange must exist between the inviter and invitee.

**Request body:**
```json
{ "invitee_id": 12 }
```

---

#### `POST /api/teams/direct-invite`

Invite a student directly from the Team page (no prior messaging required).

**Request body:**
```json
{ "invitee_id": 12 }
```

---

#### `POST /api/teams/invitations/:invitationId/accept`

Accept a pending team invitation. Invitee only.

---

#### `POST /api/teams/invitations/:invitationId/decline`

Decline a pending team invitation. Invitee only.

---

#### `POST /api/teams/invitations/:invitationId/cancel`

Cancel a pending invitation. Inviter only.

---

#### `POST /api/teams/leave`

Leave the current team. If the user is the last member, the team is dissolved.

---

#### `DELETE /api/teams/members/:userId`

Remove a team member (not yourself). Team members only; may dissolve the team if
the removed member was the last remaining member.

---

#### `POST /api/teams/chat`

Post a message to the team's internal group chat.

**Request body:**
```json
{ "content": "Anyone free to view the apartment on Friday?" }
```

Emits `team_message` to all members in the `team:{id}` Socket.io room.

---

### Reports — `/api/reports`

#### `POST /api/reports`

Submit a report.

**Auth required:** Yes (any role)

**Request body:**
```json
{
  "reported_entity_type": "listing",
  "entity_id": 5,
  "reason": "This listing appears to be fraudulent."
}
```

`reported_entity_type` must be `listing`, `user`, or `message`.

---

#### `GET /api/reports`

Return all reports.

**Auth required:** Yes (admin only)

---

#### `PUT /api/reports/:id/status`

Update a report's status.

**Auth required:** Yes (admin only)

**Request body:**
```json
{ "status": "resolved" }
```

`status` must be one of: `pending`, `reviewed`, `resolved`, `dismissed`.

---

### System Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/` | No | Returns `{ message: "StudentConnect API is running" }` |
| `GET` | `/healthz` | No | Returns `{ status: "ok", uptime: <seconds> }`. Excluded from rate limiting and maintenance mode. |
| `GET` | `/uploads/*` | No | Serves locally stored upload files (development/fallback only). |

---

## Socket.io Events

| Event | Direction | Payload | Description |
|-------|-----------|---------|-------------|
| `new_message` | Server → Client | `{ message }` | Emitted to `user:{receiverId}` when a DM is sent |
| `messages_read` | Server → Client | `{ by_user_id, listing_id, team_id }` | Emitted to sender when recipient opens thread |
| `team_message` | Server → Client | `{ message }` | Emitted to `team:{teamId}` on team chat post |
| `user_online` | Server → Client | `{ userId }` | Broadcast when a user connects |
| `user_offline` | Server → Client | `{ userId }` | Broadcast when a user disconnects |
| `typing` | Client → Server | `{ to, isTyping, listing_id, team_id }` | Client sends; server relays to `user:{to}` |
| `typing` | Server → Client | `{ from, isTyping }` | Relayed typing status |
