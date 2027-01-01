# CSL Forum — API Contract (Phases 1 to 7)

> **Status 2027-01-01: Phase 6 is COMPLETE (backend and frontend, tested). Phase 7 (warnings, bans, admin dashboard: sections 18 and 19) is DRAFTED: the group decisions in decision 24 are agreed, everything else is marked [DEFAULT] and nothing is built yet.** Earlier note, 2026-12-28: Phase 6 (reports and blocking, sections 16 and 17) is BUILT and tested on the backend; the frontend test is still to do.** Earlier note, 2026-12-19: Phase 5 is COMPLETE (backend and frontend, tested): media (section 14) and save/bookmark (section 15) are built and final. Polls, spoiler marking, hide posts, tags/flairs and generic link previews were dropped by group decision.** Earlier note, 2026-12-11: Phase 4 is complete (backend and frontend).** Earlier note, 2026-12-10: Phase 3 is complete and cycle-tested with the frontend. Phase 4 (sections 12 and 13: feed sorting, organization page, search) is agreed on paper (Round A1 done); nothing of it is built yet.** Earlier note, 2026-12-08 (night): round E (`GET /public/posts`, section 11) is written; the public may see the author's `displayName` and course code (decision 18).** Earlier note, 2026-12-08 (evening): round C3 is built and tested; round D (`DELETE /moderation/comments/:id`, section 10) is written, with the department wall decided as the POST's department (decision 17).** Earlier note, 2026-12-08: comment votes (C2) are built; round C3 adds `score`, `myVote`, `commentCount` to every post, real `score`/`myVote` to comments, and `previewComment` to every `PostSummary`.** Earlier note, 2026-12-05: post votes (`PUT` and `DELETE /posts/:id/vote`) are built (round C1); comment votes and the new post fields come in C2 and C3.** Earlier note, 2026-12-04: comments (B1 to B4) are built and tested; the pinned-comment endpoints were added to section 8 (rule 11) and are built in round B6.** Older note, 2026-12-02: sections 8–11 (Phase 3) were reviewed in Round A1 and are agreed on paper. NOTHING IS BUILT yet.** Items marked **[DEFAULT]** are proposals Ivan can still change; each one is confirmed in the round that builds it. Reviewed changes in A1: section 2 `DELETE /users/me` now says what happens to comments and votes; section 7 stray backtick removed; section 11 rate limit changed to per minute.

Shared agreement between **backend (server/)** and **frontend (client/)**.
If an endpoint changes, update this file in the same pull request.

## Conventions

- Base URL (dev): `http://localhost:3000/api`
- Request/response bodies are JSON, except uploads (`multipart/form-data`: avatar and post image/forms).
- JSON keys are **camelCase**. (Database columns are snake_case; the backend converts.)
- Dates are ISO 8601 strings in UTC, e.g. `"2026-11-04T09:30:00.000Z"`.
- **Auth uses an httpOnly cookie** named `token`, set by the server on login.
  - Frontend must send `credentials: "include"` on every request (fetch) or `withCredentials: true` (axios).
  - Server CORS allows origin `http://localhost:5173` with credentials.
  - The frontend cannot read the cookie. To know who is logged in, call `GET /auth/me`.
- 🔒 = login required (returns `401 UNAUTHENTICATED` when not logged in).
- 🧑‍⚖️ = moderator (department President or Vice President) or admin.
- 🛡️ = admin only. Both 🧑‍⚖️ and 🛡️ return `403 FORBIDDEN` for everyone else.

### Error format (every error)

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please fix the highlighted fields.",
    "fields": { "email": "Email is already used." }
  }
}
```

`fields` is only present when an error belongs to specific inputs. Show `message` to the user; use `fields` to mark inputs.

| HTTP | code | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Bad or missing input, including a wrong current password |
| 401 | `UNAUTHENTICATED` | Not logged in / bad login credentials |
| 403 | `FORBIDDEN` | Logged in but not allowed (e.g. not admin, not the author, wrong department) |
| 403 | `EMAIL_NOT_VERIFIED` | Login blocked until the email is verified |
| 403 | `ACCOUNT_BANNED` | Account is banned: write actions are refused (read-only mode, section 18). The error carries a `ban` object |
| 403 | `SCHOOL_NOT_VERIFIED` | Posting, commenting and voting need a school-verified account |
| 403 | `PROFILE_INCOMPLETE` | Posting needs a registered course in the profile |
| 404 | `NOT_FOUND` | Thing doesn't exist (or you are not allowed to know it exists) |
| 409 | `CONFLICT` | Already exists or already done (username/email taken, request already reviewed, ...) |
| 410 | `TOKEN_INVALID` | Verification/reset token is wrong, used, or expired |
| 429 | `RATE_LIMITED` | Too many attempts |
| 500 | `SERVER_ERROR` | Our bug |

### Field rules (frontend should validate the same way)

| Field | Rule |
|---|---|
| `username` | 3–30 chars, letters/numbers/underscore only, case-insensitive unique |
| `email` | valid email format, unique |
| `password` | min 8 chars, at least 1 letter and 1 number |
| `displayName` | 1–50 chars |
| `bio` | up to 500 chars |
| `courseId` | the id of one of the five courses (`GET /courses`) |
| `schoolYear` | `YYYY-YYYY` with consecutive years, e.g. `2026-2027` |
| `yearLevel` | integer 1–4 (students) |
| `avatar` | image/jpeg, image/png, image/webp; max 2 MB |
| `role` (signup) | `"student"` or `"teacher"` |
| `schoolIdNumber` | up to 30 chars. Only sent in a verification request; read-only everywhere else |
| `title` (post) | 1–200 chars |
| `body` (post) | up to 10,000 chars |
| `linkUrl` (post) | valid `http://` or `https://` URL, up to 2048 chars |
| `image` (post) | image/jpeg, image/png, image/webp; max 5 MB; one image per post (Phase 5: field `images`, up to 5 files, GIF added; section 14) |
| `note` (review) | up to 500 chars |
| `body` (comment) | 1–2000 chars, plain text, trimmed |
| `reason` (comment deletion) | up to 500 chars |
| `value` (vote) | `1` (up) or `-1` (down) |

### The `user` object (returned by several endpoints)

```json
{
  "id": 12,
  "username": "ivan_clyd",
  "email": "ivan@school.edu.ph",
  "role": "student",
  "status": "active",
  "emailVerified": true,
  "schoolVerified": false,
  "createdAt": "2026-11-04T09:30:00.000Z",
  "profile": {
    "displayName": "Ivan Clyd",
    "bio": "BSCS 4th year",
    "avatarUrl": "/uploads/avatars/12-1731200000000.png",
    "schoolIdNumber": "2022-00123",
    "course": { "id": 1, "code": "BSCS", "name": "BS Computer Science" },
    "schoolYear": "2026-2027",
    "yearLevel": 4
  },
  "moderator": null
}
```

- `email` and `schoolIdNumber` are **only** returned to the account owner (and to admins in the verification list).
- `avatarUrl` is `null` when the user has no avatar. Show it as `http://localhost:3000` + `avatarUrl`.
- `profile.course` is `null` for old accounts that haven't picked a course yet.
- `moderator` is `null` for normal users. For a department President or Vice President it is
  `{ "department": { "id": 1, "code": "CS", "name": "Computer Science Department" }, "office": "president" }`
  (`office` is `"president"` or `"vice_president"`). Use it to show the moderation menu.

### The `post` object

```json
{
  "id": 31,
  "title": "An easier way to understand binary numbers",
  "body": "Think of each bit as a light switch...",
  "linkUrl": "https://www.youtube.com/watch?v=abc123",
  "imageUrl": "/uploads/posts/31-1731300000000.png",
  "status": "approved",
  "organization": { "id": 1, "code": "BSCS", "name": "BS Computer Science" },
  "author": {
    "id": 12,
    "username": "ivan_clyd",
    "displayName": "Ivan Clyd",
    "avatarUrl": "/uploads/avatars/12-1731200000000.png",
    "course": { "id": 5, "code": "BSED", "name": "BS Education" },
    "schoolYear": "2026-2027",
    "yearLevel": 2
  },
  "createdAt": "2026-11-11T09:00:00.000Z",
  "publishedAt": "2026-11-11T10:30:00.000Z",
  "score": 4,
  "myVote": null,
  "commentCount": 3
}
```

- `score`, `myVote` and `commentCount` come with Phase 3 (section 9). `myVote` is `1`, `-1` or `null`; it is always `null` on your own post (you cannot vote on it). `score` is upvotes minus downvotes; `commentCount` counts live (not deleted) comments.
- `body`, `linkUrl`, `imageUrl` are `null` when not used. A post always has a `title` and at least one of `body`, `linkUrl`, `imageUrl`.
- `author.course`, `schoolYear` and `yearLevel` are for the hover card on the author's name or picture. They are information only and do not limit what anyone can see.
- **`PostSummary`** (used in lists) is the same object, but with `excerpt` (first 300 characters of the body) instead of `body`, and with one extra field, `previewComment`:
  ```json
  "previewComment": {
    "id": 205,
    "body": "Great explanation, the light switch idea helped me.",
    "createdAt": "2026-11-12T08:15:00.000Z",
    "score": 4,
    "myVote": null,
    "author": { "id": 12, "username": "ivan_clyd", "displayName": "Ivan Clyd", "avatarUrl": null, "course": null, "schoolYear": "2026-2027", "yearLevel": 2 }
  }
  ```
  - It is **one** comment to show on the homepage card: the **pinned** comment if the post has one (also when the pin is a reply), otherwise the live **top-level** comment with the highest `score` (a tie goes to the oldest). It is `null` when the post has no live comments.
  - `body` is cut to 200 characters. `author` has the same shape as `comment.author`.
  - It is in every list (`GET /posts`, `GET /posts/mine`, `GET /users/:username/posts`, the moderation lists). Single posts (`GET /posts/:id`, create, edit) do not have it.
- Extra fields, only when they apply to the viewer:
  - `review` (to the author and moderators): the latest decision `{ "decision": "rejected", "note": "Please add a source.", "reviewedAt": "..." }`, or `null`.
  - `department` (to moderators and admins): the department responsible, `{ "id": 1, "code": "CS", "name": "..." }`.
  - `moderator` inside `review` (to moderators and admins only): `{ "id": 7, "username": "cs_president" }`.
  - `createdAt` is when the post was first submitted. `publishedAt` is when a moderator first approved it (`null` until then). There is no "edited" date in Phase 2: editing a post sends it back to `pending`, and the author sees its status instead.

---

## 1. Auth

### POST `/auth/register`
Create an account and email a verification link.

Request
```json
{
  "username": "ivan_clyd",
  "email": "ivan@school.edu.ph",
  "password": "Secret123",
  "displayName": "Ivan Clyd",
  "role": "student",
  "courseId": 1,
  "schoolYear": "2026-2027",
  "yearLevel": 4
}
```
- Students must send `courseId`, `schoolYear` and `yearLevel`.
- Teachers send `courseId` (the course of their department); `schoolYear` and `yearLevel` are ignored.
- `201` → `{ "user": { ...user } }` (user is **not** logged in yet; they must verify email, then log in)
- `400 VALIDATION_ERROR`, `409 CONFLICT` (username or email taken; `fields` says which)

### POST `/auth/login`
Request
```json
{ "identifier": "ivan_clyd", "password": "Secret123" }
```
`identifier` can be the username **or** the email.
- `200` → `{ "user": { ...user } }` and the `token` cookie is set
- `401 UNAUTHENTICATED` (same message for wrong username or wrong password)
- `403 EMAIL_NOT_VERIFIED`, `403 ACCOUNT_BANNED`
- `429 RATE_LIMITED`

### POST `/auth/logout`
Works even when not logged in.
- `204` (no body). Cookie is cleared.

### GET `/auth/me` 🔒
Call this when the app loads to restore the logged-in state.
- `200` → `{ "user": { ...user } }`
- `401 UNAUTHENTICATED` → show logged-out UI (also returned for banned or deleted accounts)

### POST `/auth/verify-email`
The link in the email points to the **frontend**: `http://localhost:5173/verify-email?token=<token>`.
That page reads the token from the URL and calls:
```json
{ "token": "a1b2c3..." }
```
- `200` → `{ "message": "Email verified." }`
- `410 TOKEN_INVALID` (wrong, already used, or expired; each link works once)

### POST `/auth/resend-verification`
```json
{ "email": "ivan@school.edu.ph" }
```
- `200` → `{ "message": "If the account exists, a new link was sent." }` (always, to avoid leaking who has accounts)
- Sending a new link cancels the older ones.

### POST `/auth/forgot-password`
```json
{ "email": "ivan@school.edu.ph" }
```
- `200` → `{ "message": "If the account exists, a reset link was sent." }` (always the same)
- Link goes to `http://localhost:5173/reset-password?token=<token>`. Token expires in 1 hour. Only the newest link works.

### POST `/auth/reset-password`
```json
{ "token": "a1b2c3...", "newPassword": "NewSecret456" }
```
- `200` → `{ "message": "Password updated." }`
- `400 VALIDATION_ERROR` (weak password; the link stays valid so the user can try again)
- `410 TOKEN_INVALID`

### POST `/auth/change-password` 🔒
```json
{ "currentPassword": "Secret123", "newPassword": "NewSecret456" }
```
- `200` → `{ "message": "Password updated." }`
- `400 VALIDATION_ERROR` with `fields.currentPassword` (wrong current password) or `fields.newPassword` (weak, or same as the current one)

---

## 2. Account & Profile

### GET `/users/:username`
Public profile of any user (login not required).
- `200`
```json
{
  "user": {
    "id": 12,
    "username": "ivan_clyd",
    "role": "student",
    "schoolVerified": true,
    "createdAt": "2026-11-04T09:30:00.000Z",
    "profile": {
      "displayName": "Ivan Clyd",
      "bio": "BSCS 4th year",
      "avatarUrl": "/uploads/avatars/12-1731200000000.png",
      "course": { "id": 1, "code": "BSCS", "name": "BS Computer Science" },
      "schoolYear": "2026-2027",
      "yearLevel": 4
    }
  }
}
```
- `404 NOT_FOUND` (also for deleted users and for users who haven't verified their email)

### PATCH `/users/me` 🔒
Edit profile. Send only the fields you want to change. Send `null` or `""` to clear `bio`.
```json
{
  "displayName": "Ivan Clyd T. Suello",
  "bio": "Web dev student",
  "courseId": 1,
  "schoolYear": "2026-2027",
  "yearLevel": 4
}
```
- `200` → `{ "user": { ...user } }`
- `400 VALIDATION_ERROR` (also "Nothing to update." when no field is sent)
- `403 FORBIDDEN`

Notes:
- `schoolIdNumber` can't be edited here. It is set when an admin approves a verification request.
- Changing `courseId` only affects posts submitted or edited **afterwards**: they go to the moderators of the new department.
- A department moderator can't change to a course of another department while holding the office: `403 FORBIDDEN`.
- `schoolYear` and `yearLevel` can only be changed by students. For teachers they are ignored (same as at sign-up).

### POST `/users/me/avatar` 🔒
`multipart/form-data` with one file field named **`avatar`**.
- `200` → `{ "avatarUrl": "/uploads/avatars/12-1731200000000.png" }` (the number changes with every upload)
- `400 VALIDATION_ERROR` with `fields.avatar` (no file, wrong type, or bigger than 2 MB)
- Display with `http://localhost:3000` + `avatarUrl`.

### DELETE `/users/me/avatar` 🔒
- `204` (profile goes back to the default avatar)

### DELETE `/users/me` 🔒
Delete own account (soft delete). Requires password.
```json
{ "password": "Secret123" }
```
- `204` and the cookie is cleared. The account is soft-deleted: username and email are freed, profile data is erased, a moderator office is vacated.
- The user's `pending` and `rejected` posts are removed. Their `approved` posts stay, shown as written by `[deleted]`.
- **Phase 3 [DEFAULT]:** their comments stay too, shown as written by `[deleted]` (section 8, rule 9), and their votes stay counted. The deleted account's profile (and its Comments tab) is gone (`404`).
- `400 VALIDATION_ERROR` with `fields.password` (wrong password)
- `403 FORBIDDEN` (admin accounts can't be deleted here)

### GET `/users/:username/posts` 🔒
Approved posts written by that user, newest first (the profile's Posts tab).
- `200` → `{ "items": [ ...PostSummary ], "page": 1, "pageSize": 20, "total": 3 }`
- `404 NOT_FOUND` (same rule as the public profile)
- Only `approved` posts that are not deleted appear. Pending and rejected posts are never listed here (the author sees them in `GET /posts/mine`).
- If the author's account was deleted, this endpoint returns `404` (the profile no longer exists). Their approved posts stay on the homepage, shown as written by `[deleted]`.

### GET `/users/:username/comments` 🔒
Changed in Phase 3: it is now a real endpoint with a restriction (only the user, the moderators of their department, and admins). See **section 8**.

---

## 3. School verification (student / teacher)

Flow: user submits a request → admin reviews → on approval `schoolVerified` becomes `true`.

### POST `/verification-requests` 🔒
```json
{ "schoolIdNumber": "2022-00123", "note": "BSCS 4th year, Section A" }
```
- `201` → `{ "request": { "id": 5, "status": "pending", "createdAt": "..." } }`
- `400 VALIDATION_ERROR`
- `409 CONFLICT`: already verified, already has a pending request, or the school ID is used by another account (`fields.schoolIdNumber`). A user whose request was rejected can submit again.

### GET `/verification-requests/me` 🔒
Returns the latest request. `request` is `null` if the user never submitted one.
- `200` → `{ "request": { "id": 5, "status": "pending" | "approved" | "rejected", "rejectReason": null, "createdAt": "..." } }`

### GET `/admin/verification-requests?status=pending&page=1` 🔒🛡️
- `status` is `pending`, `approved` or `rejected` (default `pending`). Other values return `400`.
- Pending requests are listed oldest first; reviewed ones newest first.
- `200`
```json
{
  "items": [
    {
      "id": 5,
      "status": "pending",
      "schoolIdNumber": "2022-00123",
      "note": "BSCS 4th year, Section A",
      "rejectReason": null,
      "createdAt": "2026-11-04T10:00:00.000Z",
      "user": { "id": 12, "username": "ivan_clyd", "role": "student", "email": "ivan@school.edu.ph", "displayName": "Ivan Clyd" }
    }
  ],
  "page": 1, "pageSize": 20, "total": 1
}
```

### PATCH `/admin/verification-requests/:id` 🔒🛡️
`:id` is the request's id (not the user's id).
```json
{ "status": "approved" }
```
or
```json
{ "status": "rejected", "rejectReason": "ID number not found in the student list." }
```
- `200` → `{ "request": { "id": 5, "status": "approved", "rejectReason": null, "reviewedAt": "..." } }`
- `400 VALIDATION_ERROR` (a rejection needs a `rejectReason`)
- `404 NOT_FOUND` (no such request)
- `409 CONFLICT`: already reviewed, the account is no longer active, or the school ID is used by another account

Approving sets the user's `schoolVerified` to `true` and saves the school ID in their profile.

---

## 4. Reference data

### GET `/courses`
The five courses a user can register under (login not required, so the sign-up form can use it).
- `200`
```json
{
  "items": [
    { "id": 1, "code": "BSCS", "name": "BS Computer Science", "department": { "id": 1, "code": "CS", "name": "Computer Science Department" } }
  ]
}
```

### GET `/organizations`
The five organization tags (academic classifications for posts). Login not required.
- `200`
```json
{
  "items": [
    { "id": 1, "code": "BSCS", "name": "BS Computer Science", "postCount": 12 }
  ]
}
```
`postCount` counts approved posts. Organizations are fixed: created and maintained by the system/admin, never by users. They are **not** communities: there is no joining or membership.

---

## 5. Posts

### Posting rules

1. Only a **school-verified** user with a **registered course** can post (`403 SCHOOL_NOT_VERIFIED`, `403 PROFILE_INCOMPLETE`).
2. Every post needs an **organization tag**. Any of the five can be chosen, whatever the author's own course is.
3. No post is published directly. A new post is `pending` and is **not** visible on the homepage until a moderator approves it.
4. **The moderating department is decided by the server** from the **author's registered course**, never from the organization tag. The client cannot choose it; a `departmentId` sent by the client is ignored.
5. Editing a post sends it back to `pending` (and to the moderators of the author's current department). An `approved` post that is edited disappears from the homepage until approved again. A `rejected` post is corrected and resubmitted the same way.
6. Only the author can edit or delete a post. Deleting is permanent from the user's point of view (the record is kept internally).
7. Only images and external links are supported (**Phase 5: up to 5 images per post, GIFs included, section 14**). No video or audio uploads. A YouTube or Google Drive link is posted as a link.

### Who can see a post

| Post status | Who can see it |
|---|---|
| `approved` | Every logged-in user, whatever their course |
| `pending`, `rejected` | The author, the moderators of the post's department, and admins. Everyone else gets `404` |
| deleted | Nobody (`404`) |

**Note on images (checked 2026-12-10 in a private window):** post image files under `/uploads/posts/...` are served **without login**. Anyone who knows the exact URL can open the image, also the image of a post that is still `pending` or `rejected`. The file names (`<postId>-<timestamp>.<ext>`) are hard to guess and the API only gives the URL to people who can see the post. Never put secrets in post images.

### POST `/posts` 🔒
`multipart/form-data` (use `FormData`, even with no image).

| Field | Required | Notes |
|---|---|---|
| `title` | yes | 1–200 chars |
| `organizationId` | yes | id from `GET /organizations` |
| `body` | one of `body`, `linkUrl`, `image` | up to 10,000 chars |
| `linkUrl` | | `http`/`https` URL |
| `image` | | file, jpeg/png/webp, max 5 MB |

- `201` → `{ "post": { ...post } }` with `"status": "pending"`
- `400 VALIDATION_ERROR` (with `fields`, e.g. `fields.organizationId`, `fields.image`; also when none of `body`, `linkUrl`, `image` is given)
- `403 SCHOOL_NOT_VERIFIED`, `403 PROFILE_INCOMPLETE`
- `429 RATE_LIMITED` (more than 10 new posts in one hour per user; only successful posts count)

### GET `/posts?organization=BSCS&page=1` 🔒
The homepage list: approved posts from everyone, newest published first. **Phase 4 adds `?sort=popular` (section 12).**
- `organization` (optional) is an organization `code`. Without it, all approved posts are listed. An unknown code returns `400`.
- `200` → `{ "items": [ ...PostSummary ], "page": 1, "pageSize": 20, "total": 57 }`

### GET `/posts/mine?status=pending&page=1` 🔒
The author's own posts, newest first, including pending and rejected ones with their `review`.
- `status` (optional): `pending`, `approved` or `rejected`.
- `200` → `{ "items": [ ...PostSummary ], "page": 1, "pageSize": 20, "total": 4 }`
- `400 VALIDATION_ERROR` (`fields.status`: not one of `pending`, `approved`, `rejected`)

### GET `/posts/:id` 🔒
- `200` → `{ "post": { ...post } }`
- `404 NOT_FOUND` (not visible to this user, or deleted)

### PATCH `/posts/:id` 🔒
Author only. `multipart/form-data` with any of `title`, `body`, `linkUrl`, `organizationId`, `image`, plus `removeImage=true` to remove the current image. Send `body=` (empty) or `linkUrl=` (empty) to clear them.
- `200` → `{ "post": { ...post } }` with `"status": "pending"`
- `400 VALIDATION_ERROR` (also "Nothing to update."; also when the edit would leave the post with no `body`, `linkUrl` or image)
- `403 FORBIDDEN` (not your post), `404 NOT_FOUND`
- `403 SCHOOL_NOT_VERIFIED`, `403 PROFILE_INCOMPLETE` (same posting rules as creating)

- If a new `image` and `removeImage=true` are both sent, the new image wins.
- The moderating department is decided again from the author's course at the time of the edit.
- A post the user is not allowed to see returns `404`, not `403`, so its existence stays private.

### DELETE `/posts/:id` 🔒
Author only (soft delete).
- `204`
- `403 FORBIDDEN` (not your post), `404 NOT_FOUND`

---

## 6. Moderation

Who moderates: the **President** and **Vice President** of each of the five departments. Admins can moderate every department.

Routing, again, because it matters: a post goes to the moderators of the department of the **author's registered course**. Example: a BS Computer Science student posts about teaching techniques tagged `BSED`; the post goes to the **Computer Science** department's moderators, not the Education ones.

Rules for reviewing:
- A moderator only sees and reviews posts of **their own department**. Admins see all.
- A moderator **may review their own post**. There is no self-review restriction; every decision is recorded, so a self-review stays visible.
- Only `pending` posts can be reviewed (`409` otherwise).
- The reviewer may **correct the organization tag** while deciding.
- Every decision is stored: the moderator, the time, the tag before and after, and the optional note.

### GET `/moderation/posts?status=pending&page=1` 🔒🧑‍⚖️
The moderation queue.
- `status` is `pending` (default), `approved` or `rejected`. Pending is listed oldest first; approved and rejected are listed by most recent decision first.
- Moderators get their own department's posts (a `department` parameter is ignored for them). Admins get all departments and may add `&department=CS` (a department `code`) to filter.
- `200` → `{ "items": [ ...PostSummary with department and review ], "page": 1, "pageSize": 20, "total": 3 }`
- `400 VALIDATION_ERROR` (`fields.status`: not one of the three; `fields.department`: unknown code)
- `403 FORBIDDEN` (not a moderator or admin)

### GET `/moderation/posts/:id` 🔒🧑‍⚖️
Full post (with `body`, `department` and `review`) for a post in the moderator's department.
- `200` → `{ "post": { ...post } }`
- `404 NOT_FOUND` (not in your department, or does not exist)
- `403 FORBIDDEN` (not a moderator or admin)

### PATCH `/moderation/posts/:id` 🔒🧑‍⚖️
```json
{ "decision": "approved", "organizationId": 5, "note": "Moved to BS Education, it is about teaching." }
```
- `decision`: `"approved"` or `"rejected"` (required).
- `organizationId` (optional): a corrected tag. If omitted, the tag stays.
- `note` (optional, up to 500 chars). Recommended for rejections: the author sees it.
- `200` → `{ "post": { ...post } }` with the new `status`, the `department` and the latest `review`
- `400 VALIDATION_ERROR` (`fields.decision`: missing or not `approved`/`rejected`; `fields.organizationId`: unknown organization; `fields.note`: over 500 characters)
- `403 FORBIDDEN` (not a moderator or admin)
- `404 NOT_FOUND` (missing, deleted, or in another department, so its existence stays private)
- `409 CONFLICT` (the post is not pending)
- A corrected organization tag never changes the moderating department. The department is fixed by the author's course.
- The decision and its record (reviewer, time, tag before and after, note) are saved together, or not at all.

Approving sets `status: "approved"` and, the first time, `publishedAt`.

---

## 7. Admin: moderators

### GET `/admin/departments` 🔒🛡️
- `200`
```json
{
  "items": [
    {
      "id": 1, "code": "CS", "name": "Computer Science Department",
      "president": { "id": 7, "username": "cs_president", "displayName": "Juan Dela Cruz" },
      "vicePresident": null
    }
  ]
}
```
- `403 FORBIDDEN` (not an admin)

### PUT `/admin/departments/:departmentId/moderators/:office` 🔒🛡️
`:office` is `president` or `vice_president`. Assigns the person (replacing whoever held the office).
```json
{ "username": "cs_president" }
```
- `200` → the department entry, as in the list above
- `400 VALIDATION_ERROR` with `fields.username`: no such user, the account is not active, not email-verified, not school-verified, or their registered course does not belong to this department
- `403 FORBIDDEN` (not an admin)
- `404 NOT_FOUND` (department or office)
- `409 CONFLICT` (the user already holds another office)
- Assigning the person who already holds this office changes nothing and returns `200`.
- Whoever held the office before loses their moderator powers right away.

### DELETE `/admin/departments/:departmentId/moderators/:office` 🔒🛡️
Vacates the office.
- `204` (no body). The office is now empty.
- `403 FORBIDDEN` (not an admin)
- `404 NOT_FOUND` (unknown department or office, or nobody holds that office)
- The person who held the office loses their moderator powers right away. Their posts and past decisions are not changed.

Moderators can be a normal student account: their `role` stays `student`, and the `moderator` field on the `user` object says what they can do.

---

## 8. Comments (Phase 3)

Everything marked **[DEFAULT]** is a proposal. Change it here before the round that builds it.

### Comment rules

1. **Who can comment, reply or vote:** a logged-in user (login already needs a verified email) who is **school-verified** (`403 SCHOOL_NOT_VERIFIED` otherwise). Same checks as posting, but **no registered course is required** (no `PROFILE_INCOMPLETE` here).
2. Comments exist only under **approved, not deleted** posts. For any other post the answer is `404 NOT_FOUND`, same as `GET /posts/:id`.
3. A comment is **plain text**, 1–2000 characters, trimmed. No links preview. **Phase 5 (section 14): a comment may also carry one image or GIF.** **[DEFAULT]**
4. **Replies:** send `parentId` (the id of the comment you answer). The parent must belong to the same post and must not be deleted. **[DEFAULT]** Replies can go at most **6 levels deep**; a deeper one is refused with `400` and `fields.parentId`. The frontend hides the Reply button at level 6.
5. A post can hold at most **500 comments** (deleted ones do not count). The 501st gets `409 CONFLICT`. **[DEFAULT]** This is why the list is not paginated.
6. **The author can edit and delete their own comment.** Editing shows no "edited" marker. **[DEFAULT]**
7. **Deleting:** the comment is removed **including the author's name**, but the replies under it stay. It is then shown as a **placeholder** (see `deleted` below). A deleted comment with no visible replies simply disappears from the list.
8. **Moderators and admins can delete inappropriate comments** (section 10). Reporting a comment (users flag it for the moderators) comes later, in the reporting phase; reported comments go directly to the moderators' report requests (decision 17).
9. If a user deletes their account, their comments stay and are shown as written by `[deleted]`, the same convention as posts. **[DEFAULT]**
10. **Rate limit:** 30 new comments per hour per user, only successful ones count (`429 RATE_LIMITED`). Replies count too. **[DEFAULT]**
11. **Pinning (decided 2026-12-03):** only the **author of the post** can pin or unpin a comment on it. Moderators and admins cannot. **One** pinned comment per post (pinning another one replaces it). **Any** comment can be pinned, top-level or a reply.

### The `comment` object

```json
{
  "id": 205,
  "postId": 31,
  "parentId": null,
  "body": "Great explanation, the light switch idea helped me.",
  "deleted": false,
  "deletedBy": null,
  "pinned": false,
  "author": {
    "id": 12,
    "username": "ivan_clyd",
    "displayName": "Ivan Clyd",
    "avatarUrl": "/uploads/avatars/12-1731200000000.png",
    "course": { "id": 5, "code": "BSED", "name": "BS Education" },
    "schoolYear": "2026-2027",
    "yearLevel": 2
  },
  "score": 4,
  "myVote": 1,
  "createdAt": "2026-11-12T08:15:00.000Z"
}
```

- `parentId` is `null` for a top-level comment.
- `pinned` is `true` for the one comment the post's author pinned (see "Pin a comment" below). A deleted comment (placeholder) is never pinned.
- `author` has the same shape as the post author (hover card). For a deleted account it is shown as `[deleted]`, like posts.
- **Placeholder** (a deleted comment that still has replies): `"deleted": true`, `"body": null`, `"author": null`, `"score": 0`, `"myVote": null`, `"pinned": false`. `deletedBy` is `"author"` or `"moderator"` (an admin's deletion also shows as `"moderator"`) so the UI can write "Deleted by the author" or "Removed by a moderator". `id`, `postId`, `parentId` and `createdAt` stay, so the thread keeps its shape.
- `score` = upvotes minus downvotes (real values since round C3). `myVote` is `1`, `-1` or `null` (you have not voted; always `null` on your own comment).

### POST `/posts/:postId/comments` 🔒
```json
{ "body": "Great explanation!", "parentId": 201 }
```
`parentId` is optional.
- `201` → `{ "comment": { ...comment } }`
- `400 VALIDATION_ERROR` (`fields.body`: empty or over 2000 chars; `fields.parentId`: not a comment of this post, deleted, or deeper than 6 levels)
- `403 SCHOOL_NOT_VERIFIED`
- `404 NOT_FOUND` (post not visible or deleted)
- `409 CONFLICT` (the post already has 500 comments)
- `429 RATE_LIMITED`

### GET `/posts/:postId/comments` 🔒
All comments of the post as a **flat list, oldest first**. The frontend builds the tree with `parentId`. Placeholders for deleted comments with replies are included. A deleted comment with no visible replies (also not through other deleted comments) is left out.
- `200` → `{ "items": [ ...comment ], "total": 12, "pinnedCommentId": null }` (`total` counts visible comments, placeholders not included; `pinnedCommentId` is the id of the pinned comment or `null`; the same comment also has `pinned: true`. Show it first, with its parent for context if it is a reply)
- Any logged-in user can read it (school verification is only needed to write).
- `404 NOT_FOUND` (post not visible or deleted)

### PATCH `/comments/:id` 🔒
Author only. Only `body` can change.
```json
{ "body": "Great explanation, thank you!" }
```
- `200` → `{ "comment": { ...comment } }`
- `400 VALIDATION_ERROR` (`fields.body`)
- `403 FORBIDDEN` (not your comment), `403 SCHOOL_NOT_VERIFIED`
- `404 NOT_FOUND` (missing, already deleted, or the post is no longer visible)

### DELETE `/comments/:id` 🔒
Author only (soft delete, rule 7).
- `204`
- `403 FORBIDDEN` (not your comment), `404 NOT_FOUND`
- If the comment was pinned, the pin is removed too.

### Pin a comment (rule 11)

#### PUT `/posts/:postId/pinned-comment` 🔒
Only the author of the post.
```json
{ "commentId": 205 }
```
- `200` → `{ "pinnedCommentId": 205 }`
- `400 VALIDATION_ERROR` with `fields.commentId` (missing, not a number, not a comment of this post, or already deleted)
- `403 FORBIDDEN` (you are not the author of the post; this includes moderators and admins)
- `404 NOT_FOUND` (post missing, deleted, or not approved)
- Pinning the comment that is already pinned changes nothing and returns `200`. Pinning another comment replaces the old pin.

#### DELETE `/posts/:postId/pinned-comment` 🔒
Unpins. Only the author of the post.
- `204` (also when nothing was pinned)
- `403 FORBIDDEN`, `404 NOT_FOUND` (same as above)

The pin is removed automatically when the pinned comment is deleted (by its author or by a moderator).

### GET `/users/:username/comments` 🔒  *(replaces the Phase 1 stub)*
The Comments tab of a profile: every visible comment written by that user, newest first.

**Who may open this list: [CONFIRMED by Ivan, 2026-12-01; repeated 2026-12-02]**

| Viewer | Result |
|---|---|
| The user themself | allowed |
| A **moderator** (President or Vice President) of the department of that user's registered course | allowed |
| An **admin** | allowed, any user |
| Anyone else, including a moderator of another department | `403 FORBIDDEN` |

- A comment still shows under its post to everyone who can see the post. This rule only controls **browsing all of one person's comments**.
- If the user has no registered course, only the user and admins can open the list.
- Only non-deleted comments on visible (approved, not deleted) posts are listed.
- `200`
```json
{
  "items": [
    { "...comment fields...": "...", "post": { "id": 31, "title": "An easier way to understand binary numbers" } }
  ],
  "page": 1, "pageSize": 20, "total": 7
}
```
- `403 FORBIDDEN`, `404 NOT_FOUND` (same rule as the public profile: unknown, deleted or unverified user)
- The frontend shows the Comments tab on someone else's profile **only** when `canModerate(user)` is true, and still handles a `403` (a moderator of another department).

---

## 9. Votes (Phase 3)

One vote per user per item, for **posts and comments**: up (`1`), down (`-1`), or no vote.

Rules:
1. Same checks as commenting: login and school-verified (`403 SCHOOL_NOT_VERIFIED`).
2. You can vote only on an **approved, not deleted** post and on **visible comments** (`404` otherwise).
3. **You cannot vote on your own post or comment:** `403 FORBIDDEN`. (Confirmed by Ivan 2026-12-05.)
4. **One vote per user per post or comment** (the database enforces it). Voting again with the other value **switches** the vote. Voting again with the same value changes nothing (it is not an error).
5. **Rate limit:** 200 vote actions per hour per user, voting and removing both count, only successful ones (`429 RATE_LIMITED`). (Confirmed by Ivan 2026-12-05.)
6. The icon is a frontend decision (the lightbulb idea). The API only knows `1` and `-1`.

### PUT `/posts/:id/vote` 🔒
```json
{ "value": 1 }
```
- `200` → `{ "score": 5, "myVote": 1 }`
- `400 VALIDATION_ERROR` (`fields.value`: not `1` or `-1`)
- `403 FORBIDDEN` (own post), `403 SCHOOL_NOT_VERIFIED`
- `404 NOT_FOUND`, `429 RATE_LIMITED`

### DELETE `/posts/:id/vote` 🔒
Removes your vote.
- `200` → `{ "score": 4, "myVote": null }`
- `404 NOT_FOUND`

### PUT `/comments/:id/vote` 🔒 and DELETE `/comments/:id/vote` 🔒
Exactly the same as for posts (same body, same answers).

### New fields on post objects
Every `post` and `PostSummary` (feed, post page, my posts, profile Posts tab, moderation) gets:

| Field | Meaning |
|---|---|
| `score` | upvotes minus downvotes |
| `myVote` | `1`, `-1` or `null` |
| `commentCount` | visible (not deleted) comments on the post |

---

## 10. Moderator: delete comments (Phase 3)

### DELETE `/moderation/comments/:id` 🔒🧑‍⚖️
```json
{ "reason": "Insulting another student." }
```
`reason` is optional, up to 500 chars. It is stored for the record and is not shown to anyone yet.
- `204`. The comment becomes a placeholder with `deletedBy: "moderator"` (rule 7). Its replies stay.
- `403 FORBIDDEN` (not a moderator or admin)
- `404 NOT_FOUND` (missing, already deleted, or outside your department, so its existence stays private)
- **Department wall (decided 2026-12-08):** a moderator can delete a comment only if the **post it is under** is routed to **their department** (`posts.department_id`, chosen from the post author's course). It does not matter who wrote the comment or which course the writer has. Admins can delete any comment. For any other post the answer is `404`.
- Moderators can open posts of any status in their department, so they can also delete a comment under a post that is back to `pending`. A soft-deleted post answers `404`.
- If the deleted comment was the post's pinned comment, the pin is removed too.
- Who deleted it is stored internally (`moderator` or `admin`); the API shows both as `deletedBy: "moderator"`.
- A moderator may delete their own comment here too, and the author can always use `DELETE /comments/:id`.
- Moderators find comments on the post page, where the delete button is shown to everyone who `canModerate`; the server decides if it is allowed. (The profile Comments tab only lets them read a person's comments; its rule is separate and unchanged.)
- **Later (reporting phase):** a reported comment will go straight into the moderators' report queue of the post's department, and they decide there whether to delete it (this same endpoint) or dismiss the report.

---

## 11. Public preview for guests (Phase 3)

### GET `/public/posts` (no login)
The newest approved posts, so a visitor can see what the forum is before registering.
- Optional `?organization=BSCS`.
- `200` → `{ "items": [ ...PublicPost ] }` with **at most 10** items, newest published first, no pages.
```json
{
  "id": 31,
  "title": "An easier way to understand binary numbers",
  "excerpt": "Think of each bit as a light switch...",
  "organization": { "id": 1, "code": "BSCS", "name": "BS Computer Science" },
  "author": { "displayName": "Ivan Clyd", "course": { "code": "BSED" } },
  "score": 4,
  "commentCount": 3,
  "publishedAt": "2026-11-11T10:30:00.000Z"
}
```
- **[DEFAULT] privacy:** only `approved` posts. No `body`, `linkUrl` or `imageUrl`, no author `username`, `avatarUrl`, `id`, school year or year level, no `myVote`, and no comments. Guests cannot open a post, a profile or a comment list: `GET /posts/:id` and the others still answer `401`. Showing the author's `displayName` and course code to the public was **confirmed by Ivan on 2026-12-08**. The `excerpt` (first 300 characters of the body) is shown too, as in the example.
- **[DEFAULT]** `429 RATE_LIMITED` after 60 requests per **minute** per IP address (per minute, not per hour, because many students share one school IP).
- The frontend shows the cards, and any click leads to the login or register page.

---
## 12. Feed: newest and popular (Phase 4)

Group decision (2026-12-10): the feed is **newest first** (what exists today, stays the default) **plus a "popular" order**.

### GET `/posts?sort=new|popular&organization=BSCS&page=1` 🔒  *(extends section 5)*
- `sort` is optional: `new` (default, newest published first, exactly as today) or `popular`. Anything else is `400` with `fields.sort`.
- **`popular` order (decided 2026-12-10):** it covers **only the last 7 days**: only posts **published** in the last 7 days (a rolling window, `publishedAt` counted from now) are listed, and `total` counts only those. Inside the window: highest `score` first (upvotes minus downvotes, all time), a tie goes to the post with more `commentCount`, then the newest published, then the higher id. Same kind of posts as the normal feed (approved, not deleted). A post with a negative score comes after posts with 0. In a quiet week the list can be short or empty; the frontend shows an empty state and can offer `sort=new`.
- `sort` works together with `organization` and `page`. **The organization feed is this same list with `?organization=<code>`**; there is no separate endpoint for it.
- The answer is the same as before: `{ "items": [ ...PostSummary ], "page": 1, "pageSize": 20, "total": 57 }`.

### GET `/organizations/:code` *(login not required, like `GET /organizations`)* **[DEFAULT]**
For the header of an organization page (the feed itself is the call above).
- `200` → `{ "organization": { "id": 1, "code": "BSCS", "name": "BS Computer Science", "postCount": 12 } }` (`postCount` = approved, not deleted posts)
- `404 NOT_FOUND` (unknown code)

---

## 13. Search (Phase 4)

Basic search only. Date, author and category filters, suggestions and full-text indexing are Phase 11.

**Rules [DEFAULT]**
1. **Login required** (guests only get the preview, section 11). `429 RATE_LIMITED` after 60 searches per minute per user.
2. `q` is required, trimmed, **2 to 100 characters** (`400` with `fields.q`). The search is **case-insensitive** and matches text **anywhere** inside a word or phrase. Characters like `%` and `_` are treated as plain text.
3. A `q` with several words matches items that contain **all** the words (any order, at most 5 words are used).
4. Results never include anything the viewer could not open normally (no pending, rejected or deleted posts; no deleted or email-unverified users).

### GET `/search/posts?q=binary&sort=relevance|new&organization=BSCS&page=1` 🔒
Looks in the **title and body** of approved, not deleted posts (not in links, not in comments).
- **Title matches come first (decided 2026-12-10).** `sort` is `relevance` (default) or `new`:
  - `relevance`: posts whose **title** contains the search words first, then posts that only match in the **body**; inside each group, newest published first.
  - `new`: all matches, newest published first.
  - `popular` is not available in search (its 7-day window would hide older results): `400` with `fields.sort`.
- `organization` works as in section 12 (`400` for an unknown code).
- `200` → `{ "items": [ ...PostSummary ], "page": 1, "pageSize": 20, "total": 3, "q": "binary" }`

### GET `/search/users?q=ivan&page=1` 🔒
Looks in `username` and `displayName` of active, email-verified users (the same users whose public profile exists).
- `200`
```json
{
  "items": [
    { "id": 12, "username": "ivan_clyd", "displayName": "Ivan Clyd", "avatarUrl": null, "role": "student",
      "course": { "id": 1, "code": "BSCS", "name": "BS Computer Science" } }
  ],
  "page": 1, "pageSize": 20, "total": 1, "q": "ivan"
}
```
- Sorted by `displayName`, then `username`. `course` is `null` if the user has none. No email, school ID, year or level.

### GET `/search/organizations?q=comp` 🔒
Looks in the `code` and `name` of the five organizations. No paging.
- `200` → `{ "items": [ { "id": 1, "code": "BSCS", "name": "BS Computer Science", "postCount": 12 } ], "q": "comp" }`

---

## 14. Media: images, GIFs, thumbnails (Phase 5)

Group decisions (2026-12-11): build **media first**, and apply it to **comments too**. Hide posts is dropped. Tags/flairs are skipped for now. **Agreed on 2026-12-11 (round A1): 5 images per post, 1 per comment, 5 MB per file, field `images`.** The backend is written (2026-12-13) and waits for testing together with the frontend.

### Rules
1. **Posts: up to 5 images** (replaces "one image"). **Comments: up to 1 image.** Allowed types: JPEG, PNG, WebP and **GIF** (animated GIFs play as they are). Max **5 MB per file**. The type is checked by the file's first bytes, never by its name.
2. There is **no video upload** (earlier decision). "Video" means a link (YouTube, Drive). For a **YouTube link** the server adds a ready-made **thumbnail** (rule 6).
3. A post still needs a title and at least one of `body`, `linkUrl`, or one image. A comment needs a `body` **or** an image.
4. **Gallery** is a frontend display of the `images` list (the order is the order the files were sent).
5. Images in comments are **not pre-approved** (comments are never moderated before they appear). Moderators and admins remove them by deleting the comment (section 10). Reporting comes in the reporting phase.
6. **Link thumbnail:** only for YouTube links (`youtube.com/watch?v=`, `youtu.be/`, `youtube.com/shorts/`). The server only reads the video id from the URL and builds the thumbnail address; it **never downloads anything** from other websites. Other links have no thumbnail. A generic link preview (page title and picture of any website) is **not built** (decided 2026-12-13: the server would have to fetch other websites, which is a security risk).
7. Image files are public to anyone with the exact URL (checked 2026-12-10), including pending posts. Do not upload private pictures.

### The `images` field
`post` and `PostSummary` get `images`, and `comment` gets `images`:
```json
"images": [
  { "id": 41, "url": "/uploads/posts/31-1731300000000-0.png" },
  { "id": 42, "url": "/uploads/posts/31-1731300000001-1.gif" }
]
```
- `[]` when there are none. Show with `http://localhost:3000` + `url`.
- `imageUrl` on posts **stays for now** and holds the first image's `url` (or `null`), so the old frontend keeps working. It will be removed in a later cleanup.
- A deleted comment (placeholder) has `images: []`. `previewComment` has no images.
- The guest preview (`GET /public/posts`) still has no images.

### Posts: create and edit
- `POST /posts` and `PATCH /posts/:id` stay `multipart/form-data`. Send the files in a field named **`images`**, repeated up to 5 times. The old field name `image` is **no longer read** (the frontend must switch at the same time).
- **PATCH:** new files in `images` are **added**; send `removeImageIds` (repeat the field, or comma separated, e.g. `41,42`) to remove images; the total after the edit must be 5 or fewer. `removeImage=true` is replaced by `removeImageIds`. The post goes back to `pending` as before, and a post cannot be left without `body`, `linkUrl` and images.
- `400 VALIDATION_ERROR` with `fields.images`: wrong type, over 5 MB, or more than 5 in total. `fields.removeImageIds`: an id that is not an image of this post.
- Deleting a post (or removing an image) deletes the files from disk. Account deletion does the same for the removed pending and rejected posts.

### Comments: images
- `POST /posts/:postId/comments` accepts **JSON** (as today, no image) **or** `multipart/form-data` with `body`, `parentId` and one file in **`image`** (a single field; the answer still has an `images` list).
- `400 VALIDATION_ERROR` with `fields.image` (wrong type, over 5 MB) or `fields.body` (no `body` and no image).
- A comment with only an image has `"body": ""` (an empty text, not `null`). In multipart, `parentId` is sent as text (`"205"`); leave it out for a top-level comment.
- **A comment's image cannot be changed after posting.** `PATCH /comments/:id` still edits only `body` (the body may be emptied only if the comment has an image). The answer includes `images`. The author can delete the comment.
- When a comment is deleted (by the author, or by a moderator or admin), its image file is deleted too and `images` becomes `[]` in the placeholder.
- The 30 comments per hour limit counts comments with images the same way.

### Link thumbnails
`post` and `PostSummary` get `linkPreview`, `null` unless `linkUrl` is a YouTube link:
```json
"linkPreview": { "provider": "youtube", "type": "video", "thumbnailUrl": "https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg" }
```
The frontend shows the thumbnail with a play icon, and the click opens `linkUrl`.

---

## 15. Saved posts and saved comments (Phase 5)

Group decision (2026-12-15): build **save/bookmark posts** and **save comments** now. Built and tested 2026-12-19 (the rules below are agreed; saving needs a school-verified account).

### Rules
1. Saving is **private**: only you see what you saved. Nobody else can tell.
2. Only a **school-verified** user can save (`403 SCHOOL_NOT_VERIFIED` otherwise; decided 2026-12-15). Removing a save (`DELETE`) needs no school verification.
3. You can save a post only if you can see it as a normal reader: **approved and not deleted** (`404` otherwise). You can save a comment only if it is **live** (not deleted) under an approved post. You may save your own posts and comments.
4. Saving twice, or removing something you did not save, is **not an error** (the calls are idempotent).
5. If a saved post stops being visible (edited back to `pending`, rejected, or deleted) or a saved comment is deleted, it **disappears from your list**. The save is kept: when the post is approved again, it is back in your list.
6. Limit: **200 saved posts** and **200 saved comments** per user (`409 CONFLICT` for the 201st; remove one first).
7. **Rate limit:** 200 save or unsave actions per hour per user (`429 RATE_LIMITED`).

### Endpoints
- `PUT /posts/:id/save` 🔒 → `200` `{ "saved": true }`
- `DELETE /posts/:id/save` 🔒 → `200` `{ "saved": false }`
- `PUT /comments/:id/save` 🔒 → `200` `{ "saved": true }`
- `DELETE /comments/:id/save` 🔒 → `200` `{ "saved": false }`
- Errors: `403 SCHOOL_NOT_VERIFIED` (only `PUT`), `404 NOT_FOUND` (not visible, deleted, bad id), `409 CONFLICT` (limit), `429 RATE_LIMITED`. `DELETE` also answers `200` when nothing was saved, and works on a post that is no longer visible.

### Lists (newest saved first, 20 per page)
- `GET /saved/posts?page=1` 🔒 → `{ "items": [ ...PostSummary, each with "savedAt" ], "page": 1, "pageSize": 20, "total": 7 }`
- `GET /saved/comments?page=1` 🔒 → `{ "items": [ ...comment, each with "savedAt" and "post": { "id": 31, "title": "..." } ], "page": 1, "pageSize": 20, "total": 3 }` (same item shape as the profile Comments tab)
- Only visible items are listed (rule 5); `total` counts only those.

### New field `saved`
Every `post`, `PostSummary` and live `comment` gets `saved` (`true` or `false`, for the logged-in viewer). Deleted comment placeholders have `saved: false`. `previewComment` has `saved` too.

---

## 16. Reports (Phase 6)

Group decisions (Ivan, 2026-12-20): build **reporting posts and comments** together with the **moderators' report queue** (delete or dismiss). Warnings and bans stay in Phase 7. Agreed on 2026-12-20 (round A1 done); built 2026-12-20 to 2026-12-24 (rounds B1 to B3).

### Rules
1. **Who can report:** a logged-in, **school-verified** user (`403 SCHOOL_NOT_VERIFIED`).
2. **What can be reported:** an **approved, not deleted** post, or a **live** comment under an approved post (`404` otherwise). You cannot report your own post or comment (`403 FORBIDDEN`).
3. **Reasons** (fixed list): `spam`, `harassment`, `inappropriate`, `misinformation`, `off_topic`, `other`. `details` is optional text up to 500 characters, **required when the reason is `other`**.
4. **One report per person per item** while it is open: reporting again gives `409 CONFLICT`. After the moderators decided, the same person may report the same item again.
5. **The server decides who receives the report:** the **post's department** (`posts.department_id`), for a post and for a comment under it (decision 17). The client never sends a department.
6. **Rate limit:** 10 reports per hour per user (`429 RATE_LIMITED`), only successful ones count.
7. **Reporters stay anonymous:** the API never shows who reported, not even to moderators. The reported author is never told about a report.

### Endpoints
- `POST /posts/:id/report` 🔒 and `POST /comments/:id/report` 🔒, body `{ "reason": "spam", "details": "optional" }` → `201` `{ "reported": true }`
- Errors: `400 VALIDATION_ERROR` (`fields.reason`, `fields.details`), `403 SCHOOL_NOT_VERIFIED`, `403 FORBIDDEN` (own content), `404 NOT_FOUND`, `409 CONFLICT` (you already have an open report on it), `429 RATE_LIMITED`.

### Moderator queue 🧑‍⚖️
Same department wall as the post queue: a moderator sees reports of **their own department**, an admin sees all (and may add `?department=CS`). Another department's report behaves as if it does not exist (`404`).

#### GET `/moderation/reports?status=open|closed&page=1`
- `open` (default): **one row per reported item**, oldest first, with how many people reported it. `closed`: every decided report, newest decision first.
- Items whose content is no longer visible (author deleted it, post back to pending, comment deleted) are not listed in `open`.
- `200`
```json
{
  "items": [
    {
      "id": 17,
      "targetType": "comment",
      "comment": { "...comment fields...": "...", "post": { "id": 31, "title": "An easier way to understand binary numbers" } },
      "post": null,
      "department": { "id": 1, "code": "CS", "name": "Computer Science Department" },
      "reportCount": 3,
      "reasons": { "spam": 2, "harassment": 1 },
      "details": ["Keeps posting the same link."],
      "firstReportedAt": "2026-12-20T08:00:00.000Z"
    }
  ],
  "page": 1, "pageSize": 20, "total": 4
}
```
- For `targetType: "post"`, `post` holds a PostSummary and `comment` is `null`. `details` holds up to 5 of the newest non-empty texts.
- `closed` rows also have `decision` (`removed` or `dismissed`), `decidedBy { id, username }`, `decidedAt` and `note`.
- `400 VALIDATION_ERROR` (`fields.status`), `403 FORBIDDEN`.

#### PATCH `/moderation/reports/:id`
`:id` is the `id` of a row of the open list. The decision closes **all open reports of that same item** at once.
```json
{ "decision": "remove", "note": "Insulting another student." }
```
- `decision`: `remove` or `dismiss`. `note` optional, up to 500 characters.
- `remove` on a **comment**: the comment is deleted with the Round D logic (placeholder, `deletedBy: "moderator"`, pin cleared, image file removed).
- `remove` on a **post**: the post is set to `rejected` with the `note` (**required** for a post, `400 fields.note`), and a review record is saved. The author sees the note and may correct and resubmit. Nothing is hard deleted.
- `dismiss`: the reports are closed and the content stays.
- `200` → `{ "closed": 3, "decision": "removed" }`
- `404 NOT_FOUND` (missing or other department), `409 CONFLICT` (already closed, or the content is no longer visible).

## 17. Blocking users (Phase 6)

Group decision (Ivan, 2026-12-20): blocking **hides the user from you AND stops them from reaching you**. Agreed on 2026-12-20 (round A1 done); built 2026-12-28 (rounds C1 to C3).

### Rules
1. **Blocking is private.** The blocked user is not told. Blocking needs no school verification.
2. You cannot block yourself or an admin (`400`). You may block anyone else, also moderators (their moderator powers are not affected).
3. **What the blocker no longer sees:** the blocked user's **posts** in the feed (new and popular), organization feeds, search posts and saved posts; the blocked user in **search users**; and their **comments**, which show as a placeholder (`blocked: true`, no text, no author, replies stay in place, like a deleted comment). A `previewComment` never comes from a blocked user. Saved posts and saved comments of blocked users are left out of the Saved lists. Every comment has a `blocked` field (`false`, or `true` for the placeholder below). If the pinned comment is hidden this way, `pinnedCommentId` is `null`. The blocked user's profile still opens (so you can unblock), but its Posts tab is empty and the user has `blockedByMe: true`.
4. **What the blocked user can no longer do toward the blocker:** comment on the blocker's posts, reply to the blocker's comments, and vote on the blocker's posts and comments: `403 FORBIDDEN` ("You can't interact with this user."). Removing an old vote still works. The blocked user can still **see** the blocker's public content.
5. Moderators and admins are **not** affected by blocks: moderation lists, the moderator queue, and the report queue show everything. Guests (`GET /public/posts`) are not affected.
6. Limit: 200 blocked users per user (`409 CONFLICT`). Rate limit: 60 block or unblock actions per hour per user.
7. Counts (`score`, `commentCount`) stay the same for everyone.

### Endpoints
- `PUT /users/:username/block` 🔒 → `200` `{ "blocked": true }`. Idempotent. `400` (yourself or an admin), `404` (unknown, deleted or unverified user), `409` (limit), `429`.
- `DELETE /users/:username/block` 🔒 → `200` `{ "blocked": false }`. Idempotent.
- `GET /blocks?page=1` 🔒 → `{ "items": [ { "id": 5, "username": "x", "displayName": "X", "avatarUrl": null, "blockedAt": "..." } ], "page": 1, "pageSize": 20, "total": 2 }` (newest first; for the blocked-users settings page)
- `GET /users/:username` (login still not required) gets `blockedByMe` inside the `user` object: `true` if the logged-in viewer blocked that user, `false` otherwise and for guests. When it is `true`, `GET /users/:username/posts` answers an empty list (`total: 0`).

### Comment placeholder for a blocked author
```json
{ "id": 205, "postId": 31, "parentId": null, "body": null, "deleted": false, "deletedBy": null, "blocked": true, "pinned": false, "author": null, "images": [], "score": 0, "myVote": null, "saved": false, "createdAt": "..." }
```

## 18. Warnings and bans (Phase 7)

Group decisions (Ivan, 2027-01-01): a ban makes the user **read-only**; **moderators warn and give temporary bans, only admins give permanent bans and unban**; a warning is **recorded and shown to the user** (no automatic ban); temporary bans last **1, 3, 7 or 30 days**. Everything else below is **[DEFAULT]**, to confirm in round A1.

### Rules
1. **Who can be sanctioned by whom.** An admin can warn or ban anyone except admins and themselves. A moderator (🧑‍⚖️) can warn or temporarily ban only users whose **registered course belongs to the moderator's department** (the same wall as everywhere else: a user of another department, or a user with no course, answers `404 Not found`). A moderator cannot sanction another moderator (`403 FORBIDDEN`: only admins can). Nobody can sanction themselves (`400`), and admins cannot be sanctioned (`400`).
2. **A reason is required** for warnings and bans (the note on an unban is optional). Reason: 1 to 500 characters (`400 fields.reason`).
3. **Warning.** Saved with the reason, who issued it and when. The warned user sees it in their account (`GET /warnings`) and can mark it as read. The server does **not** force the user to read it (the frontend shows a notice), and warnings never create a ban by themselves.
4. **Ban.** `type: "temporary"` needs `days` (1, 3, 7 or 30; `400 fields.days` otherwise); `type: "permanent"` is admin only (`403 FORBIDDEN` for a moderator). A temporary ban ends by itself at `expiresAt`; nothing needs to run in the background. Only one ban can be active per user: a second ban answers `409 CONFLICT`, except that an admin may give a permanent ban to a user who has an active temporary ban (the temporary one is closed and marked lifted).
5. **Unban** is admin only. It ends the active ban now (optional `note`), whether temporary or permanent. Unbanning a user with no active ban: `404`.
6. **What an active ban does (read-only).** The user can still log in, read everything they could read, change their password and profile, delete their own posts and comments, remove their own votes, saves and blocks, mark warnings as read, log out and delete their account. They **cannot**: create or edit posts, create or edit comments, pin a comment, vote, save, report, block, or use moderator actions (a banned moderator is locked out of the moderation screens too). Those requests answer `403` with the existing code `ACCOUNT_BANNED` (already in the error table, now with extra detail):
```json
{ "error": { "code": "ACCOUNT_BANNED", "message": "Your account is banned until 2027-01-08.", "ban": { "type": "temporary", "reason": "Repeated spam", "expiresAt": "2027-01-08T09:00:00.000Z" } } }
```
(`expiresAt` is `null` for a permanent ban. The `ban` key sits inside `error`, next to `message`.) **Change from Phase 1:** `ACCOUNT_BANNED` used to mean "cannot log in". A banned user can now log in and `GET /auth/me` works (read-only mode), so the login 403 and the `/auth/me` 401 for banned accounts no longer happen for these bans. The `users.status` column is not used for bans; bans live in their own table.
7. `GET /auth/me` gets two new fields: `ban` (`null`, or `{ type, reason, createdAt, expiresAt }` while a ban is active) and `unreadWarnings` (number).
8. **History is kept.** Warnings and bans are never deleted; they stay after the user or the moderator's office is gone. The staff see them in the user's record below.
9. Rate limit: 60 warnings and bans per hour per staff member (only successes count).

### Endpoints
- `POST /moderation/users/:username/warnings` 🧑‍⚖️ with `{ "reason": "Please stop posting off-topic ads." }` → `201` a **warning** (staff view below). `400`, `403`, `404`, `429`.
- `POST /moderation/users/:username/bans` 🧑‍⚖️ with `{ "type": "temporary", "days": 7, "reason": "..." }` or `{ "type": "permanent", "reason": "..." }` → `201` a **ban** (staff view below). `400`, `403` (permanent as a moderator, or a moderator target), `404`, `409`, `429`.
- `POST /moderation/users/:username/unban` 🛡️ with `{ "note": "Appeal accepted." }` (note optional) → `200` the ended ban. `404` if the user has no active ban.
- `GET /moderation/users/:username` 🧑‍⚖️ (same wall as rule 1) → the user's moderation record:
```json
{
  "user": { "id": 7, "username": "ana", "displayName": "Ana", "avatarUrl": null, "role": "student", "status": "active", "course": { "code": "BSCS", "name": "..." } },
  "activeBan": null,
  "warnings": [],
  "bans": []
}
```
`warnings` and `bans` are the full history, newest first (no paging).
- `GET /warnings` 🔒 → `{ "items": [ { "id": 3, "reason": "...", "createdAt": "...", "readAt": null } ] }` (the caller's own warnings, newest first; the issuer is not shown to the user).
- `PUT /warnings/:id/read` 🔒 → `200` `{ "read": true }`. Idempotent. `404` for a warning that is not yours. Works while banned.

### Objects (staff view)
- **Warning:** `{ "id": 3, "reason": "...", "createdAt": "...", "readAt": null, "issuedBy": { "id": 2, "username": "pres" } }`
- **Ban:** `{ "id": 4, "type": "temporary", "status": "active", "reason": "...", "createdAt": "...", "expiresAt": "...", "issuedBy": { "id": 2, "username": "pres" }, "liftedAt": null, "liftedBy": null, "liftNote": null }`. `status` is `active`, `expired` (time ran out) or `lifted` (an admin ended it).

---

## 19. Admin dashboard (Phase 7)

All endpoints here are 🛡️ (admin only) and **[DEFAULT]**. Lists are 20 per page (`?page=`), shaped `{ items, page, pageSize, total }`.

- `GET /admin/stats` → counts for the dashboard cards:
```json
{
  "users": { "total": 120, "students": 100, "teachers": 18, "admins": 2, "newLast7Days": 6, "banned": 1 },
  "posts": { "pending": 4, "approved": 80, "rejected": 7, "newLast7Days": 12 },
  "comments": { "total": 310, "newLast7Days": 40 },
  "reports": { "open": 3 },
  "sanctions": { "activeBans": 1, "warningsLast30Days": 5 }
}
```
- `GET /admin/users?q=ana&role=student|teacher|admin&status=active|deleted&banned=true&page=1` → users with `id, username, displayName, email, role, status, emailVerified, schoolVerified, course, activeBan, warningCount, createdAt` (`q` searches username, display name and email; `400` on bad filter values). Warn, ban and unban use section 18.
- `GET /admin/bans?page=1` → the banned-user list: users with an **active** ban, newest ban first: `{ "user": { id, username, displayName, avatarUrl }, "ban": { ... } }`.
- `GET /admin/posts?status=pending|approved|rejected|all&q=&department=CS&page=1` → posts of every department (PostSummary + `department` + latest `review`); default `all`. Deciding pending posts is still `PATCH /moderation/posts/:id`.
- `POST /admin/posts/:id/remove` with `{ "note": "Required reason" }` → removes a **published** post: it becomes `rejected` and a `post_reviews` row records who and why (same as a report `remove`; the author can fix and resubmit). `400` without a note, `404` unknown post, `409` if the post is not `approved`.
- `GET /admin/comments?q=&department=CS&page=1` → live comments of approved posts, newest first (`post { id, title }`, author, `body`); deleting stays `DELETE /moderation/comments/:id` (admins pass every wall).
- **Reports:** nothing new. The admin uses `GET /moderation/reports` and `PATCH /moderation/reports/:id` (an admin sees every department, optional `?department=`).
- `GET /admin/history?type=post_review|report|comment_removal|warning|ban|unban&page=1` → one timeline of all moderation actions, newest first: `{ "type": "warning", "at": "...", "by": { id, username }, "target": { "user": {...} | "post": {id,title} | "comment": {id,postId} }, "detail": "reason or note" }`. Built by reading the existing tables (`post_reviews`, `reports`, `comments`, `user_warnings`, `user_bans`), so past actions from earlier phases appear too.

---

## Frontend pages this contract supports

| Page | Route | Endpoints |
|---|---|---|
| Register | `/register` | `GET /courses`, `POST /auth/register` |
| Login | `/login` | `POST /auth/login` |
| Verify email | `/verify-email?token=` | `POST /auth/verify-email`, `POST /auth/resend-verification` |
| Forgot password | `/forgot-password` | `POST /auth/forgot-password` |
| Reset password | `/reset-password?token=` | `POST /auth/reset-password` |
| Profile (view) | `/u/:username` | `GET /users/:username`, `GET /users/:username/posts`, `GET /users/:username/comments` (owner, department moderators, admins) |
| Edit profile / settings | `/settings` | `PATCH /users/me`, `GET /courses`, avatar, `change-password`, `DELETE /users/me` |
| Get verified | `/settings/verification` | `POST /verification-requests`, `GET /verification-requests/me` |
| Homepage (all approved posts, filter by organization) | `/` | `GET /posts`, `GET /organizations`, vote endpoints |
| Organization page | `/organizations/:code` | `GET /organizations/:code`, `GET /posts?organization=...&sort=...` |
| Search results | `/search?q=` | `GET /search/posts`, `GET /search/users`, `GET /search/organizations` |
| Saved (posts and comments tabs) | `/saved` | `GET /saved/posts`, `GET /saved/comments`, save endpoints |
| Moderation: reports | `/moderation/reports` | `GET /moderation/reports`, `PATCH /moderation/reports/:id` |
| Blocked users (settings) | `/settings/blocked` | `GET /blocks`, `PUT` and `DELETE /users/:username/block` |
| Moderation: user record (warn, ban) | `/moderation/users/:username` | `GET /moderation/users/:username`, `POST .../warnings`, `POST .../bans`, `POST .../unban` (admin) |
| My warnings | `/settings/warnings` | `GET /warnings`, `PUT /warnings/:id/read` |
| Admin: dashboard | `/admin` | `GET /admin/stats` |
| Admin: users, banned users | `/admin/users`, `/admin/bans` | `GET /admin/users`, `GET /admin/bans` |
| Admin: posts, comments, history | `/admin/posts`, `/admin/comments`, `/admin/history` | `GET /admin/posts`, `POST /admin/posts/:id/remove`, `GET /admin/comments`, `GET /admin/history` |
| Guest preview (not logged in) | `/` when logged out | `GET /public/posts` |
| Post detail | `/posts/:id` | `GET /posts/:id`, `GET` and `POST /posts/:postId/comments`, `PATCH` and `DELETE /comments/:id`, `PUT` and `DELETE /posts/:postId/pinned-comment`, votes, `DELETE /moderation/comments/:id` |
| New / edit post | `/posts/new`, `/posts/:id/edit` | `POST /posts`, `PATCH /posts/:id`, `GET /organizations` |
| My posts (pending, approved, rejected) | `/my-posts` | `GET /posts/mine`, `DELETE /posts/:id` |
| Moderation queue | `/moderation` | `GET /moderation/posts`, `GET /moderation/posts/:id`, `PATCH /moderation/posts/:id`, `GET /organizations` |
| Admin: verification queue | `/admin/verifications` | the two `/admin/verification-requests` endpoints |
| Admin: moderators | `/admin/moderators` | `GET /admin/departments`, `PUT` and `DELETE .../moderators/:office` |

## Decisions

1. **Email verification** uses any active email (Gmail etc.). A verification link is emailed on registration and the user must click it before logging in.
2. **School verification** is separate: the user submits their school ID and an admin approves it. Only school-verified users can post.
3. **First admin:** register and verify a normal account, then run `node scripts/makeAdmin.js <username>` in the `server` folder. It is not created through the API.
4. **Organizations** are five fixed academic classifications (BS Computer Science, BS Criminology, BS Business Administration, BS Accountancy, BS Education), maintained by the system/admin. They are not communities: no membership, no groups, no separate spaces.
5. **Everyone sees all approved posts**, whatever their course. The homepage can be filtered by organization.
6. **Profile:** each user has a registered course, school year and year level, shown on hover over the author's name or picture. They never limit what a user can see.
7. **Media:** one image and/or one external link per post. No video or audio uploads.
8. **Mandatory moderation:** every post starts as `pending` and is hidden until approved.
9. **Moderators** are the President and Vice President of each of the five departments, routed by the **author's registered course**, not by the organization tag. The server decides; the client can't override it.
10. **Moderator powers:** approve, reject, and correct the organization tag. Every decision is recorded with the moderator, the time and an optional note.
11. **Moderators may review their own posts.** They are responsible representatives, so there is no self-review restriction. Every decision is still recorded, so a self-review stays visible.
12. **Votes on posts and comments** (one per user per item). Commenting and voting need the same checks as posting (school-verified), but no registered course.
13. **Deleting a comment** removes the text and the author's name but keeps the replies. Moderators and admins can delete inappropriate comments.
14. **Browsing all comments of one person** is limited to the person, the moderators of their department, and admins (2026-12-01).
15. **Guest preview** (`GET /public/posts`) is part of Phase 3 (2026-11-30).
16. **Pinned comment** (2026-12-03): only the post's author pins; one per post; any comment, top-level or reply.
17. **Moderator comment deletion** (2026-12-08): decided by the **post's department**, not the comment writer's course. In the reporting phase, reported comments must appear directly in the moderators' report requests (queue of the post's department), where they can delete the comment or dismiss the report.
18. **Guest preview privacy** (2026-12-08): visitors who are not logged in may see the author's `displayName` and course code, and the `excerpt`, but never `username`, avatar, full body, link, image or comments.
19. **Feed order** (2026-12-10, group): newest first stays the default; "popular" is the second order (`?sort=popular`) and covers only the last 7 days. Search puts title matches first.
20. **Phase 5 scope** (2026-12-11, group): media first and also on comments; hide posts is NOT built; tags/flairs and categories are skipped for now; save/bookmark, save comments, polls and spoiler marking come after media (order to be decided).
21. **Save/bookmark** (2026-12-15, group): posts and comments can be saved privately and listed on a Saved page (section 15, defaults to confirm).

22. **Reports** (2026-12-20, group): posts and comments can be reported by school-verified users; the moderators of the post's department decide in a report queue (delete or dismiss). Warnings and bans stay in Phase 7 (section 16, defaults to confirm).
23. **Blocking** (2026-12-20, group): a block hides the user from the blocker and also stops the blocked user from commenting, replying and voting toward the blocker (section 17, defaults to confirm).
24. **Warnings and bans** (2027-01-01, group): a ban is read-only (the user can still log in and read); moderators warn and give temporary bans (1, 3, 7 or 30 days) only to users of their own department, admins give permanent bans and unban; a warning is recorded and shown to the user, with no automatic ban (section 18). The admin dashboard is section 19.

### Assumptions to confirm (CONFIRMED)

- **Viewing posts requires a login** (rule: "visible to every registered user"). The only exception is the short guest preview, `GET /public/posts` (section 11).
- **Teachers** register a course (their department) and may post; they have no school year or year level.
- **School year** means the academic year, written `2026-2027`.
- **Editing an approved post** sends it back to `pending`.
- Course codes, department names and organization names in the seed data are placeholders; use the school's official ones.
- **Admins** can moderate every department. Moderators may also approve or reject their own posts (see Decision 11).