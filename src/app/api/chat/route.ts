import { headers } from "next/headers";
import { AssistantUnavailableError, assistantModels } from "@/lib/ai/provider";
import { AssistantFailedError, assistantStream } from "@/lib/ai/stream";
import { assistantInstructions, programmeContext } from "@/lib/ai/context";
import { auth } from "@/lib/auth";
import { clientKey, limit } from "@/lib/rate-limit";
import {
  MAX_MESSAGE_CHARS,
  MAX_REQUEST_CHARS,
  chatRequestSchema,
  chatTextLength,
  toConversation,
} from "@/lib/validation/chat";

export const runtime = "nodejs";

/**
 * The programme assistant.
 *
 * Read-only by construction: the model sees a prompt built from public
 * programme documents and has no tools, so the worst it can do is be wrong
 * about a deadline. It is not wired to a student record, which is the reason
 * an anonymous visitor is allowed to use it at all.
 *
 * Two NVIDIA models answer for it; `src/lib/ai/stream.ts` decides which one a
 * visitor gets, and the endpoint is only reached once this request has cleared
 * the rate limit, so a flood cannot spend API credit.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, "Send a JSON body.");
  }

  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) return json(400, "That does not look like a chat request.");

  const messages = toConversation(parsed.data.messages);
  if (messages.length === 0) return json(400, "Ask a question first.");
  if (chatTextLength(parsed.data.messages) > MAX_REQUEST_CHARS) {
    return json(413, "That conversation is too long to answer in one go. Start a new chat.");
  }

  const last = messages[messages.length - 1]!;
  if (last.role !== "user" || last.content.length > MAX_MESSAGE_CHARS) {
    return json(400, "Your question is too long.");
  }

  let models;
  try {
    models = assistantModels();
  } catch (error) {
    if (error instanceof AssistantUnavailableError) {
      return json(503, "The programme assistant is not configured on this deployment yet.");
    }
    throw error;
  }

  const session = await auth.api.getSession({ headers: await headers() });
  const key = session ? `user:${session.user.id}` : clientKey(request);
  const allowance = await limit(`chat:${key}`, session ? 30 : 8, "60 s");
  if (!allowance.ok) {
    return json(
      429,
      `You are asking quickly. Wait about ${allowance.retryAfterSeconds} seconds and try again.`,
      { "Retry-After": String(allowance.retryAfterSeconds) },
    );
  }

  try {
    // 45 s, not longer: nginx gives /api/chat the default 60 s read timeout, and a
    // request the proxy gives up on is a 504 the visitor sees instead of an answer.
    return await assistantStream(
      models,
      {
        instructions: `${assistantInstructions}\n\nProgramme facts:\n${await programmeContext()}`,
        messages,
        abortSignal: AbortSignal.timeout(45_000),
      },
      { "X-RateLimit-Remaining": String(allowance.remaining) },
    );
  } catch (error) {
    if (error instanceof AssistantFailedError) {
      return json(503, "The programme assistant could not get an answer just now. Try again in a " +
        "minute, or read the programme page — nothing about your question was saved.",
        { "X-RateLimit-Remaining": String(allowance.remaining) });
    }
    throw error;
  }
}

function json(status: number, message: string, extra?: HeadersInit) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "content-type": "application/json", ...extra },
  });
}
