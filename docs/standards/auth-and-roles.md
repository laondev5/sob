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

| Capability | Student | Facilitator | Admin | Super Admin |
|---|---|---|---|---|
| View own profile/records | ✅ | — | — | — |
| View own cohort roster | — | ✅ (own modules) | ✅ | ✅ |
| Check in to class | ✅ | — | — | — |
| Submit assignment / assessment | ✅ | — | — | — |
| Grade assignment | — | ✅ (own modules) | ✅ | ✅ |
| Create/edit modules & sessions | — | view | ✅ | ✅ |
| Review applications / admit | — | — | ✅ | ✅ |
| Correct attendance | — | — | ✅ (audited) | ✅ |
| Publish assessments & results | — | — | ✅ | ✅ |
| Manage emails / news / certificates | — | — | ✅ | ✅ |
| Manage admins, settings, retention | — | — | — | ✅ |
| View audit log | — | — | ✅ | ✅ |

- Enforced with `requireRole(...)` server-side; the UI additionally hides forbidden actions.
- Student record access always scoped by session user id. Facilitator scope by module assignment.
- Super admin destructive actions (delete cohort, purge data) require typed confirmation + audit.

## 3. Sessions

- Better Auth session table; httpOnly secure cookies; rolling 7-day idle expiry, 30-day absolute.
- Sign out everywhere on password change; revoke sessions on role change / deactivation.
- Admin 2FA (TOTP) required before production launch. Recovery codes hashed.
- Suspicious login notifications by email (new device).

## 4. Password & recovery

- Min 10 chars, zxcvbn score ≥ 3, block top-1000 passwords. Argon2id.
- Reset flow: email → single-use token (1h) → set new password → revoke other sessions.
- Rate-limit reset and activation requests; generic responses prevent account enumeration.

## 5. Data isolation tests (must pass)

- Student A cannot fetch Student B's attendance/attempt/result by changing an ID.
- Facilitator cannot read modules they don't own.
- Admin cannot access super-admin settings.
- Signed document URLs expire and are not guessable.
- Tracking endpoint requires both email and reference (no enumeration).
