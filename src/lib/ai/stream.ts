import {
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type ModelMessage,
  type UIMessageChunk,
} from "ai";
import { assistantCallSettings, type AssistantModel } from "./provider";

/** How long to wait for a model's first token before writing it off. */
const FIRST_CHUNK_MS = 20_000;

/** How long a model that failed stays skipped, so one visitor pays for the probe. */
const COOLDOWN_MS = 60_000;

/**
 * Chunks that mean the model is answering.
 *
 * Reasoning counts: it proves the request got through and tokens are flowing,
 * which is the only thing a fallback needs to know. It does not mean the reader
 * can see anything yet — that arrives as `text-delta`.
 */
function answering(chunk: UIMessageChunk): boolean {
  return (
    chunk.type === "text-start" ||
    chunk.type === "text-delta" ||
    chunk.type === "reasoning-start" ||
    chunk.type === "reasoning-delta"
  );
}

type Seen = {
  readonly began: boolean;
  readonly head: UIMessageChunk[];
  readonly reader: ReadableStreamDefaultReader<UIMessageChunk>;
};

/**
 * Read a stream until it either starts answering or dies trying.
 *
 * The alternative — try the next model when the response comes back empty —
 * cannot work, because by then the headers are sent and there is nothing to
 * switch to. So the decision is taken on the first chunk that means something,
 * and everything consumed to get there is handed back for `replay()`.
 */
export async function peek(stream: ReadableStream<UIMessageChunk>): Promise<Seen> {
  const reader = stream.getReader();
  const head: UIMessageChunk[] = [];

  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { began: false, head, reader };
    head.push(value);
    if (answering(value)) return { began: true, head, reader };
    if (value.type === "error") return { began: false, head, reader };
  }
}

/** Rebuild the stream from what was already read, so peeking costs the client nothing. */
export function replay(
  head: readonly UIMessageChunk[],
  reader: ReadableStreamDefaultReader<UIMessageChunk>,
): ReadableStream<UIMessageChunk> {
  const queued = [...head];

  return new ReadableStream<UIMessageChunk>({
    async pull(controller) {
      const next = queued.shift();
      if (next !== undefined) {
        controller.enqueue(next);
        return;
      }
      const { done, value } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

const unwellUntil = new Map<string, number>();

export function isCoolingOff(id: string, now = Date.now()): boolean {
  const until = unwellUntil.get(id);
  if (until === undefined) return false;
  if (until > now) return true;
  unwellUntil.delete(id);
  return false;
}

export function coolOff(id: string, now = Date.now()): void {
  unwellUntil.set(id, now + COOLDOWN_MS);
}

export function recover(id: string): void {
  unwellUntil.delete(id);
}

/** The reason a model was written off, for the log line only — never for the client. */
function describe(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 200);
  return String(error).slice(0, 200);
}

export class AssistantFailedError extends Error {
  constructor(readonly attempts: string[]) {
    super(`no assistant model answered: ${attempts.join(" | ")}`);
    this.name = "AssistantFailedError";
  }
}

/**
 * Stream the answer from the first model that actually starts answering.
 *
 * Two rules make this a fallback rather than a coin toss. Nothing is switched
 * after a model has produced output — you cannot un-print tokens a reader is
 * watching, so a reply that dies mid-sentence stays a half reply with the
 * client's own error state, which is what it is today. And a model that fails
 * is skipped for a minute, because a queue that is full stays full: without the
 * cool-off, every visitor waits the best model out before getting the quick one.
 */
export async function assistantStream(
  models: readonly AssistantModel[],
  call: { instructions: string; messages: ModelMessage[]; abortSignal: AbortSignal },
  headers?: HeadersInit,
): Promise<Response> {
  const settings = assistantCallSettings();
  const attempts: string[] = [];

  for (const entry of models) {
    if (isCoolingOff(entry.id)) {
      attempts.push(`${entry.id}: skipped, cooling off`);
      continue;
    }

    let failure: unknown;
    const result = streamText({
      ...settings,
      model: entry.model,
      instructions: call.instructions,
      messages: call.messages,
      abortSignal: call.abortSignal,
      maxRetries: 0,
      timeout: { firstChunkMs: FIRST_CHUNK_MS },
      onError: (event) => {
        failure = event.error;
      },
    });

    const seen = await peek(toUIMessageStream({ stream: result.stream, sendFinish: false }));

    if (seen.began) {
      recover(entry.id);
      return createUIMessageStreamResponse({
        stream: replay(seen.head, seen.reader),
        headers: { ...headers, "X-Assistant-Model": entry.id },
      });
    }

    // Nothing reached a reader, so cancelling the attempt loses no work.
    await seen.reader.cancel(new Error("assistant switched models")).catch(() => {});
    coolOff(entry.id);
    attempts.push(`${entry.id}: ${failure === undefined ? "no output" : describe(failure)}`);
  }

  console.warn(`[assistant] ${attempts.join(" | ")}`);
  throw new AssistantFailedError(attempts);
}
