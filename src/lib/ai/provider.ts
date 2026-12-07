import { createOpenAI } from "@ai-sdk/openai";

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

export function assistantConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY || process.env.OPENAI_BASE_URL);
}

/**
 * The model behind the programme assistant.
 *
 * Deliberately one provider: the assistant only answers questions whose answers
 * live in this database, so there is no reason to hold a routing layer for
 * models we have not compared. Swap the provider by editing this file alone —
 * `streamText` is provider-agnostic above it.
 *
 * A key is required unless `OPENAI_BASE_URL` points elsewhere, because a custom
 * base URL is how you reach a server that holds no credential at all — Ollama,
 * a llama.cpp box, a gateway that authenticates by network position. Those
 * still accept a placeholder, so one is supplied rather than letting the SDK
 * throw on an empty key.
 */
export function assistantModel() {
  const apiKey = process.env.OPENAI_API_KEY;
  const baseURL = process.env.OPENAI_BASE_URL;
  if (!apiKey && !baseURL) throw new AssistantUnavailableError("OPENAI_API_KEY is not set");

  const provider = createOpenAI({
    apiKey: apiKey ?? "not-needed",
    baseURL: baseURL ?? "https://api.openai.com/v1",
  });

  const modelId = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
  if (!/^[A-Za-z0-9._:-]+$/.test(modelId)) {
    throw new AssistantUnavailableError(`OPENAI_MODEL "${modelId}" is not a valid model id`);
  }
  return provider(modelId);
}
