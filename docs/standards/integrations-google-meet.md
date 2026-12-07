# Google Meet Integration (live classes)

Every class in the School of Biodiversity is live on Google Meet. The platform must **create,
store, display and keep correct** those links; students join from the portal calendar, the
reminder emails and the notification bell.

> **Superseded 5 Dec 2026.** This document previously specified a single Google **service
> account** with domain-wide delegation, hosting every class on one school mailbox
> (`classes@pigd.org`). That is no longer how it works and is not how it should work: a room
> created by a school account belongs to nobody who is actually teaching, so the facilitator
> cannot see it on their calendar, cannot control the room, and cannot recover it when a class
> moves. Each teacher now connects **their own Gmail**. See
> [ADR 0003](adr/0003-per-facilitator-google-oauth.md).

## 1. Approach — one OAuth connection per facilitator

Google is configured as an ordinary **Web application OAuth client**, not a service account.
A staff member authorises once through the browser and we hold a refresh token for them.

| Piece | Where |
|---|---|
| OAuth client config, scopes, redirect URI | `src/lib/google/config.ts` |
| Token encryption at rest (AES-256-GCM) | `src/lib/google/crypto.ts` |
| Signed, expiring `state` + OIDC `nonce` | `src/lib/google/state.ts` |
| Authorise URL, code exchange, refresh, revoke | `src/lib/google/oauth.ts` |
| Calendar event create / patch / read / delete | `src/lib/google/calendar.ts` |
| Meet URL allow-list (client-safe) | `src/lib/google/url-rules.ts` |
| Connection read/write, token lifecycle | `src/lib/services/google.ts` |
| Provisioning a class's room | `src/lib/services/meet.ts` |
| Connect / callback handlers | `src/app/api/google/{connect,callback}/route.ts` |
| Typed mutations (create link, disconnect, check) | `src/lib/actions/google.ts` |
| Connect card, per-class link button | `src/components/admin/{google-connect,meet-link}.tsx` |

Enabled API: **Google Calendar API**. Scopes requested
(`GOOGLE_SCOPES`): `calendar.events`, `openid`, `email`, `profile`. Nothing else is read from
the calendar; the only things stored are the event id, the conference id and the Meet URI that
the response hands back.

## 2. Connecting an account

1. `GET /api/google/connect?returnTo=/admin/timetable` — staff only. Anonymous users are sent to
   `/sign-in` with `next` set, so the connection survives the sign-in round trip.
2. `createState()` mints an HMAC-signed `{userId, returnTo, nonce}` and the same `nonce` is
   mirrored into a short-lived httpOnly cookie scoped to `/api/google`.
3. Google redirects to `GET /api/google/callback`, which verifies **in this order** and stops at
   the first failure: config present → no Google error → code present → state signature valid →
   session exists and `session.user.id === state.userId` → still staff → cookie nonce equals the
   state nonce → id-token nonce equals the state nonce.
4. `saveConnection()` seals the token bundle and upserts one `google_connections` row keyed by
   `userId` (unique index, so re-connecting replaces rather than accumulates).
5. The browser returns to `returnTo?google=<code>`.

`returnTo` is constrained server-side to an allow-list (`/admin/timetable`, `/admin/settings`) and
`safeReturn()` rejects anything not starting with a single `/`, so the callback can never be
turned into an open redirect.

**Only fixed reason codes travel in the URL** (`connected`, `denied`, `refused`, `bad_state`,
`bad_nonce`, `wrong_user`, `no_code`, `no_identity`, `storage`, `not_staff`, `not_configured`).
Google's own error description stays in the server log — it is attacker-influenced text heading
for a page that renders it. The timetable maps each code to a sentence; an unrecognised code
renders nothing.

### The refresh-token quirk that bites everyone

Google guarantees a `refresh_token` only on the **first** consent for a client/user pair. A later
re-consent returns an access token and no refresh token, which is silently useless an hour later.
`saveConnection()` therefore keeps the previous refresh token when the new response omits one, and
requests `access_type=offline&prompt=consent` so a re-connect is offered the chance to mint one.
If a connection ends up with no refresh token it is reported as `unusable` and the UI says to
disconnect and reconnect — never "something went wrong".

## 3. Creating and moving a meeting

`provisionOnto()` (`src/lib/services/meet.ts`) is the only path to a Meet link:

- **Host resolution.** A class records `hostUserId` — whose Gmail the room lives on. When the
  office schedules on someone's behalf, `resolveHost()` honours the named host only if that
  account exists, is staff and **has connected**. Otherwise the answer is
  "`X` has not connected Google yet", never a silent fallback to the clicking admin's account.
  An unhosted class is refused: a room belongs to a person.
- **Create** (`POST .../events?conferenceDataVersion=1&send=none`) with
  `conferenceData.createRequest.requestId = sob-<sessionId>-r<revision>` and
  `conferenceSolutionKey.type = "hangoutsMeet"`. A stable request id means Google returns the
  same space instead of minting a second one on a replay.
- **Move** (`PATCH`) sends `conferenceData: { conferenceId }` — the *existing* conference. A PATCH
  that re-sends a fresh `createRequest` asks for a second room on an event that already has one,
  so students would keep a link to a dead space.
- **Late link.** A space is sometimes provisioned after the response, so a `meetUrl: null` triggers
  exactly one `readClassEvent()` before anything is stored. Still nothing → "try again in a few
  seconds", not a half-written database row.
- **Cancel** (`dropMeet`) deletes the event on the host's calendar and clears the stored link.
  Students are notified *before* the room disappears.

`send=none` is deliberate on every write. `docs/standards/notifications.md` makes the portal the
only notification channel: a Google invitation would be a second, unauditable one that the office
cannot recall when a class moves. Students are **not** added as attendees for the same reason, and
because it would mean sending 200+ Gmail addresses to one calendar entry. Students get the link
from their own dashboard and email, and may add it to their personal calendar themselves.

## 4. Data & UX

`class_sessions` (see `src/lib/db/types.ts`):

| Field | Notes |
|---|---|
| `starts_at`, `ends_at` | Instants; `timezone` is `Africa/Lagos` (UTC+1 year-round) |
| `meet_url` | Always validated against the allow-list before it is stored or rendered |
| `meet_event_id` | Present only when *we* made the room — the marker for "ours to edit" |
| `meet_conference_id` | Lets a reschedule keep the same space |
| `host_user_id` | Whose Gmail the room is on |
| `meet_provisioned_at` | Distinguishes an API link from a hand-pasted one |

Behaviour:

- Saving a class with the Meet box ticked provisions the room **in the same action** — no waiting
  for a cron tick. The class save never depends on Google: if Google fails, the class still saves
  and the failure is reported as its own toast.
- A hand-pasted `meetUrl` is left completely alone — no event id means nothing for us to patch.
- Leaving `meetUrl` empty on an edit **keeps** the stored link. Erasing a published class's
  join link because someone fixed a typo in the title is the failure this rule exists to prevent.
- A class that already has a room and was just moved gets the room patched; the toast says so.
- `/portal/calendar` shows "Join" from 15 minutes before the start; check-in opens on its own
  schedule and is independent of Meet.
- Every create/update/delete/cancel is audited (`session.meet.create`, `session.meet.update`,
  `google.connect`, `google.disconnect`) with the host email and event id. Never a token.
- When a connection genuinely breaks, `markAttention(…, { alert: true })` writes one
  `notifications` document per person per day (`google:<userId>:attention:<date>`), which becomes
  both the bell item and the queued email. A read-only probe never alerts.

## 5. Security

- **Tokens are encrypted at rest.** `sealTokens()` stores `v1.<iv>.<tag>.<cipher>` (base64url,
  AES-256-GCM, 12-byte IV, 16-byte tag) built on a fresh random IV per write. The key comes from
  `GOOGLE_TOKEN_KEY` (32 bytes, hex or base64) or, failing that, HKDF-SHA256 over
  `BETTER_AUTH_SECRET` with a fixed info string. A database dump therefore hands over nothing a
  thief can use without the server environment.
- `openTokens()` returns `null` rather than throwing when the tag check fails. A rotated key reads
  as "not connected" instead of crashing every timetable page.
- `state`, the `nonce` cookie and the id-token `nonce` are compared with `safeEqual()`
  (length-checked, constant-time).
- The id token's signature is not verified because it arrived directly from Google's token
  endpoint over TLS — it is read only to learn *who* consented, and its `nonce` is still compared.
- The sealed column never reaches a component. UIs get `GoogleConnectionView`
  (`connected`, `email`, `scopes`, `needsAttention`, `eventsCreated`, `usable`) from
  `googleConnection()`.
- `src/lib/services/google.ts`, `src/lib/services/meet.ts` and everything in `src/lib/google/`
  is `server-only`. Only `url-rules.ts` is importable from a Client Component.
- Refreshing writes the new bundle back before it is returned, and `dropConnection()` revokes at
  Google *before* deleting the row. A Google outage does not block the local removal — but the
  person is told the revocation did not happen so they can do it from their own account settings.
- Both OAuth routes are `dynamic = "force-dynamic"`: never cached, never statically evaluated.
- Rate limits: 40 link operations per staff member per 10 minutes (`timetable:<id>`).
- No secret value is ever echoed into a page, a toast or an audit row. `redact: true` is set on
  both Google audit calls as well, so the scrubbing in `src/lib/audit.ts` is a second line rather
  than the only one.

**Two runbooks, because they are different emergencies.** A leaked `GOOGLE_CLIENT_SECRET` is a
Google-console action: create a new secret, deploy it, then have everyone reconnect — the old
refresh tokens die with the client secret, so the database rows are already inert. A leaked token
key is worse and is ours alone: every stored bundle becomes unreadable, so rotate
`GOOGLE_TOKEN_KEY`, deploy, and tell staff to reconnect. Never roll a key back to "recover" a
connection — a bundle sealed with a key you have just decided is compromised is exactly what you
are trying to invalidate.

## 6. Setup checklist

- [ ] Google Cloud project; **Calendar API enabled**
- [ ] OAuth consent screen: External. While it stays in **Testing**, only the addresses listed under
      *Test users* can connect. That is a dev convenience and not the plan: the owner's decision
      (7 Dec 2026) is to take the app through verification. Publishing without it is not production
      either — an unverified app using a restricted scope shows every facilitator a "hasn't been
      verified" warning and is capped at 100 new users in total. Steps and the CASA consequence are
      in [../runbook.md](../runbook.md) §11.
- [ ] Privacy policy URL, on the same domain as the home page and linked from it. `/privacy` and
      `/terms` exist since 7 Dec 2026 and are written from this codebase, not from a template; they
      need a lawyer's read before they are published as binding.
- [ ] OAuth client id + secret of type **Web application**
- [ ] Authorised redirect URIs, each one ending in **`/api/google/callback`** — the path
      `redirectUri()` derives in `src/lib/google/config.ts`, and the route that exists on disk.
      `…/api/auth/google/callback` is a 404, so a Console entry written that way makes the flow die
      inside Google with `redirect_uri_mismatch`; if the path were somehow accepted, the browser would
      then land on a route that isn't there. Both halves were proved on 7 Dec 2026.

      ```
      https://schoolofbiodiversity.pigds.org/api/google/callback
      https://www.schoolofbiodiversity.pigds.org/api/google/callback
      http://localhost:3117/api/google/callback
      ```

      The dev URI carries the port the dev server actually runs on — `BETTER_AUTH_URL` is the base, so
      change both together. *Authorized JavaScript origins* play no part in this flow: the code
      exchange is server-side, so the origin list can stay as it is.
- [ ] `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_TOKEN_KEY` in the VPS env file (mode 600).
      Leave `GOOGLE_REDIRECT_URI` empty unless a deployment is served from a host neither
      `BETTER_AUTH_URL` nor `NEXT_PUBLIC_APP_URL` names. The key seal is per-environment: the dev box
      has its own `GOOGLE_TOKEN_KEY`, and production's was generated on the server so it never crossed
      a chat log. Rotating a key invalidates that environment's stored tokens — reconnect, don't roll back.
- [ ] **No `request.url` in a redirect.** Both routes build their `Location` from `appOrigin()`, and the
      reason is worth knowing before "simplifying" it: the production container binds `0.0.0.0:3000`
      (Docker sets `HOSTNAME=0.0.0.0`) and Next builds `request.url` from that bind address, not from the
      `Host` header nginx sends. A request-derived redirect therefore finishes the OAuth dance by sending
      the facilitator's browser to `http://0.0.0.0:3000/…` — which was observed live, and which would have
      looked like a Google problem. Reading `?code=` and `?state=` off `request.url` is still correct; only
      the outbound origin is not.
- [ ] Each facilitator signs in and presses **Connect Google** once
- [ ] Smoke test, in this order: create class → link appears on the admin row → the event is on
      the *host's* calendar with that same link → move the class → link unchanged, time changed →
      student sees the new time → cancel → event gone from the host's calendar

There is no Workspace requirement. Any Gmail address works, which is the point: the programme's
facilitators are external academics who already have a personal Gmail and no access to a PIGD tenant.

### Reading the error Google shows

Google explains itself before our code ever runs, so the wording on *its* page names the layer at fault:

| Google says | Means | Fix |
|---|---|---|
| `redirect_uri_mismatch` | The Console list and `redirectUri()` disagree | §6 list above, character for character |
| `origin_mismatch` / app is "not verified" | Consent screen still in Testing, or the address is not a test user | Add the Gmail, or publish |
| `access_denied` | The person pressed Cancel on the picker | Nothing is wrong; connect again |
| `invalid_grant` on the token exchange | The authorisation code was replayed or expired (~10 min) | Start `/api/google/connect` again |

Our own failures never reach Google's page: `/api/google/callback` redirects to
`/admin/timetable?google=<code>` — `connected`, `denied`, `refused`, `no_code`, `bad_state`,
`wrong_user`, `not_staff`, `bad_nonce`, `no_identity`, `not_configured` — and the page maps each to a
sentence. That is how you tell a Console mistake apart from a teacher closing the tab. Note the order in
that route: `state` is verified *before* the code is exchanged, so an unsigned or foreign `state` is
rejected without Google's authorisation code ever being redeemed.
