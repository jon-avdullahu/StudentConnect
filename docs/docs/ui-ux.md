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
- **Confirmation on destructive actions** — "Leave Team" and "Delete Listing" require an explicit confirm dialog
- **System color scheme** — the UI respects `prefers-color-scheme` (light/dark)
- **Bilingual** — every string is keyed through a locale context; switching language requires one click and persists across reloads

---

## Key Screens

### Home — Listing Feed

```
┌─────────────────────────────────────────────────────┐
│  Navbar: [Logo]  [Roommates] [Messages] [Settings]  │
├─────────────────────────────────────────────────────┤
│  🔍 Search listings...   [Min €] [Max €]  [Search]  │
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
- Search and price filter update results on form submit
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
│  Full description text                             │
│  ─────────────────────────────────────────────     │
│  [Message Landlord]    [Report Listing]            │
└────────────────────────────────────────────────────┘
```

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

### Messages

```
┌──────────────────────┬──────────────────────────────────────┐
│  CONVERSATIONS       │  🟢 Alice Johnson                    │
│  ─────────────────   │  About listing: Cozy Studio Apt      │
│  🟢 Alice Johnson ●  │  ─────────────────────────────────── │
│  Hey, is it still…   │                    Hi! Is this still │
│                      │                    available? ✓✓     │
│  Bob Smith           │  Yes, come visit                     │
│  Sounds great, I'll… │  anytime!                            │
│                      │  ─────────────────────────────────── │
│  👤 Charlie (Team)   │  Alice is typing…                    │
│  We'd like to view…  │  ─────────────────────────────────── │
│                      │  [  Type a message...       ] [Send] │
└──────────────────────┴──────────────────────────────────────┘
```

Features visible in this screen:
- **Green dot** (🟢) — online presence
- **Unread bold** — unread conversations shown in bold
- **Typing indicator** — "Alice is typing…" banner
- **Read receipts** — `✓` sent / `✓✓` read

---

### Messages — Roommate DM (Team Actions)

```
┌─────────────────────────────────────────────────┐
│  🟢 Bob Smith                                   │
│  ─────────────────────────────────────────────  │
│       ┌─────────────────────────────────┐       │
│       │  🤝 Team Invitation             │       │
│       │  Want to be roommates?          │       │
│       │  [  Join Team  ]  [  Decline  ] │       │
│       └─────────────────────────────────┘       │
│  ─────────────────────────────────────────────  │
│  [Invite to Team]                               │
│  You are in a full team (2/2)                   │
│  [🚪 Leave Team]                               │
│  ─────────────────────────────────────────────  │
│  [ Type a message...                 ] [Send]   │
└─────────────────────────────────────────────────┘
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
│  Bio        _______________________  │
│             _______________________  │
│                                      │
│  Living preferences                  │
│  ☐ Non-smoker  ☐ Pets OK            │
│  ☐ Early riser ☐ Remote worker      │
│                                      │
│  [        Save changes        ]      │
└──────────────────────────────────────┘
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
└────┴────────────┴──────────┴────────────┴───────────┘
```

---

## Screenshots

> Place production screenshots in `docs/screenshots/` and they will appear here automatically once added. Suggested captures:

| Screen | Filename |
|---|---|
| Home feed with listings | `docs/screenshots/home.png` |
| Listing detail page | `docs/screenshots/listing-detail.png` |
| Messages with typing indicator | `docs/screenshots/messages-typing.png` |
| Team invitation in chat | `docs/screenshots/messages-team-invite.png` |
| Forgot password flow | `docs/screenshots/forgot-password.png` |
| Admin reports dashboard | `docs/screenshots/admin-reports.png` |
