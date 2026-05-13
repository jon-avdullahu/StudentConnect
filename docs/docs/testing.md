---
id: testing
title: Testing
sidebar_position: 7
---

# Testing

## Testing Approach

StudentConnect uses a layered testing strategy:

| Layer | Tool | Scope |
|---|---|---|
| Unit / Integration | Jest + Supertest | Server-side API route testing against a real test database |
| Lint | ESLint | Client and server code style checks on every PR |
| Build verification | Vite build | Ensures the production bundle compiles without errors |
| End-to-end | Manual walkthrough | Full user journey across all three roles |

All automated tests run in GitHub Actions on every pull request. A failing test or lint error blocks the merge.

---

## Unit Testing

The server has no pure unit tests for individual model functions in isolation — business logic is thin and lives in controllers. Model methods are effectively covered through the integration tests below.

---

## Integration Testing

Integration tests are located in `server/__tests__/` and use **Jest** as the test runner and **Supertest** to make real HTTP requests against the Express app connected to a dedicated test database (`TEST_DATABASE_URL`).

### Test setup

`setup.js` runs `initDb()` before each test file, ensuring the schema is fresh and migrations are applied. Each test uses unique email addresses (via `uniqueEmail()`) to avoid state leakage between tests.

### Auth API tests (`auth.test.js`)

| Test | Expected result |
|---|---|
| `POST /api/auth/register` — missing fields | 400 + error message matching `/required/i` |
| `POST /api/auth/register` — invalid email format | 400 + error matching `/email/i` |
| `POST /api/auth/register` — password shorter than 6 chars | 400 + error matching `/password/i` |
| `POST /api/auth/register` — valid payload | 201 + `{ token, user }` in response body |
| `POST /api/auth/register` — duplicate email | 409 conflict |
| `POST /api/auth/login` — wrong password | 401 |
| `POST /api/auth/login` — valid credentials (test env skips email verification) | 200 + JWT token |
| Protected route — no token | 401 |
| Protected route — valid token | 200 |

### Listings API tests (`listings.test.js`)

| Test | Expected result |
|---|---|
| `GET /api/listings` — public | 200 + array |
| `GET /api/listings` — with `?search`, `?min_price`, `?max_price` | 200 + array (no error) |
| `GET /api/listings/:id` — invalid id | 400 |
| `GET /api/listings/:id` — non-existent id | 404 |
| `POST /api/listings` — unauthenticated | 401 |
| `POST /api/listings` — authenticated as student (wrong role) | 403 |
| `POST /api/listings` — authenticated as landlord, valid payload | 201 + listing object |
| `PUT /api/listings/:id` — another landlord's listing | 403 |
| `DELETE /api/listings/:id` — owner | 200 |

### Health test (`health.test.js`)

| Test | Expected result |
|---|---|
| `GET /healthz` | 200 `{ status: 'ok' }` |

### Running the tests

```bash
cd server
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/studentconnect_test npm test
```

To run with coverage:

```bash
npm test -- --coverage
```

---

## E2E Testing

Full end-to-end testing is documented in the **[E2E Walkthrough](./e2e-walkthrough)** page. It covers all 23 features in linear order across three browser sessions (Student 1, Student 2, Landlord) and includes:

- Registration and email verification
- Login, wrong credentials, unverified account
- Password reset (valid code, wrong code, expired code)
- Listing creation, editing, search, and filtering
- Student-to-landlord messaging
- Real-time read receipts, presence, and typing indicators
- Roommate team invitation, acceptance, joint messaging, and leave
- Student directory, public profiles, profile settings
- Reporting and admin dashboard
- Language switching and logout

### Automated E2E

No automated browser tests (Playwright / Cypress) are implemented yet. The manual walkthrough covers the same surface. Automated E2E is noted as a future improvement.

---

## CI Pipeline

Every pull request triggers the following GitHub Actions jobs in parallel:

```
PR opened
    │
    ├──► [Server job]
    │      npm ci
    │      Spin up Postgres 16 (service container)
    │      npm test (Jest + Supertest)
    │
    └──► [Client job]
           npm ci
           eslint .
           vite build
```

Both jobs must pass before the PR can be merged. See `.github/workflows/ci.yml` for the full configuration.
