type Env = {
  APP_URL: string;
  CRON_SECRET: string;
};

const TIMEOUT_MS = 55_000;

type TickSummary = {
  status: number;
  ok: boolean;
  durationMs: number;
  reminders?: unknown;
  emails?: unknown;
  error?: string;
};

async function tick(env: Env, source: string): Promise<TickSummary> {
  const url = `${env.APP_URL.replace(/\/$/, "")}/api/cron/tick`;
  const started = Date.now();

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.CRON_SECRET}`,
        "content-type": "application/json",
        "x-cron-source": source,
      },
      body: "{}",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    const body = (await response.json().catch(() => null)) as {
      ok?: boolean;
      results?: { reminders?: unknown; emailOutbox?: unknown };
    } | null;

    const summary: TickSummary = {
      status: response.status,
      ok: response.ok && body?.ok === true,
      durationMs: Date.now() - started,
      reminders: body?.results?.reminders,
      emails: body?.results?.emailOutbox,
    };
    console.log(JSON.stringify({ event: "cron_tick", source, ...summary }));
    return summary;
  } catch (error) {
    const summary: TickSummary = {
      status: 0,
      ok: false,
      durationMs: Date.now() - started,
      error: error instanceof Error ? error.message : "unknown error",
    };
    console.error(JSON.stringify({ event: "cron_tick_failed", source, ...summary }));
    return summary;
  }
}

export default {
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil: (p: Promise<unknown>) => void }) {
    // Every tick is idempotent server-side, so a missed or duplicated wake-up is
    // harmless — the next one catches anything this one could not finish.
    ctx.waitUntil(tick(env, "cloudflare-worker"));
  },

  /**
   * Manual trigger for the first deploy check and incident recovery:
   *   curl -X POST https://<worker-host>/run
   */
  async fetch(_request: Request, env: Env) {
    const summary = await tick(env, "manual");
    return Response.json(summary, { status: summary.ok ? 200 : 502 });
  },
} satisfies ExportedHandler<Env>;
