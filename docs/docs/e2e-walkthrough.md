---
id: e2e-walkthrough
title: E2E Walkthrough
sidebar_position: 7
---

# End-to-End Walkthrough

This guide covers every feature of StudentConnect in a linear, step-by-step flow. Follow it top to bottom to verify the entire application is working correctly.

You will need **three browser sessions** (or three separate incognito windows):
- **Session A** — Student 1
- **Session B** — Student 2
- **Session C** — Landlord

---

## 1. Registration & Email Verification

### 1a. Register Student 1 (Session A)

1. Go to `/register`
2. Fill in: full name, email, password (≥ 6 chars), university, select **Student**
3. Click **Register**
4. You should see an "Check your inbox" prompt — **you are not logged in yet**
5. Open your email inbox and click the **Verify Email** link
6. You should land on `/verify-email` with a success message

### 1b. Register Student 2 (Session B)

Repeat step 1a with a different email address.

### 1c. Register Landlord (Session C)

Repeat step 1a but select **Landlord**. Verify the email the same way.

:::note
In development with no SMTP configured, check the server console for an Ethereal preview URL — paste it in the browser to view the email without a real inbox.
:::

---

## 2. Login

### 2a. Normal login
1. Go to `/login`, enter credentials → should redirect to `/`
2. Navbar should show your name / avatar and a **Messages** link

### 2b. Unverified account (negative test)
1. Register a new account but do **not** click the verification link
2. Try to log in → should get a 403 with a "verify your email" banner and a **Resend verification email** button
3. Click the button → check inbox → verify → login succeeds

### 2c. Wrong password (negative test)
Enter correct email + wrong password → should get "Invalid email or password."

---

## 3. Password Reset

1. On `/login`, click **Forgot password?**
2. Enter the email of Student 1 → click **Send reset code**
3. You should see "If that account exists, a reset code has been sent"
4. Check inbox for the 6-digit code (or Ethereal preview URL in server console)
5. Enter the code + a new password + confirm password → click **Reset password**
6. Should redirect to `/login` with a success message
7. Log in with the new password → succeeds

**Negative tests:**
- Enter a wrong code → "Invalid or expired reset code."
- Wait 15 minutes (or manually expire the DB row) → "Reset code has expired."

---

## 4. Housing Listings — Landlord

Switch to **Session C (Landlord)**.

### 4a. Create a listing
1. Go to `/create`
2. Fill in title, description, price, and optionally a location + photos
3. Click **Publish** → should redirect to the listing detail page at `/listing/:id`

### 4b. Edit a listing
1. From the listing detail page, click **Edit**
2. Change the title or price → save → verify changes on the detail page

### 4c. View on home feed
Switch to **Session A**, go to `/`  — the new listing should appear in the feed.

### 4d. Search and filter
1. Type part of the listing title in the search bar → listing filters in real time
2. Set a min/max price range that includes your listing → it should stay visible
3. Set a price range that excludes it → it should disappear

---

## 5. Messaging — Student to Landlord

Switch to **Session A (Student 1)**.

1. Click a listing card → go to `/listing/:id`
2. Click **Message Landlord** → opens `/messages/:landlordId?listing=:id`
3. Type a message and hit **Send**
4. Switch to **Session C (Landlord)** → go to `/messages` → new conversation should appear
5. Landlord replies → switch back to Session A → reply appears (real-time, no reload needed)

**Read receipts:**
- In Session A, sent messages show `✓` (grey)
- When Landlord (Session C) opens the thread, Student 1's messages flip to `✓✓` (green) in real time

---

## 6. Real-time Presence

1. Ensure both Session A and Session C are logged in and on the Messages page
2. In Session A, open the thread with the Landlord
3. A **green dot** should appear next to the Landlord's name in the sidebar and thread header
4. Log out Session C → green dot disappears from Session A within seconds

---

## 7. Typing Indicators

1. In Session A, open the thread with the Landlord (Session C must also have the thread open)
2. Start typing in the message box in Session A
3. In Session C, the thread header should show **"[Student 1 name] is typing…"**
4. Stop typing (or wait 2.5 s) → indicator disappears
5. Clicking **Send** also clears the indicator immediately

---

## 8. Roommate Teams

Switch to **Session A (Student 1)**.

### 8a. Send a team invitation
1. Go to `/messages/:student2Id` (open a DM with Student 2 — find them via `/roommates`)
2. Click **Invite to Team**
3. A team invite message card appears in the thread

### 8b. Accept the invitation
Switch to **Session B (Student 2)**.

1. Go to `/messages` — a new conversation with Student 1 should appear
2. Open the thread → see the invite card with **Join Team** and **Decline** buttons
3. Click **Join Team**
4. Both sessions should now show the team as full (2/2) — the navbar badge updates in real time

### 8c. Send a joint team message to the Landlord
Switch to **Session A**.

1. Open a listing and click **Message Landlord**
2. Below the message input, a toggle appears: **Send as myself** / **Send as Team**
3. Select **Send as Team** → send a message
4. In Session C (Landlord), the message shows a **"[Student1 & Student2]"** badge

### 8d. Leave the team
1. In Session A, go to `/messages/:student2Id`
2. Click **Leave Team** → confirm the dialog
3. The team is dissolved; Session B receives a real-time `team_update` and the team status resets

---

## 9. Student Directory & Public Profiles

Switch to **Session A**.

1. Go to `/roommates`
2. Student 2 should appear in the list
3. Search by name → filters correctly
4. Click a student card → opens `/students/:id` with their public profile
5. Click **Message** → opens a DM thread

---

## 10. Profile Settings

1. Go to `/settings`
2. Update bio, university, and preferences → save
3. Navigate to `/students/:yourId` (or ask Session B to view your profile) → changes are reflected

---

## 11. Reports & Admin Dashboard

### 11a. Submit a report
Switch to **Session A**.

1. Open a listing detail page
2. Click **Report** → fill in a reason → submit
3. Should show a confirmation message

### 11b. Review reports (Admin)
1. Log in as the admin account (created via `seed-admin.js`)
2. Go to `/admin/reports`
3. The submitted report should appear with status **pending**
4. Change the status to **reviewed** or **resolved** → status updates

:::tip
Create the admin account locally with:
```bash
cd server
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=ChangeMeNow123 node scripts/seed-admin.js
```
:::

---

## 12. Bilingual UI

1. Find the language switcher in the Navbar
2. Switch from **English** to **Albanian (Shqip)**
3. All UI labels, buttons, and placeholders should switch language
4. Switch back → English restored
5. Refresh the page → language preference is preserved

---

## 13. Logout

1. Click **Logout** in the Navbar
2. Should redirect to `/login`
3. Attempting to access `/messages` or `/settings` directly → redirects back to `/login`
4. The green presence dot for your account disappears from other users' sessions in real time

---

## Feature Checklist

| # | Feature | Expected result |
|---|---|---|
| 1 | Register (student / landlord) | Account created, verification email sent |
| 2 | Email verification | Account activated, login unblocked |
| 3 | Login with unverified account | 403 + resend option |
| 4 | Login with wrong password | 401 error message |
| 5 | Forgot password — request code | 6-digit code received by email |
| 6 | Forgot password — reset with code | Password updated, login works |
| 7 | Forgot password — wrong/expired code | Error message returned |
| 8 | Create listing (landlord) | Listing appears in home feed |
| 9 | Search + price filter | Results update correctly |
| 10 | Student → Landlord message | Message delivered, thread opens |
| 11 | Read receipts | `✓` → `✓✓` when recipient opens thread |
| 12 | Presence dot | Green dot appears/disappears on connect/disconnect |
| 13 | Typing indicator | "X is typing…" shown and cleared |
| 14 | Team invitation | Invite card appears in DM thread |
| 15 | Accept team invitation | Both users see team as full (2/2) |
| 16 | Team message to landlord | Badge shows both student names |
| 17 | Leave team | Team dissolved, partner notified in real time |
| 18 | Student directory + search | Paginated list, search filters |
| 19 | Profile settings | Bio/prefs saved and visible on public profile |
| 20 | Submit report | Confirmation shown |
| 21 | Admin report management | Status changes saved |
| 22 | Language switch (EN ↔ SQ) | All labels change, preference persists |
| 23 | Logout | Session cleared, protected routes redirect |
