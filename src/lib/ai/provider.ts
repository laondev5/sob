import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

/**
 * Thrown when the assistant is reached without a configured model. The route
 * turns it into a 503 with a human sentence, and the chat panel shows that
 * sentence instead of a spinner — an unconfigured feature must say so rather
 * than look broken.
 */
export class AssistantUnavailableError extends Error {
  constructor(readonly reason: string) {
    super(`The programme assistant is not configured: ${reason}`);
    this.name = "AssistantUnavailableError";
  }
}

const NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";

/**
 * Best answer first, fastest reliable answer second.
 *
 * Measured against the live endpoint on 7 Dec 2026: kimi takes ~10 s to its
 * first token and answers 503 "temporarily overloaded" often enough that a
 * visitor cannot be made to wait for it, while nemotron answers the same
 * grounded question in ~2 s. So the strong model is the default and the quick
 * one is what a visitor actually gets on a busy minute — see `stream.ts`.
 */
const DEFAULT_MODELS = ["moonshotai/kimi-k3.1-pro", "nvidia/nemotron-3.5-bolt-e4b"];

/** NVIDIA model ids are `vendor/model`, which is why the slash is allowed here. */
const MODEL_ID = /^[A-Za-z0-9._:/-]+$/;

export type AssistantModel = { readonly id: string; readonly model: LanguageModel };

/**
 * The models behind the programme assistant, in the order they should be tried.
 *
 * Deliberately one provider: the assistant only answers questions whose answers
 * live in this database, so there is no reason to hold a routing layer for
 * models we have not compared. Both ids are overridable so a model can be
 * retired without a code change — `NVIDIA_MODEL` is the default,
 * `NVIDIA_FALLBACK_MODEL` the second try.
 *
 * NVIDIA serves an OpenAI-compatible chat endpoint, so this is the same
 * `@ai-sdk/openai` provider the app already used, pointed at a different base
 * URL. `streamText` above stays provider-agnostic.
 */
export function assistantModels(): AssistantModel[] {
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) throw new AssistantUnavailableError("NVIDIA_API_KEY is not set");

  const provider = createOpenAI({
    apiKey,
    baseURL: process.env.NVIDIA_BASE_URL || NVIDIA_BASE_URL,
  });

  const ids = [
    process.env.NVIDIA_MODEL?.trim() || DEFAULT_MODELS[0]!,
    process.env.NVIDIA_FALLBACK_MODEL?.trim() || DEFAULT_MODELS[1]!,
  ];

  const unique = [...new Set(ids)];
  for (const id of unique) {
    if (!MODEL_ID.test(id)) {
      throw new AssistantUnavailableError(`"${id}" is not a valid model id`);
    }
  }

  // `.chat`, not the callable: in @ai-sdk/openai v4 `provider(id)` builds a
  // Responses-API model, and `/v1/responses` is an OpenAI-only endpoint — NVIDIA
  // answers 404. The bare call is what made this silently untested for so long.
  return unique.map((id) => ({ id, model: provider.chat(id) }));
}

/**
 * Applied to every attempt. `reasoning_effort` is the difference between kimi
 * thinking for 25 seconds and for 10 on a question as small as these; both
 * models accept the value, so it is one setting rather than a per-model table.
 * Empty string opts out for a provider that rejects the field.
 */
export function assistantCallSettings() {
  const effort = process.env.NVIDIA_REASONING_EFFORT ?? "low";
  return {
    maxOutputTokens: 500,
    ...(effort ? { providerOptions: { openai: { reasoningEffort: effort } } } : {}),
  };
}
