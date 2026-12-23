---
id: e2e-walkthrough
title: E2E Walkthrough
sidebar_position: 8
---

# End-to-End Walkthrough

This script is the manual acceptance test executed against a live or staging environment
before each production deployment. It covers the complete user journey for all three roles.

**Environment required:** A running StudentConnect instance with a clean or seeded database.
Open two incognito windows to simulate multiple users simultaneously.

---

## Checklist Key

- ✅ Pass
- ❌ Fail (record the failure with a screenshot and URL)

---

## 1. Registration & Email Verification

| # | Action | Expected |
|---|--------|----------|
| 1.1 | Register as a **student** (`student1@test.com`) | Redirected to "check your email" screen |
| 1.2 | Attempt login before verifying email | `403` error with amber banner + resend option |
| 1.3 | Click resend verification | "Verification email sent" toast |
| 1.4 | Open verification link from email | "Email verified" success page |
| 1.5 | Log in with verified student account | Redirected to Home feed with `token` in `localStorage` |
| 1.6 | Register as a **landlord** (`landlord1@test.com`), verify, and log in | Same flow; Navbar shows "My Listings" + "Create" |

---

## 2. Listing Management (Landlord)

| # | Action | Expected |
|---|--------|----------|
| 2.1 | Navigate to Create Listing | Form page loads |
| 2.2 | Submit form with title, price, type, 2 beds, 1 bath, max 4 occupants, 2 photos | Listing created; redirected to listing detail |
| 2.3 | Photos visible in gallery | CDN or local URLs load correctly |
| 2.4 | Navigate to My Listings | The new listing appears |
| 2.5 | Edit the listing (change price, add a 3rd photo) | Saved; detail page shows updated price and 3 photos |
| 2.6 | Set listing status to `inactive` | Listing no longer appears in public home feed |
| 2.7 | Set status back to `active` | Listing reappears in home feed |

---

## 3. Listing Discovery (Student)

| # | Action | Expected |
|---|--------|----------|
| 3.1 | Visit Home page (unauthenticated) | All active listings visible |
| 3.2 | Search by keyword matching the test listing title | Only matching listings returned |
| 3.3 | Filter by max price below the test listing price | Test listing not shown |
| 3.4 | Filter by property type matching the test listing | Test listing shown |
| 3.5 | Click a listing card | Listing detail page loads with photos and attributes |

---

## 4. Solo Messaging (Student → Landlord)

| # | Action | Expected |
|---|--------|----------|
| 4.1 | On listing detail, click "Message Landlord" as `student1` | Opens message thread with listing context header |
| 4.2 | Send "Is this still available?" | Message appears in thread immediately |
| 4.3 | In the landlord window, open Messages inbox | New unread conversation from `student1` visible (bold) |
| 4.4 | Landlord replies "Yes, still available!" | Student's thread updates in real time (no page reload) |
| 4.5 | Typing indicator: student starts typing | Landlord sees "student1 is typing…" |
| 4.6 | Read receipts: landlord reads the message | Student sees `✓✓` on their sent message |

---

## 5. Forgot Password

| # | Action | Expected |
|---|--------|----------|
| 5.1 | Log out; click "Forgot password?" on Login | Step 1 form shown |
| 5.2 | Enter `student1@test.com` | Generic "code sent" message (no confirmation if email exists) |
| 5.3 | Enter invalid 6-digit code | Error: "Invalid or expired code" |
| 5.4 | Enter correct code + new password | "Password reset successfully" message |
| 5.5 | Log in with new password | Succeeds |

---

## 6. Student Profile & Roommate Directory

| # | Action | Expected |
|---|--------|----------|
| 6.1 | Navigate to Profile Settings | Editable fields load with current values |
| 6.2 | Update bio and add hobbies "reading", "cycling" | Saved; changes persist on reload |
| 6.3 | Navigate to Find Roommates | Student directory loads (excluding self) |
| 6.4 | Search by bio keyword just entered | `student1` appears in results |
| 6.5 | Click a student card | Public profile page loads |
| 6.6 | Click "Report User" on public profile | Report modal opens; submit report; `201` returned |

---

## 7. Roommate Teams

| # | Action | Expected |
|---|--------|----------|
| 7.1 | Register two more students: `student2@test.com`, `student3@test.com` (verify both) | Both registered |
| 7.2 | `student1` messages `student2` | DM thread opens |
| 7.3 | In the DM thread, `student1` clicks "Invite to Team" | Invitation card appears in thread |
| 7.4 | `student2` logs in; opens thread; clicks "Join Team" | `student2` joins team; both see 2-member team |
| 7.5 | Navigate to Team page as `student1` | Team shows 2 members; `student1` is leader (👑) |
| 7.6 | Use "Find Students" on Team page → direct invite `student3` | Invitation sent without prior messaging |
| 7.7 | `student3` accepts invitation | Team now has 3 members |
| 7.8 | Post a message in Team Chat | All team members see the message in real time |
| 7.9 | `student2` removes `student3` | `student3` no longer in team; team has 2 members |
| 7.10 | `student2` leaves the team | Team has 1 member (`student1`) |

---

## 8. Team Messaging (Students → Landlord)

| # | Action | Expected |
|---|--------|----------|
| 8.1 | `student1` (team leader, team size 1) views a listing with `max_occupants = 4` | "Message as Team" button is visible |
| 8.2 | `student1` clicks "Message as Team" | Team thread opened with listing context |
| 8.3 | Send a team message | Appears in landlord inbox with a 👥 team label |
| 8.4 | In landlord window, reply to the team thread | Reply appears in `student1`'s team thread |
| 8.5 | Navigate to Team → Landlord Convos | The landlord thread is listed there |
| 8.6 | Attempt team message to a listing where team size > `max_occupants` | Action blocked; error shown |

---

## 9. Conversation Archive

| # | Action | Expected |
|---|--------|----------|
| 9.1 | In Messages inbox, archive the landlord conversation | Thread disappears from inbox |
| 9.2 | Switch to "Archived" tab | Thread appears |
| 9.3 | Unarchive | Thread returns to inbox |

---

## 10. Reports & Admin

| # | Action | Expected |
|---|--------|----------|
| 10.1 | `student1` submits a report on the test listing (reason: "Test report") | `201` returned |
| 10.2 | Seed or promote an admin account (`npm run seed-admin` in server/) | Admin user created |
| 10.3 | Log in as admin; navigate to `/admin/reports` | Reports table shows the submitted report |
| 10.4 | Update report status to `reviewed` | Status updates in the table immediately |
| 10.5 | Update to `resolved` | Status shows `resolved` |

---

## 11. Bilingual Interface

| # | Action | Expected |
|---|--------|----------|
| 11.1 | Click language toggle in Navbar (EN → SQ) | All visible UI strings switch to Albanian |
| 11.2 | Reload the page | Albanian remains active (persisted in `localStorage`) |
| 11.3 | Switch back to EN | English UI restored |

---

## 12. Security & Edge Cases

| # | Action | Expected |
|---|--------|----------|
| 12.1 | Access `GET /api/listings/mine` without a token | Returns `401` |
| 12.2 | Access `GET /api/reports` as a student | Returns `403` |
| 12.3 | Try to edit a listing owned by another user | Returns `403` |
| 12.4 | Upload a `.exe` file as a listing photo | Upload rejected; `400` returned |
| 12.5 | Upload a file > 5 MB | Upload rejected |
| 12.6 | Submit 400+ rapid requests to `/api/listings` | Subsequent requests return `429 Too Many Requests` |
| 12.7 | Visit `GET /healthz` | Returns `{ status: "ok", database: true, uptime: ... }` |
