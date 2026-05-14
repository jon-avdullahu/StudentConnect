<div align="center">

# StudentConnect

**A web platform connecting university students with affordable housing and compatible roommates.**

[![CI](https://github.com/jon-avdullahu/StudentConnect/actions/workflows/ci.yml/badge.svg)](https://github.com/jon-avdullahu/StudentConnect/actions/workflows/ci.yml)
[![Deploy](https://github.com/jon-avdullahu/StudentConnect/actions/workflows/deploy.yml/badge.svg)](https://github.com/jon-avdullahu/StudentConnect/actions/workflows/deploy.yml)
![Node](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/react-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/postgres-16-4169E1?logo=postgresql&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)

[**Live demo**](https://studentconnect-client.onrender.com) · [**API**](https://studentconnect-api.onrender.com) · [**Docs**](https://jon-avdullahu.github.io/StudentConnect)

</div>

---

## What it does

StudentConnect gives university students a dedicated space to find accommodation and
form roommate groups, while giving landlords a targeted audience for student-friendly
listings. It provides:

- **Structured housing listings** with search, filters, photos, and price ranges
- **Role-based accounts** for students, landlords, and administrators
- **Real-time messaging** via Socket.io between students and landlords, scoped to specific listings
- **Roommate team formation** — students form teams of up to **6 members** and can message landlords jointly as a team
- **Team group chat** — internal chat for team members separate from landlord threads
- **Content moderation** — any user can report listings, users, or messages; admins triage them in a dedicated dashboard
- **Email flows** — verification on registration and 6-digit password reset codes via SendGrid
- **Photo hosting** — listing photos stored on Cloudinary CDN in production
- **Bilingual UI** — English and Albanian

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19 · Vite 7 · React Router 7 · Tailwind CSS v4 · Socket.io-client · Custom i18n |
| Backend | Node.js · Express 4 · Socket.io · JWT · bcrypt · Multer · `express-rate-limit` |
| Database | PostgreSQL 16 · `pg` (raw SQL, no ORM) · JSONB for profile preferences |
| Email | SendGrid HTTP API (primary) · Nodemailer SMTP (fallback) · Ethereal (dev) |
| Storage | Cloudinary (production) · local disk fallback (development) |
| CI/CD | GitHub Actions — tests + lint + build on every PR; auto-deploy to Render on merge to `main` |
| Hosting | Render (managed Postgres · Node web service · static site) |
| Docs | Docusaurus 3 → GitHub Pages (auto-deployed on `docs/**` changes) |

## Architecture

```mermaid
flowchart LR
    subgraph "Client (Render Static Site)"
      RC[React 19 SPA]
    end

    subgraph "API (Render Web Service)"
      direction TB
      MW[CORS · JSON · Rate limit · Auth middleware]
      RT[Routes]
      CT[Controllers]
      MD[Models]
      SVC[Services\nupload · email · socket]
      MW --> RT --> CT --> MD
      CT --> SVC
    end

    subgraph "Data & Storage"
      DB[(PostgreSQL 16\n10 tables)]
      CLD[(Cloudinary CDN\nListing photos)]
      SG[SendGrid\nTransactional email]
    end

    RC -- "HTTPS REST /api/*" --> MW
    RC -- "WSS Socket.io" --> MW
    MD -- "Parameterised SQL" --> DB
    SVC -- "Upload API" --> CLD
    SVC -- "HTTP API" --> SG

    GH[GitHub] -- "Push to main" --> RND[Render auto-deploy]
    RND --> RC
    RND --> MW
```

The backend follows a strict MVC layering: routes attach middleware, controllers validate
inputs and orchestrate business logic, models own all SQL through parameterised queries.
See [`docs/docs/architecture-mvc.md`](./docs/docs/architecture-mvc.md) for the full breakdown.

## Quick start (local)

### Prerequisites
- Node.js ≥ 20
- PostgreSQL ≥ 14
- npm 9+

### 1. Clone & install
```bash
git clone https://github.com/jon-avdullahu/StudentConnect.git
cd StudentConnect
npm install
npm install --prefix server
npm install --prefix client
```

### 2. Database
```bash
createdb studentconnect
```
Schema is created automatically by `server/db.js` on first server boot — no manual SQL needed.

### 3. Environment
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env.local
# Edit server/.env: set DATABASE_URL and a strong JWT_SECRET
```
Generate a strong JWT secret:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 4. Run both servers
```bash
npm run dev
```
- API: http://localhost:5001
- Client: http://localhost:5173 (proxies `/api` to the API automatically)

### 5. (Optional) Create an admin
```bash
cd server
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=ChangeMeNow123 node scripts/seed-admin.js
```

## Testing

```bash
# Server tests (Jest + Supertest, requires Postgres)
cd server
TEST_DATABASE_URL=postgresql://localhost/studentconnect_test npm test

# Client lint
cd ../client
npm run lint
```

GitHub Actions runs all of the above on every PR — see [`.github/workflows/ci.yml`](./.github/workflows/ci.yml).

## Deployment

The repo includes a **Render Blueprint** (`render.yaml`) that provisions the full stack —
managed Postgres, the API web service, and the static client — in one click.

After connecting the repo to Render, every merge to `main` triggers an automatic redeploy.
Full step-by-step instructions including Cloudinary and SendGrid setup are in
[`docs/docs/deployment.md`](./docs/docs/deployment.md).

## API reference

Full reference across 7 route groups is in [`docs/docs/backend-implementation.md`](./docs/docs/backend-implementation.md). Selected highlights:

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | – | Register as student or landlord |
| `POST` | `/api/auth/login` | – | Returns JWT (7-day expiry) |
| `GET` | `/api/me` | ✓ | Current user's identity |
| `GET` | `/api/listings` | – | Public listings with filters |
| `POST` | `/api/listings` | ✓ landlord | Create listing (multipart, ≤ 5 photos) |
| `POST` | `/api/messages` | ✓ | Send a DM or team message to a landlord |
| `POST` | `/api/teams/invite` | ✓ student | Invite another student to a team (up to 6 members) |
| `POST` | `/api/teams/chat` | ✓ student | Post to the team's internal group chat |
| `POST` | `/api/reports` | ✓ | Report a listing, user, or message |
| `GET` | `/api/reports` | ✓ admin | List all reports |
| `GET` | `/healthz` | – | Server health check |

## Security

Full details in [`docs/docs/security.md`](./docs/docs/security.md). Highlights:

- **Password hashing** — bcrypt, cost factor 10
- **Sessions** — stateless JWT (HS256), 7-day expiry
- **RBAC** — `student` / `landlord` / `admin` enforced at the controller layer
- **Ownership checks** — every mutating endpoint verifies the requester owns the resource
- **SQL injection** — parameterised queries throughout; no string interpolation
- **Rate limiting** — 400 req / 15 min / IP across all `/api/*` routes
- **File uploads** — MIME allowlist (JPEG/PNG/WebP) + 5 MB per-file cap + Cloudinary isolation
- **Anti-enumeration** — identical generic responses on forgot-password and resend-verification
- **Socket.io** — JWT verified on handshake; unauthenticated connections rejected

## Project structure

```
StudentConnect/
├── client/                     # React 19 + Vite SPA
│   ├── src/
│   │   ├── pages/              # 13 route-level pages
│   │   ├── components/         # Navbar, ListingCard, ReportModal
│   │   ├── context/            # TeamContext, LocaleContext
│   │   ├── services/socket.js  # Socket.io-client singleton
│   │   ├── i18n/locales.js     # EN / SQ translation strings
│   │   └── api.js              # Centralised HTTP helpers
│   └── .env.example
├── server/                     # Express API + Socket.io
│   ├── app.js                  # createApp() — used by tests + server.js
│   ├── server.js               # Entry point (initDb + Socket.io + listen)
│   ├── db.js                   # pg.Pool + initDb() schema management
│   ├── routes/                 # 7 route files
│   ├── controllers/            # 7 controllers
│   ├── models/                 # Raw SQL data access (no ORM)
│   ├── middleware/auth.js      # JWT verification
│   ├── services/
│   │   ├── uploadService.js    # Multer + Cloudinary / disk
│   │   ├── emailService.js     # SendGrid / SMTP / Ethereal
│   │   └── socketService.js    # Socket.io rooms + event helpers
│   ├── scripts/seed-admin.js   # Admin account bootstrap
│   ├── __tests__/              # Jest + Supertest integration tests
│   └── .env.example
├── docs/                       # Docusaurus 3 documentation site
├── .github/
│   ├── workflows/ci.yml        # PR pipeline (tests + lint + build)
│   ├── workflows/deploy.yml    # Auto-deploy on merge to main
│   └── workflows/docs.yml      # Docs → GitHub Pages
└── render.yaml                 # Render Blueprint (DB + API + client)
```

## Team — ShieldSec

| Member | Role |
|---|---|
| Art Krasniqi | Project Manager |
| **Jon Avdullahu** | **Backend Developer & Incident Response Lead** |
| Mert Sylqiq | UI/UX Designer |
| Nol Ahmedi | QA & Documentation |
| Taulant Parduzi | Full-Stack Developer |

## License

MIT — see [`LICENSE`](./LICENSE).
