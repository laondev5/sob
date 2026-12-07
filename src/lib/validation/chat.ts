import { z } from "zod";

/**
 * A conversation is the one input on this site whose size the user controls
 * completely — paste a novel into the box and every later turn re-sends it.
 * These three numbers are the whole defence: keep the last few turns, keep each
 * turn short, and refuse the request rather than bill for it.
 */
export const MAX_CHAT_MESSAGES = 10;
export const MAX_MESSAGE_CHARS = 1200;
export const MAX_REQUEST_CHARS = 6000;

const partSchema = z.object({
  type: z.string(),
  text: z.string().optional(),
});

const messageSchema = z.object({
  id: z.string().max(64).optional(),
  role: z.enum(["user", "assistant", "system"]),
  parts: z.array(partSchema).max(24),
});

export const chatRequestSchema = z.object({
  id: z.string().max(64).optional(),
  messages: z.array(messageSchema).min(1).max(MAX_CHAT_MESSAGES),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;

/** Total text the model would actually be charged for. */
export function chatTextLength(messages: ChatRequest["messages"]): number {
  return messages.reduce(
    (sum, message) =>
      sum + message.parts.reduce((partSum, part) => partSum + (part.text?.length ?? 0), 0),
    0,
  );
}

/** Only text parts reach the model; a client that smuggles another part type
 * gets it dropped here rather than passed to the provider. */
export function toConversation(messages: ChatRequest["messages"]) {
  return messages
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role as "user" | "assistant",
      content: message.parts
        .filter((part) => part.type === "text" && part.text)
        .map((part) => part.text!.trim())
        .join(" ")
        .slice(0, MAX_MESSAGE_CHARS),
    }))
    .filter((message) => message.content.length > 0);
}
