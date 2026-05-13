---
id: project-plan
title: Project Overview
sidebar_position: 1
---

# Project Overview

## Brief Description

StudentConnect is a full-stack web platform that connects university students in Prishtina with landlords offering affordable housing, and helps students find compatible roommates. It replaces the fragmented, informal workflow (Facebook groups, WhatsApp chains, word-of-mouth) with a structured, in-platform experience that covers discovery, communication, and team formation — all in one place.

## Problem It Solves

University students in Prishtina face three recurring pain points when searching for housing:

1. **No centralized listing platform** — apartments are scattered across social media groups with no search, no filtering, and no price transparency.
2. **No structured landlord contact** — students message landlords individually through personal channels with no history or context.
3. **No roommate coordination tool** — students who want to share a flat must self-organize across different apps before approaching a landlord, leading to miscommunication and missed opportunities.

StudentConnect solves all three in a single application.

## Target Users

| Role | Who they are | What they need |
|---|---|---|
| **Student** | University student looking for housing or a roommate | Browse listings, message landlords, form a 2-person team, find compatible roommates |
| **Landlord** | Property owner renting to students | Publish listings with photos, receive and reply to student inquiries |
| **Admin** | Platform moderator | Review and resolve user-submitted reports on listings, users, or messages |

## Main Features

### For Students
- Browse and search housing listings with price and keyword filters
- Message landlords directly, scoped to a specific listing
- Form a 2-person **roommate team** via in-app invitation
- Send joint team messages to landlords (both names shown)
- Discover and contact other students via the roommate directory
- Customize public profile (bio, university, living preferences)

### For Landlords
- Publish housing listings with title, description, price, location, and up to 5 photos
- Receive and reply to messages from individual students or roommate teams
- Edit or delete their own listings

### For Admins
- View all user-submitted reports in a dashboard
- Update report status (`pending` → `reviewed` → `resolved` / `dismissed`)

### Platform-wide
- **Email verification** — accounts must verify their email before logging in
- **Password reset** — 6-digit code sent by email, 15-minute expiry
- **Real-time messaging** — Socket.io-powered instant message delivery
- **Presence indicators** — green dot shows which contacts are currently online
- **Typing indicators** — "X is typing…" shown live in the thread header
- **Read receipts** — `✓` (sent) / `✓✓` (read) on every message
- **Bilingual UI** — full English and Albanian (Shqip) support (~160 translation keys)
- **Content moderation** — any user can report listings, users, or messages

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Vite + React 19, React Router 7, Tailwind CSS v4 |
| Backend | Node.js, Express 4, MVC pattern |
| Real-time | Socket.io |
| Database | PostgreSQL 16 |
| Auth | JWT (HS256, 7-day expiry), bcrypt (cost 10) |
| Email | Nodemailer (Ethereal in dev, SMTP in prod) |
| File uploads | Multer (disk storage, max 5 × 5 MB) |
| CI | GitHub Actions (lint + tests + build on every PR) |
| Hosting | Render (managed Postgres + Node API + static React site) |
| Docs | Docusaurus → GitHub Pages |
