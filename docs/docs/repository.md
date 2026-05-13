---
id: repository
title: Code Repository
sidebar_position: 10
---

# Code Repository

## GitHub

**[https://github.com/jon-avdullahu/StudentConnect](https://github.com/jon-avdullahu/StudentConnect)**

The repository contains the full source code for the StudentConnect platform, including:

- `/client` — Vite + React 19 frontend
- `/server` — Node.js + Express backend
- `/docs` — This Docusaurus documentation site
- `.github/workflows/` — GitHub Actions CI and deploy pipelines
- `render.yaml` — Render Blueprint (infrastructure-as-code for one-click deployment)

## Branches

| Branch | Purpose |
|---|---|
| `main` | Production branch — auto-deploys to Render on merge |
| `gh-pages` | Built Docusaurus site — auto-deployed by the docs workflow |

## CI Status

[![CI](https://github.com/jon-avdullahu/StudentConnect/actions/workflows/ci.yml/badge.svg)](https://github.com/jon-avdullahu/StudentConnect/actions/workflows/ci.yml)
[![Deploy](https://github.com/jon-avdullahu/StudentConnect/actions/workflows/deploy.yml/badge.svg)](https://github.com/jon-avdullahu/StudentConnect/actions/workflows/deploy.yml)

## Live URLs

| Service | URL |
|---|---|
| Client (React app) | https://studentconnect-client.onrender.com |
| API | https://studentconnect-api.onrender.com |
| Docs | https://jon-avdullahu.github.io/StudentConnect |
