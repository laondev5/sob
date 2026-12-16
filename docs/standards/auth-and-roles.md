# Auth, Roles & Account Lifecycle

## 1. Lifecycle

```
Applicant (no account) → submits application → reviewed
  ├─ Rejected → "Unsuccessful" email (no account created)
  └─ Admitted → user record (status: invited) + unique reg ID + single-use activation link (24h)
                → student sets password (or magic link) → email verified → status: active
                → student signs in → student portal
```

- Applicants never have accounts; they track status with **email + reference number**.
- A `user` row is created only on admission. This keeps the auth surface small.
- Activation token: random 32 bytes, stored hashed, bound to user + purpose + expiry; single use.
- Never email a plaintext password. Ever.

## 2. Roles & permissions

Roles are `student`, `instructor`, `admin`, `reviewer` and `super_admin`. Staff roles (`admin`,
`super_admin`, `reviewer`) use `/admin/sign-in` and home `/admin`; instructors use
`/instructor/sign-in` and home `/instructor` — a separate door and dashboard, same Better Auth
session. `src/proxy.ts` redirects `/instructor/*` unauthenticated to the instructor sign-in and
keeps non-staff out of `/admin/*`; `homeFor()` in `src/lib/session.ts` is the single map.

| Capability | Student | Instructor | Admin | Super Admin |
|---|---|---|---|---|
| View own profile/records | ✅ | — | — | — |
| View own cohort roster | — | ✅ (own months) | ✅ | ✅ |
| Check in to class | ✅ | — | — | — |
| Submit assignment / assessment | ✅ | — | — | — |
| Grade assignment | — | ✅ (own months) | ✅ | ✅ |
| Create/edit modules, materials, sessions | — | ✅ (own months) | ✅ (all) | ✅ (all) |
| Connect own Gmail for Meet | — | ✅ (own account) | ✅ (own account) | ✅ (own account) |
| Act as an instructor (`?as=`) | — | — | ✅ | ✅ |
| Manage instructor accounts | — | — | ✅ (delete: super admin) | ✅ |
| Review applications / admit | — | — | ✅ | ✅ |
| Correct attendance | — | — | ✅ (audited) | ✅ |
| Publish assessments & results | — | — | ✅ | ✅ |
| Manage emails / news / certificates | — | — | ✅ | ✅ |
| Manage admins, settings, retention | — | — | — | ✅ |
| View audit log | — | — | ✅ | ✅ |

- Enforced with `requireRole(...)` server-side; the UI additionally hides forbidden actions.
- Student record access always scoped by session user id. Instructor scope by module assignment
  (`modules.instructorId`) through `teachingScope()`; staff may pass `?as=<instructorUserId>` to work
  as a named instructor or act as themselves. Every action re-derives the scope from the session —
  never from the URL alone.
- Instructor accounts are created at `/admin/instructors`; there is no self-signup. Deleting one is
  refused while it still owns a course month or hosts a class. Creating one sends the
  `instructor_welcome` email (through `email/send.ts`, logged to `email_log`); the welcome email
  never contains the password — the admin shares the temporary password directly, and the row's
  "Welcome email" button resends it. A new account, or one whose password an admin reset, carries
  `user.mustChangePassword: true`: the instructor layout at `/instructor` replaces the workspace
  with a "Choose your own password" card until `ChangePasswordForm initial` succeeds and
  `passwordChangedAction` clears the flag (audited as `account.password_changed`).
- Super admin destructive actions (delete cohort, purge data) require typed confirmation + audit.

## 3. Sessions

- Better Auth session table; httpOnly secure cookies; rolling 7-day idle expiry, 30-day absolute.
- Sign out everywhere on password change; revoke sessions on role change / deactivation.
- Admin 2FA (TOTP) required before production launch. Recovery codes hashed.
- Suspicious login notifications by email (new device).

## 4. Password & recovery

- Min 10 chars, zxcvbn score ≥ 3, block top-1000 passwords. Argon2id.
- Reset flow: email → single-use token (1h) → set new password → revoke other sessions.
- Admin-issued instructor passwords are temporary by construction: `mustChangePassword: true` on
  create or on an admin password edit forces the account to choose its own password at first
  sign-in, and the admin list shows a "Password change pending" badge until it does. An instructor
  who never received the temporary password uses "Reset your password" on `/instructor/sign-in`.
- Rate-limit reset and activation requests; generic responses prevent account enumeration.

## 5. Data isolation tests (must pass)

- Student A cannot fetch Student B's attendance/attempt/result by changing an ID.
- Facilitator cannot read modules they don't own.
- Admin cannot access super-admin settings.
- Signed document URLs expire and are not guessable.
- Tracking endpoint requires both email and reference (no enumeration).
