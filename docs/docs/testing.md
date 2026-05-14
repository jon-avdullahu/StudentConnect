---
id: testing
title: Testing
sidebar_position: 7
---

# Testing

## Testing Approach

StudentConnect uses a **server-side integration testing** strategy backed by
**Jest** and **Supertest**. Tests run against a dedicated test PostgreSQL database
(`TEST_DATABASE_URL`) and are executed via the `npm test` script in `server/`.

The philosophy:
- Test **behaviour** through the HTTP API rather than individual model functions, so
  tests remain meaningful even when the SQL is refactored.
- Each test suite is **self-contained**: data is set up and torn down within the suite
  using a shared setup/teardown helper (`server/__tests__/setup.js`).
- The email service skips sending in `NODE_ENV=test` to avoid external side effects.
- Rate limiting is disabled in `NODE_ENV=test` so tests can hit endpoints freely.

---

## Unit Testing

There are no isolated unit tests for model functions or utilities at this time.
Business logic is validated through integration tests that exercise the full HTTP stack,
which provides high confidence at the route and controller layer.

---

## Integration Testing

All integration tests live in `server/__tests__/`.

### Test Infrastructure

| File | Role |
|------|------|
| `server/__tests__/setup.js` | `beforeAll` / `afterAll` hooks; initialises test DB schema (`initDb()`); creates shared test users via `POST /api/auth/register`; exports helper tokens and IDs |
| `server/jest.config.js` | Jest configuration; sets `testEnvironment: 'node'`; maps `TEST_DATABASE_URL` |

### Test Suites

#### Auth — `auth.test.js`

| Test | What is verified |
|------|-----------------|
| Register with valid data | Returns `201`, JWT, and `emailVerificationRequired: true` |
| Register duplicate email | Returns `409` |
| Register missing fields | Returns `400` |
| Login with unverified email | Returns `403` with `emailVerificationRequired` flag |
| Login after manual verification | Returns `200` with token |
| Login wrong password | Returns `401` |
| Forgot password — valid email | Returns `200` (generic, anti-enumeration) |
| Forgot password — unknown email | Returns `200` (same generic response) |
| Reset password — correct code | Returns `200`; new password accepted on next login |
| Reset password — expired code | Returns `400` |
| Resend verification | Returns `200` (generic) |

#### Listings — `listings.test.js`

| Test | What is verified |
|------|-----------------|
| GET `/api/listings` (unauthenticated) | Returns `200` with array of active listings |
| GET with `search` filter | Returns only matching listings |
| GET with `max_price` filter | Excludes listings above threshold |
| GET with `property_type` filter | Returns only matching type |
| POST by landlord | Returns `201` with created listing |
| POST by student | Returns `403` |
| POST unauthenticated | Returns `401` |
| PUT — owner updates listing | Returns `200` with updated fields |
| PUT — non-owner | Returns `403` |
| DELETE — owner | Returns `200`; listing no longer appears in GET |
| DELETE — non-owner | Returns `403` |
| GET `/api/listings/mine` — landlord | Returns `200` with landlord's listings |
| GET `/api/listings/mine` — student | Returns `403` |

#### Messages — `messages.test.js`

| Test | What is verified |
|------|-----------------|
| Student messages landlord with listing | Returns `201`; message stored |
| Student messages landlord without listing | Returns `403` |
| Student messages student | Returns `201` |
| Landlord messages student | Returns `201` |
| GET conversations — returns threads | Returns `200` with conversation array |
| GET thread with specific user | Returns `200` with message history |
| Archive conversation | Returns `200`; thread moves to archived |
| Unarchive conversation | Returns `200`; thread returns to inbox |

#### Teams — `teams.test.js`

| Test | What is verified |
|------|-----------------|
| GET `/api/teams/mine` — student not in team | Returns `{ team: null }` |
| Invite student (in-chat invite) | Returns `201`; invitation created |
| Invite student (direct invite) | Returns `201` |
| Accept invitation | Returns `200`; both users share team |
| Decline invitation | Returns `200`; invitation status = `declined` |
| Cancel invitation | Returns `200`; invitation status = `cancelled` |
| Invite to full team (6 members) | Returns `400` |
| POST team chat message | Returns `201`; retrievable via GET chat |
| Leave team (last member) | Returns `200`; team dissolved |
| Remove team member | Returns `200`; member no longer in team |
| Non-student calls `/api/teams/mine` | Returns `{ team: null }` |

#### Profile — `profile.test.js`

| Test | What is verified |
|------|-----------------|
| GET `/api/me/profile` | Returns current user profile |
| PATCH full name | Returns `200`; updated value reflected |
| PATCH bio (student) | Returns `200` |
| PATCH preferences (student) | Returns `200`; preferences stored as JSONB |
| PATCH bio (landlord) | Returns `400` or field ignored |

#### Reports — `reports.test.js`

| Test | What is verified |
|------|-----------------|
| POST report (any authenticated user) | Returns `201` |
| POST report unauthenticated | Returns `401` |
| GET reports as admin | Returns `200` with report array |
| GET reports as student | Returns `403` |
| PUT status update as admin | Returns `200`; status updated |
| PUT status update as non-admin | Returns `403` |
| Invalid status value | Returns `400` |

---

## E2E Testing

End-to-end testing is covered by a **manual walkthrough script** documented in the
[E2E Walkthrough](e2e-walkthrough) page. It covers the full user journey for each role
(student, landlord, admin) in a live or staging environment.

Automated browser-level E2E (e.g., Playwright or Cypress) is not yet implemented.
The manual script serves as the acceptance test before each production deployment.

---

## Running Tests

### Prerequisites

1. A separate PostgreSQL database for testing (set `TEST_DATABASE_URL` in `server/.env`).
2. Node 20+ installed.

### Commands

```bash
# Run all server integration tests
cd server
npm test

# Run a specific test file
npx jest auth.test.js

# Run with verbose output
npx jest --verbose
```

### CI

Tests run automatically on every push and pull request via the `ci.yml` GitHub Actions
workflow:

```yaml
# Excerpt from .github/workflows/ci.yml
- name: Run server tests
  run: npm test
  env:
    NODE_ENV: test
    TEST_DATABASE_URL: ${{ secrets.TEST_DATABASE_URL }}
    JWT_SECRET: test-secret
```

The workflow also runs `npm run lint` and `npm run build` in `client/` to catch
frontend regressions.
