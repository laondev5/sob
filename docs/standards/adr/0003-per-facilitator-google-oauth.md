# ADR 0003 — Per-facilitator Google OAuth for Meet, not a service account

- Status: accepted (owner decision, 5 Dec 2026)
- Supersedes: the service-account approach in `docs/standards/integrations-google-meet.md` §1 (pre-5 Dec 2026)
  and the "Calendar API service account" line in AGENTS.md §3

## Context

Live classes are delivered on Google Meet. The original design used one Google Cloud **service
account** with domain-wide delegation, creating every class on a school calendar
(`classes@pigd.org`) and pasting the resulting Meet link onto the class. That plan assumed a
Workspace tenant the programme does not have.

The owner rejected it directly:

> "NOT FOR THE LIVE CLASS: EACH TEACHER WILL NEED TO CONNECT WITH THEIR GMAIL BECAUSE THEY WILL BE
> USING GOOGLE MEET FOR THE CLASS"

The reason is not stylistic. Facilitators are external academics — a professor at one university, a
consultant with a personal Gmail. They have no PIGD Workspace account to delegate into, and they
will not teach a class whose room they cannot see, control or recover.

A service account specifically cannot produce what is needed here:

1. **Ownership.** A Meet space created by `classes@pigd.org` belongs to that account. The person
   actually teaching is a guest in their own classroom: no host controls, cannot admit people from
   the waiting room, cannot see the attendance report Google keeps for the host.
2. **Domain-wide delegation is a Workspace feature.** Without a verified Workspace domain, DWA
   cannot impersonate anybody, so the "single account" plan silently becomes "one shared room
   owner for every class".
3. **Consent truth.** Students join a room hosted by an institution they have never met, rather
   than by the person whose name is on the reminder.
4. **Recovery.** When a class moves, the office needs the organiser to be able to fix it. If the
   organiser is a service account, only a PIGD superuser can — a shared credential in one person's
   hands, which is exactly the pattern AGENTS.md exists to avoid.

Per-user OAuth costs something the service-account design did not have to pay: the app now holds
**long-lived third-party credentials for named individuals**, which is a real and permanent
liability.

## Decision

Each facilitator connects their own Google account through the standard OAuth 2.0 authorisation-code
flow, and a class's Meet room is created on that account.

- One OAuth client of type **Web application** (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`). No
  service account, no JSON key file, no domain-wide delegation, no Workspace requirement.
- Scopes: `calendar.events`, `openid`, `email`, `profile`. Calendar event creation is the only
  Google capability used; no read of the person's calendar.
- One `google_connections` row per user, unique on `userId`. Tokens are sealed with AES-256-GCM
  (`src/lib/google/crypto.ts`) under `GOOGLE_TOKEN_KEY`, falling back to HKDF over
  `BETTER_AUTH_SECRET`.
- `class_sessions.host_user_id` records whose Gmail a room belongs to;
  `meet_event_id` / `meet_conference_id` make a reschedule patch the same room rather than create
  a new one.
- The connect flow is `/api/google/connect` → Google → `/api/google/callback`, with an HMAC-signed
  state, an OIDC nonce mirrored into a cookie, and a `returnTo` allow-list.
- `send=none` on every Calendar write. The portal stays the only notification channel
  (ADR-consistent with `docs/standards/notifications.md`); students are never added as attendees.
- A hand-pasted Meet URL remains supported as an escape hatch, and is explicitly *not* ours to
  edit: no `meet_event_id` means no patch, ever.

## Consequences

**Accepted costs**

- The platform stores refresh tokens for real people's Google accounts. Losing `GOOGLE_TOKEN_KEY`
  (or `BETTER_AUTH_SECRET`, when it is the fallback) plus the database would let an attacker mint
  Calendar access as each facilitator. This is why the seal exists and why `GOOGLE_TOKEN_KEY` is
  set separately in production.
- Every facilitator must perform a one-time browser consent. Someone who never connects cannot have
  their class linked automatically, so the UI has to say so plainly rather than fail quietly.
- Connection state is per-person and can rot independently: a password change or a revoked consent
  breaks one teacher, not the tenant. Handled by `needsAttention` plus one deduped notification per
  person per day.
- Re-authorisation is required whenever the token key rotates. There is no way to migrate a bundle
  sealed under a key we no longer hold.

**Gained**

- The teacher is the organiser: host controls, the waiting room, the attendance report and a
  calendar entry they can fix without calling the office.
- No PIGD-wide Google credential exists to leak, and no shared password is in anyone's hands.
- Works for a facilitator who has never heard of PIGD's domain, which is most of them.
- A class's link has an audit trail with a name attached to it.

## Alternatives considered

- **Service account + domain-wide delegation** — the previous decision. Rejected: needs a Workspace
  domain the programme does not own, and produces rooms the teacher does not control.
- **Google Meet "meet.google.com/xxx" codes invented by the app** — rejected outright. A patterned
  code is a guess at an address that may already belong to someone else, which would send a cohort
  into a stranger's meeting. Only a URL returned by the Calendar API is trusted.
- **A school Workspace account that the office drives, with facilitators as guests** — rejected:
  reproduces the ownership problem, and adds a login-and-join step for whoever holds the credential.
- **Per-student Google OAuth (each student also connects)** — rejected as scope creep with no
  benefit: students only need the link. Adding them as Calendar attendees would leak the roster
  into a third party and send 200+ invitations per class the office cannot recall.
- **Zoom / Jitsi / a self-hosted room** — allowed by the requirements document but out of scope
  here. Everything except the link source is already abstracted behind `meetUrl` and `meet_event_id`;
  a second provider would be a new `src/lib/<provider>/` plus a `hostProvider` field on the class.

## Guardrails

- `google_connections.sealed` is never selected into a page, a component prop, an action result or
  an audit row. Only `googleConnection()`'s UI-safe view leaves the service layer.
- No code path may create a class's room on a different account than `host_user_id`. Falling back
  to the clicking admin because the intended host has not connected is a bug, not a convenience.
- Calendar writes always pass `send=none`, and never pass student emails as attendees.
- A Google failure can never fail a timetable save. The class writes, the Meet result is reported
  separately.
- Only staff may connect, and only staff may provision or drop a room; the connect route redirects
  a non-staff member to `/portal?google=not_staff` instead of starting a flow that would be refused
  at the callback.
- The stored Meet URL is re-checked against `isGoogleMeetUrl()` on render as well as on write, so a
  row edited directly in the database cannot inject an off-site link into a student page.
