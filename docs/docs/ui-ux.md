---
id: ui-ux
title: UI / UX
sidebar_position: 6
---

# UI / UX

## Design Principles

- **Mobile-first** — layouts adapt from 375 px upward; the message thread collapses to full-width on small screens
- **Skeleton loaders** on every data-fetching state — no blank content flashes
- **Inline error messages** — form errors appear immediately adjacent to the relevant field
- **Confirmation on destructive actions** — "Leave Team", "Remove Member", and "Delete Listing" require an explicit confirm dialog
- **System color scheme** — the UI respects `prefers-color-scheme` (light / dark)
- **Bilingual** — every string is keyed through a locale context; switching between English and Albanian requires one click and persists across reloads

---

## Key Screens

### Home — Listing Feed

```
┌─────────────────────────────────────────────────────┐
│  Navbar: [Logo]  [Roommates] [Messages] [Settings]  │
├─────────────────────────────────────────────────────┤
│  🔍 Search listings...   [Min €] [Max €]  [Search]  │
│  Type [▾]  Beds [▾]  Furnished [▾]  Occupants [▾]  │
├──────────────┬──────────────┬───────────────────────┤
│ ListingCard  │ ListingCard  │  ListingCard           │
│ Photo        │ Photo        │  Photo                 │
│ Title        │ Title        │  Title                 │
│ €/month      │ €/month      │  €/month               │
│ University   │ University   │  University            │
│ [Message]    │ [Message]    │  [Message]             │
└──────────────┴──────────────┴───────────────────────┘
```

- Card grid (1 col mobile, 2 col tablet, 3 col desktop)
- Each card links to the full listing detail
- All filters update results on form submit
- Skeleton cards animate while data loads

---

### Listing Detail

```
┌────────────────────────────────────────────────────┐
│  ← Back to listings                                │
│                                                    │
│  [Photo 1]  [Photo 2]  [Photo 3]   (gallery)       │
│                                                    │
│  Title                              €1,200 / month │
│  📍 Location description                           │
│  ─────────────────────────────────────────────     │
│  🛏 2 beds  🛁 1 bath  👥 Max 4 occupants          │
│  ✅ Furnished   ✅ Utilities included              │
│  📅 Available from 1 Sep 2026                      │
│  ─────────────────────────────────────────────     │
│  Full description text                             │
│  ─────────────────────────────────────────────     │
│  [Message Landlord]  [Message as Team]  [Report]   │
└────────────────────────────────────────────────────┘
```

"Message as Team" is shown only to students who are the team leader and whose team size
does not exceed the listing's `max_occupants`.

---

### Authentication — Login

```
┌──────────────────────────────────┐
│        🎓  StudentConnect        │
│         Welcome back             │
│                                  │
│  Email ________________________  │
│  Password ____________________   │
│         Forgot password? →        │
│                                  │
│  [        Sign In        ]       │
│                                  │
│  No account? [Join now]          │
└──────────────────────────────────┘
```

Error states:
- Wrong credentials → red inline banner
- Unverified email → amber banner + "Resend verification email" link

---

### Authentication — Register (Two-Step)

```
Step 1: Role Selection             Step 2: Fill Details
┌──────────────────────────┐       ┌──────────────────────────┐
│  I am a…                 │       │  Create your account     │
│                          │  →→→  │                          │
│  [ 🎓 Student   ]        │       │  Full name _____________  │
│  [ 🏠 Landlord  ]        │       │  Email _________________  │
│                          │       │  Password ______________  │
│                          │       │  [     Register      ]   │
└──────────────────────────┘       └──────────────────────────┘
```

---

### Authentication — Forgot Password (Step 1 → Step 2)

```
Step 1                              Step 2
┌──────────────────────────┐       ┌──────────────────────────┐
│  🔑  Forgot password?    │       │  Enter reset code        │
│  Enter your email        │  →→→  │  Sent to you@email.com   │
│                          │       │                          │
│  Email ________________  │       │  Code  [ 1 2 3 4 5 6 ]  │
│  [  Send reset code  ]   │       │  New password __________  │
│                          │       │  Confirm _______________  │
│  Remember it? [Sign in]  │       │  [   Reset password   ]  │
└──────────────────────────┘       └──────────────────────────┘
```

---

### Messages — Inbox

```
┌──────────────────────┬──────────────────────────────────────┐
│  CONVERSATIONS       │  🟢 Alice Johnson                    │
│  [Inbox] [Archived]  │  About listing: Cozy Studio Apt      │
│  ─────────────────   │  ─────────────────────────────────── │
│  🟢 Alice Johnson ●  │                    Hi! Is this still │
│  Hey, is it still…   │                    available? ✓✓     │
│                      │  Yes, come visit                     │
│  Bob Smith           │  anytime!                            │
│  Sounds great, I'll… │  ─────────────────────────────────── │
│                      │  Alice is typing…                    │
│  👥 Team — Apt #3    │  ─────────────────────────────────── │
│  We'd like to view…  │  [  Type a message...       ] [Send] │
└──────────────────────┴──────────────────────────────────────┘
```

Features:
- **Green dot** (🟢) — online presence indicator
- **Bold** — unread conversations
- **Typing indicator** — "Alice is typing…" banner
- **Read receipts** — `✓` sent, `✓✓` read
- **Team threads** — labelled with 👥 in the conversation list

---

### Messages — Team Invitation Card

```
┌─────────────────────────────────────────────────┐
│  🟢 Bob Smith                                   │
│  ─────────────────────────────────────────────  │
│       ┌─────────────────────────────────┐       │
│       │  🤝 Team Invitation             │       │
│       │  Bob wants to be your roommate  │       │
│       │  [  Join Team  ]  [  Decline  ] │       │
│       └─────────────────────────────────┘       │
│  ─────────────────────────────────────────────  │
│  [Invite to Team]                               │
│  You are in a team (3 / 6 members)              │
│  [🚪 Leave Team]                               │
│  ─────────────────────────────────────────────  │
│  [ Type a message...                 ] [Send]   │
└─────────────────────────────────────────────────┘
```

The team capacity pill shows the current size out of the **6-member maximum**.

---

### My Team Page

```
┌──────────────────────────────────────────────────────┐
│  My Team                                             │
│  ────────────────────────────────────────────────    │
│  Members (3 / 6)                                     │
│  👑 Ana Berisha  (leader) ● online                   │
│     Blerim Krasniqi       ● online     [Remove]      │
│     Sara Gashi            ○ offline    [Remove]      │
│  [🚪 Leave Team]                                    │
│  ────────────────────────────────────────────────    │
│  Pending Invitations                                 │
│  → Invited: Driton Morina   [Cancel]                 │
│  ← From: Lira Haliti        [Accept] [Decline]       │
│  ────────────────────────────────────────────────    │
│  Find Students     🔍 Search by name...              │
│  👤 Driton Morina  UP  [Invite]                      │
│  👤 Lira Haliti    UP  [Invite]                      │
│  ────────────────────────────────────────────────    │
│  Team Chat                                           │
│  Ana: Anyone free Friday for viewing?                │
│  Blerim: Yes, after 3pm works 👍                     │
│  [ Type a message...                    ] [Send]     │
│  ────────────────────────────────────────────────    │
│  Landlord Conversations                              │
│  🏠 Cozy Studio Apt — Mrs Hoxha  [Open →]           │
│  🏠 2BR Near Campus — Mr Sejdiu  [Open →]           │
└──────────────────────────────────────────────────────┘
```

---

### Roommate Directory

```
┌──────────────────────────────────────────────┐
│  Find Roommates                              │
│  🔍 Search by name, university, bio...       │
├──────────────┬────────────────────────────── │
│  StudentCard │  StudentCard                  │
│  👤 Avatar   │  👤 Avatar                    │
│  Name        │  Name                         │
│  University  │  University                   │
│  Bio excerpt │  Bio excerpt                  │
│  [Message]   │  [Message]                    │
└──────────────┴────────────────────────────── ┘
│              [Load more]                     │
└──────────────────────────────────────────────┘
```

---

### Profile Settings

```
┌──────────────────────────────────────┐
│  Profile Settings                    │
│                                      │
│  Full name  _______________________  │
│  University _______________________  │
│  Phone      _______________________  │
│                                      │
│  (Students only)                     │
│  Bio        _______________________  │
│             _______________________  │
│                                      │
│  Living preferences                  │
│  Hobbies    [reading] [cycling] [+]  │
│  Interests  [tech] [sustainability]  │
│  Note       _______________________  │
│                                      │
│  [        Save changes        ]      │
└──────────────────────────────────────┘
```

---

### Landlord — Create / Edit Listing

```
┌──────────────────────────────────────────────┐
│  Create Listing                              │
│  ──────────────────────────────────────────  │
│  Title       ____________________________    │
│  Description ____________________________    │
│              ____________________________    │
│  Price (€/month) _______________________     │
│  Type    [Apartment ▾]  Beds [2 ▾]           │
│  Bathrooms [1 ▾]  Max occupants [4 ▾]       │
│  ☐ Furnished   ☐ Utilities included          │
│  Available from [  2026-09-01  ]             │
│  ──────────────────────────────────────────  │
│  Photos (up to 5)                            │
│  [+ Add photo]  [img1.jpg ✕]  [img2.jpg ✕]  │
│  ──────────────────────────────────────────  │
│  [        Publish Listing        ]           │
└──────────────────────────────────────────────┘
```

---

### Admin Reports Dashboard

```
┌─────────────────────────────────────────────────────┐
│  Reports Dashboard                                  │
│  Filter: [All ▾]  [Pending ▾]                      │
├────┬────────────┬──────────┬────────────┬───────────┤
│ ID │ Type       │ Reason   │ Status     │ Actions   │
├────┼────────────┼──────────┼────────────┼───────────┤
│ 1  │ listing    │ Fake ad  │ ● pending  │ [Update ▾]│
│ 2  │ user       │ Spam     │ ● reviewed │ [Update ▾]│
│ 3  │ message    │ Harass.  │ ● resolved │ [Update ▾]│
└────┴────────────┴──────────┴────────────┴───────────┘
```

Status dropdown options: `pending`, `reviewed`, `resolved`, `dismissed`.

---

## Screenshots

> Place production screenshots in `docs/screenshots/` and they will appear here.
> Suggested captures:

| Screen | Filename |
|--------|----------|
| Home feed with listings | `docs/screenshots/home.png` |
| Listing detail page | `docs/screenshots/listing-detail.png` |
| Messages with typing indicator | `docs/screenshots/messages-typing.png` |
| Team invitation card in chat | `docs/screenshots/messages-team-invite.png` |
| My Team page (members + chat) | `docs/screenshots/team.png` |
| Forgot password flow | `docs/screenshots/forgot-password.png` |
| Profile settings | `docs/screenshots/settings.png` |
| Admin reports dashboard | `docs/screenshots/admin-reports.png` |
