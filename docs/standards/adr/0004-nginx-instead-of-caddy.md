# ADR 0004 — nginx as the reverse proxy instead of Caddy

- Status: accepted (owner decision, 7 Dec 2026)
- Supersedes: the "Caddy TLS" line in AGENTS.md §2 and ADR 0002, which listed Caddy/Nginx as
  interchangeable without picking one

## Context

AGENTS.md §2 named Caddy for TLS termination. On 7 Dec 2026 the owner asked, in the request that
started VPS provisioning, for nginx specifically: *"setup nginx so that i can access it using the
domain from anywhere in the world"*. The stack table is the single source of truth and a layer swap
has to be recorded here, so this ADR exists to make the change legible rather than silent.

The box is a 2 vCPU / 8 GB VPS that also hosts MongoDB. It will receive the traffic of a nine-month
cohort: server-rendered pages, presigned uploads, an SSE chat route, and a 5-minute cron tick. Both
candidates front the same Dockerised Node server and both automate Let's Encrypt.

## Decision

nginx, as a host package (not a container), with `certbot` for issuance and renewal.

- Config lives in this repo at `infra/nginx/` and is installed to
  `/etc/nginx/sites-available/schoolofbiodiversity`. The file on the server is a copy, never an
  edit — a hand-changed nginx config is the classic cause of "it worked until someone fixed it".
- `snap install certbot` is avoided; the apt package is used, because snap adds a squashfs mount
  and a second auto-update channel to a box that already runs unattended-upgrades.
- Caddy is not installed alongside it. Two listeners on 443 is a port race, and two proxies means
  nobody knows which one set a header.

## Why nginx over Caddy here

- **Explicitness at the security boundary.** The header, real-IP and proxy rules on this app are
  specific (`real_ip_header X-Forwarded-For` because the Upstash rate limiter keys on it; a 52 MB
  body cap that sits just above the app's 50 MB upload limit so an oversized file gets the app's own
  error, not an nginx 413). nginx states each of these in a form that can be read and argued about
  in review. Caddy's defaults are good but implicit, and an implicit proxy is hard to audit.
- **Fits the existing ops picture.** The VPS standard is apt + systemd + `ufw` + fail2ban +
  unattended-upgrades. nginx is a package in that world with a single reload signal; a Caddy
  container adds a Docker service that has to survive restart ordering with the app it fronts.
- **Blast radius.** The owner's choice removes the "which one?" question permanently; this ADR is
  where that answer lives so nobody re-litigates it during an incident.

What is given up, honestly: Caddy's automatic HTTPS with zero-config renewal and OCSP stapling, and
HTTP/3 by default. Renewal is reproduced with `certbot renew --webroot` under a systemd timer, and
HTTP/3 is deliberately not enabled — it needs an additional UDP 443 rule plus `Alt-Svc`, and this
app's traffic is one proxied HTTP/2 connection to a Node process that cannot benefit.

## Consequences

- TLS termination is nginx's job, so HSTS, `nosniff`, `Referrer-Policy`, `X-Frame-Options` and
  `Permissions-Policy` are set once in `infra/nginx/snippets/sob-security-headers.conf`, and the
  app's CSP is the only CSP on the response. Duplicating a header in two places is how you end up
  with two policies and neither enforced.
- Because nginx does not inherit `add_header` into a location that declares its own, every location
  block that sets `Cache-Control` re-includes the snippet. A block that forgets it serves a static
  asset without `nosniff`, which a scan will find and no test would.
- Only nginx listens on a public port. The app container publishes `127.0.0.1:3000` and Mongo
  publishes `127.0.0.1:27017` — loopback binding, not `ufw`, is what keeps them off the internet,
  because Docker writes its own iptables rules and a published port would bypass the firewall.
- A self-signed certificate is generated at the Let's Encrypt paths before DNS points at the box, so
  nginx starts and serves the ACME HTTP-01 challenge the moment it does. certbot overwrites those
  exact paths; the config never changes.
