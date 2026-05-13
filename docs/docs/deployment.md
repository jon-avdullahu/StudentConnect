---
id: deployment
title: Deployment
sidebar_position: 9
---

# Deployment

StudentConnect deploys to **Render** as three coupled services defined in `render.yaml`:

| Service | Type | Purpose |
|---|---|---|
| `studentconnect-db` | PostgreSQL (managed) | Primary data store |
| `studentconnect-api` | Web service (Node.js) | Express REST API |
| `studentconnect-client` | Static site | Vite-built React SPA |

---

## First-time Setup (≈ 15 minutes)

### 1. Push the repo to GitHub

```bash
git add .
git commit -m "initial deploy"
git push origin main
```

### 2. Create a Render account

Sign up at [render.com](https://render.com) using your GitHub account. The free tier is sufficient for a demo (services sleep after 15 min of inactivity).

### 3. Connect the Blueprint

1. In the Render dashboard click **New + → Blueprint**
2. Select your `StudentConnect` GitHub repository
3. Render reads `render.yaml` and previews three resources → **Approve**
4. First build takes 3–5 minutes

### 4. Set environment variables

After the first deploy you will have two URLs:

- API: `https://studentconnect-api.onrender.com`
- Client: `https://studentconnect-client.onrender.com`

Set these in the Render dashboard under **Environment** for each service:

| Service | Variable | Value |
|---|---|---|
| `studentconnect-api` | `CORS_ORIGIN` | `https://studentconnect-client.onrender.com` |
| `studentconnect-api` | `JWT_SECRET` | A long random string (see below) |
| `studentconnect-api` | `CLIENT_URL` | `https://studentconnect-client.onrender.com` |
| `studentconnect-api` | `SMTP_HOST` | Your SMTP provider (e.g. `smtp.sendgrid.net`) |
| `studentconnect-api` | `SMTP_PORT` | `587` |
| `studentconnect-api` | `SMTP_USER` | `apikey` (SendGrid) or your SMTP username |
| `studentconnect-api` | `SMTP_PASS` | Your SMTP password / API key |
| `studentconnect-api` | `SMTP_FROM` | `"StudentConnect" <noreply@yourdomain.com>` |
| `studentconnect-client` | `VITE_API_URL` | `https://studentconnect-api.onrender.com` |

Generate a strong JWT secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Trigger a manual redeploy on each service after saving the env vars.

### 5. Bootstrap an admin user

Open the Render shell on `studentconnect-api` and run:

```bash
ADMIN_EMAIL=admin@studentconnect.app ADMIN_PASSWORD=ChangeMeNow123 node scripts/seed-admin.js
```

---

## Continuous Deployment

After first-time setup, every merge to `main` automatically deploys:

```
PR opened
    │
    ├──► GitHub Actions CI (lint + tests + build)
    │         │
    │    ✅ pass ──► merge to main ──► Render auto-deploy ──► live
    │         │
    │    ❌ fail ──► merge blocked
```

### What CI checks on every PR

`.github/workflows/ci.yml` runs two parallel jobs:

- **Server** — spins up Postgres 16 in a service container, runs the full Jest + Supertest suite
- **Client** — runs `eslint .` and `vite build`

---

## Local Development

```bash
# Clone and install
git clone https://github.com/jon-avdullahu/StudentConnect.git
cd StudentConnect
npm install
npm install --prefix server
npm install --prefix client

# Set up Postgres
createdb studentconnect
cp server/.env.example server/.env
# Edit server/.env: set DATABASE_URL and JWT_SECRET

# Run both servers together
npm run dev
```

- API: `http://localhost:5001`
- Client: `http://localhost:5173` (Vite proxies `/api` to the API automatically)

Schema is created automatically on first server boot — no manual SQL needed.

---

## Known Limitation — Ephemeral File Storage

Render's free plan uses an **ephemeral filesystem**: photos uploaded to `server/uploads/` are wiped on every restart. For production, swap multer's disk storage for object storage:

- **Cloudinary** — generous free tier, drop-in for image uploads
- **AWS S3 / Backblaze B2 / Cloudflare R2** — cheap S3-compatible stores

The change is isolated to the multer storage engine in `server/routes/listings.js`.

---

## Rollbacks

Render keeps a deploy history per service. To roll back:

1. Open the service in the Render dashboard
2. **Events → Deploys → Rollback** on the previous successful deploy

For database safety, periodically dump data:

```bash
pg_dump $DATABASE_URL > backup-$(date +%F).sql
```
