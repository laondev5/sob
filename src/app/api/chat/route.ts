import { streamText } from "ai";
import { headers } from "next/headers";
import { AssistantUnavailableError, assistantModel } from "@/lib/ai/provider";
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

  let model;
  try {
    model = assistantModel();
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

  const result = streamText({
    model,
    instructions: `${assistantInstructions}\n\nProgramme facts:\n${await programmeContext()}`,
    messages,
    maxOutputTokens: 500,
    abortSignal: AbortSignal.timeout(30_000),
  });

  return result.toUIMessageStreamResponse({
    sendFinish: false,
    headers: { "X-RateLimit-Remaining": String(allowance.remaining) },
  });
}

function json(status: number, message: string, extra?: HeadersInit) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "content-type": "application/json", ...extra },
  });
}
