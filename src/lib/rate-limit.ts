import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export type LimitResult = { ok: boolean; remaining: number; retryAfterSeconds: number };

/**
 * In-process fallback used when Upstash is not configured, which is the normal
 * state on a laptop.
 *
 * A no-op limiter would be the dishonest option: the assistant costs real money
 * per call, so the guard has to actually count something even before Redis
 * exists. It is per-process and resets on restart, which is enough for
 * development and is exactly why production must set the two UPSTASH variables.
 */
const local = new Map<string, { hits: number; resetAt: number }>();

function limitLocally(key: string, max: number, windowMs: number): LimitResult {
  const now = Date.now();
  const entry = local.get(key);
  if (!entry || entry.resetAt <= now) {
    local.set(key, { hits: 1, resetAt: now + windowMs });
    return { ok: true, remaining: max - 1, retryAfterSeconds: 0 };
  }
  entry.hits += 1;
  const ok = entry.hits <= max;
  return {
    ok,
    remaining: Math.max(0, max - entry.hits),
    retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000),
  };
}

let redis: Redis | null | undefined;

function redisClient(): Redis | null {
  if (redis === undefined) {
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    redis = url && token ? new Redis({ url, token }) : null;
  }
  return redis;
}

/**
 * Upstash builds the window into the limiter, not into the call, so each
 * (max, window) pair needs its own instance. They are cached because building
 * one per request would rebuild the Redis client every time.
 */
const remote = new Map<string, Ratelimit>();

function remoteFor(max: number, window: string): Ratelimit | null {
  const client = redisClient();
  if (!client) return null;
  const id = `${max}|${window}`;
  let limiter = remote.get(id);
  if (!limiter) {
    limiter = new Ratelimit({
      redis: client,
      limiter: Ratelimit.slidingWindow(max, window as `${number} ${"s" | "m" | "h" | "d"}`),
      analytics: false,
    });
    remote.set(id, limiter);
  }
  return limiter;
}

/**
 * `window` is a Upstash duration string ("60 s", "12 h"); `max` is hits per
 * window. The call is async because the remote path is, and the local path
 * keeps the same shape so no caller has to branch on configuration.
 */
export async function limit(
  key: string,
  max: number,
  window: string = "60 s",
): Promise<LimitResult> {
  const ratelimit = remoteFor(max, window);
  if (!ratelimit) {
    return limitLocally(`${key}|${max}|${window}`, max, parseWindow(window));
  }
  const result = await ratelimit.limit(key);
  return {
    ok: result.success,
    remaining: result.remaining,
    retryAfterSeconds: Math.max(1, Math.ceil((result.reset - Date.now()) / 1000)),
  };
}

function parseWindow(window: string): number {
  const match = /^(\d+)\s*(ms|s|m|h|d)$/i.exec(window.trim());
  const value = match ? Number(match[1]) : 60;
  const unit = (match?.[2] ?? "s").toLowerCase();
  const multiplier = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit]!;
  return value * multiplier;
}

/** Best-effort client identity for a route handler. nginx is the only process
 * that can reach this app (both listeners sit on loopback) and it overwrites
 * `x-forwarded-for` rather than appending to whatever the browser sent, so the
 * first entry is the visitor's real address — which matters because a shared
 * bucket would let one person on an ISP NAT exhaust the limit for everyone
 * behind that address. */
export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || "unknown";
  return `ip:${ip}`;
}
