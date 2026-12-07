# ADR 0005 — NVIDIA NIM for the programme assistant instead of OpenAI

- Status: accepted (owner decision, 7 Dec 2026)
- Supersedes: the OpenAI row in AGENTS.md §2 and the `OPENAI_*` variables in `.env.example`

## Context

The assistant on the landing page answers programme questions from `programmeContext()` — public
facts only, no tools, no student rows. AGENTS.md §2 named `@ai-sdk/openai` with `gpt-4o-mini`, and
that is what `src/lib/ai/provider.ts` implemented. It had never run: no `OPENAI_API_KEY` was ever
configured locally or on the VPS, so the route had only ever taken its own 503 branch.

On 7 Dec 2026 the owner supplied two models behind an NVIDIA NIM key and asked for the better one as
the default with the other as fallback:

- `moonshotai/kimi-k3.1-pro` — large, multimodal, reasons before answering.
- `nvidia/nemotron-3.5-bolt-e4b` — small, "bolt" class, near-zero thinking.

Measured against `integrate.api.nvidia.com` the same day, on the grounded prompt the assistant
actually sends (nine modules, ~600 tokens):

| Case | Result |
|---|---|
| kimi, default thinking | 200 in **24.9 s**; 503 `Service temporarily overloaded` on other attempts |
| kimi, `reasoning_effort: low` | 200, first token ~10.6 s, total 12.5 s; correct answer |
| kimi, queued behind a full router queue | **503 after 16.0 s** — `router policy class "default" queue max_wait_ms limit reached` |
| nemotron | 200, first token ~1.1 s, total 2.4 s; correct answer |

So the better model is the one a visitor can least afford to wait for, and the weaker model is the
one that is reliably there. Neither fact is visible from the catalog page.

## Decision

NVIDIA's OpenAI-compatible endpoint, both models, best-first, with a gate in front of the stream.

- `@ai-sdk/openai` is kept as the SDK-side provider and pointed at
  `https://integrate.api.nvidia.com/v1`. The endpoint speaks the chat-completions protocol, so no
  new dependency is needed — and `provider.chat(id)` must be used rather than `provider(id)`,
  because in `@ai-sdk/openai@4` the bare callable builds a **Responses API** model and `/responses`
  is OpenAI-only. NVIDIA answers that with a 404, which is exactly the bug the untested OpenAI
  config would have shipped with.
- Order is `NVIDIA_MODEL` then `NVIDIA_FALLBACK_MODEL`, defaulting to kimi then nemotron. Both are
  env-overridable so a retired model id is a redeploy of configuration, not a code change. The ids
  contain a `/`, which the previous validation pattern rejected.
- `NVIDIA_REASONING_EFFORT=low` is sent to both (both accept it). Without it kimi spends 25 s
  thinking about a deadline question.
- `src/lib/ai/stream.ts` decides which model a visitor gets:
  - an attempt is written off only if it produced **nothing** — no text and no reasoning chunk —
    because a reply that dies mid-sentence cannot be replaced without un-printing tokens someone is
    reading;
  - a written-off model is skipped for 60 s, because a full router queue stays full and without the
    cool-off every visitor pays ~16 s for the same failure;
  - if both fail, the route returns its own 503 sentence rather than an empty stream.

## Consequences

- **A visitor's question leaves the box.** The assistant is anonymous by design, so the text sent to
  NVIDIA is public programme facts plus whatever a stranger typed. That was already true of OpenAI;
  it is worth stating because it is the only outbound data flow on the public site. Nothing from
  `students`, `applications` or `exam_attempts` is ever in the prompt, and `programmeContext()` is
  the whole knowledge base.
- **Model output is not authoritative.** The instructions in `src/lib/ai/context.ts` forbid inventing
  a date and the panel footer says "Automated answer — check important details". A weaker fallback
  model makes the invented-deadline risk slightly higher, not structurally different, so the rule
  stays where it is: grounded on the prompt, capped at 500 tokens, no tools.
- **Quota is now a real dependency.** NIM keys carry a free-tier rate limit, and a public landing
  page can spend it. The per-IP/per-user limit in `/api/chat` runs *before* any model call, which is
  what keeps a flood from costing credit; the cool-off also throttles retries against an overloaded
  primary.
- **Which model answered is observable**: `X-Assistant-Model` on the response, and one
  `[assistant] …` warning line per failed attempt in the container log. `docs/runbook.md` §2 covers
  reading it.
- `NVIDIA_API_KEY` joins the credential list that must never reach the client bundle, an image layer
  or Sentry. `src/lib/sentry-filter.ts` now redacts `nvapi-…` (and `sk-…`) shaped keys out of error
  text on the way, tested in `sentry-filter.test.ts`.
- The assistant is **still unverified in a browser**: the path was exercised against the live
  endpoint through `assistantStream()` directly, not through the chat panel. That is part of the
  outstanding browser pass in AGENTS.md §9, not something this ADR closes.
