---
id: project-plan
title: Project Overview
sidebar_position: 1
---

# Project Overview

## Brief Description

**StudentConnect** is a full-stack web platform designed to connect university students with landlords
offering student accommodation, and to help students find compatible roommates. The platform provides
a centralised space for listing, discovering, and contacting rental properties — along with a social
layer that lets students form teams, communicate in real time, and approach landlords together.

---

## Problem the Project Solves

Finding student housing in a new city is fragmented and stressful. Students scroll through generic
property sites not targeted to their needs, negotiate individually even when they are looking for
shared accommodation, and have no structured way to coordinate with potential roommates before
approaching a landlord.

On the landlord side, there is no focused marketplace to reach student tenants — listings compete
with non-student ads and attract unqualified enquiries.

StudentConnect solves both sides of this problem:

- **Students** get a verified, student-only browsing experience with roommate matching and team
  messaging built in.
- **Landlords** get a targeted audience, structured enquiries, and a clear indication of how many
  students are interested in a property at once.

---

## Target Users

| Role | Description |
|------|-------------|
| **Student** | A registered university student looking for housing and/or roommates. Can browse listings, send messages, form teams, and manage a public profile. |
| **Landlord** | A property owner or manager. Can create and manage listings and receive enquiries from individual students or teams. |
| **Admin** | Platform moderator. Can view and action reports submitted against listings, users, or messages. |

---

## Main Features

### Authentication & Accounts
- Email/password registration with role selection (student or landlord)
- Email verification required before first login
- Forgot password via 6-digit code (15-minute expiry)
- JWT-based session (7-day token) stored in the browser

### Listings
- Landlords create property listings with photos (up to 5), price, type, bedrooms, bathrooms,
  furnished status, utilities included, maximum occupants, and availability date
- Students browse all active listings with filters: keyword search, price range, property type,
  bedrooms, furnished status, and maximum occupants
- Listing detail page includes a photo gallery, full description, and direct contact options

### Messaging
- Real-time one-to-one messaging between any two authenticated users, powered by Socket.io
- Students can message a landlord **individually** or **as a team** (team messaging requires
  the student to be the team leader and the team size must not exceed the listing's max-occupants)
- Students can message other students freely (no listing required)
- Typing indicators, online presence, and read receipts
- Conversations can be archived per user

### Roommate Teams
- Students can form a team of up to **6 members**
- Invite flow via in-chat or direct invite (no prior message required)
- Team internal group chat separate from landlord threads
- Landlord-facing team conversations aggregated in a "Landlord Convos" view
- Team leader is the member with the earliest join date

### Profiles
- Students have a public profile with bio, university, phone, and structured preferences
  (hobbies, interests, roommate note — all optional)
- All roles can update full name, university, and phone

### Reports & Moderation
- Any authenticated user can report a listing, user, or message
- Admins review reports and update their status: `pending → reviewed → resolved / dismissed`

### Platform Reliability
- Rate limiting: 400 requests per 15-minute window per IP
- Maintenance mode: returns HTTP 503 on all API routes while keeping `/healthz` reachable
- Health check endpoint at `GET /healthz`
- Bilingual interface (English / Albanian) — language persists across sessions
