"use client";

import { useEffect, useRef, useState } from "react";
import { DefaultChatTransport } from "ai";
import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { ArrowUp, CircleExclamationPoint, Sparkles, Square, X } from "lucide-react";
import { Streamdown } from "streamdown";
import { cn } from "@/lib/utils";

const SUGGESTIONS = [
  "Do I need a science degree?",
  "When do applications close?",
  "How much time each week?",
  "Is there a certificate?",
];

const transport = new DefaultChatTransport({ api: "/api/chat" });

/** The text a reply carries, joined across parts — the SDK appends one part per step. */
function textOf(message: UIMessage): string {
  return message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
}

/**
 * A grounded question box about the programme.
 *
 * It opens from a button instead of loading with the page: the chat pulls a
 * client bundle for markdown streaming, and a visitor who never opens it should
 * not pay for it. Once mounted it stays mounted, so a question in flight
 * survives closing the panel.
 */
export function ProgrammeAssistant() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="programme-assistant"
        className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent"
      >
        <Sparkles className="h-4 w-4 text-accent" strokeWidth={2} aria-hidden="true" />
        {open ? "Close assistant" : "Ask about the programme"}
      </button>

      {mounted && (
        <div
          id="programme-assistant"
          hidden={!open}
          className="fixed inset-x-0 bottom-0 z-50 flex justify-center px-3 pb-3 sm:inset-auto sm:bottom-6 sm:right-6 sm:px-0"
        >
          <Chat onClose={() => setOpen(false)} />
        </div>
      )}
    </>
  );
}

function Chat({ onClose }: { onClose: () => void }) {
  const [input, setInput] = useState("");
  const { messages, sendMessage, status, stop, error } = useChat({ transport });
  const bodyRef = useRef<HTMLDivElement>(null);

  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  function submit(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setInput("");
    void sendMessage({ role: "user", parts: [{ type: "text", text: question }] });
  }

  return (
    <section
      aria-label="Programme assistant"
      className="lift flex max-h-[min(34rem,82vh)] w-full max-w-[34rem] flex-col overflow-hidden rounded-[20px] border border-border bg-surface shadow-lift"
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-accent-strong">
          <Sparkles className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </span>
        <p className="min-w-0 flex-1 truncate font-display text-[14.5px] font-semibold text-heading">
          Ask about the programme
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the assistant"
          className="press inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border text-muted-foreground transition-colors hover:border-accent hover:text-accent-strong"
        >
          <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </button>
      </header>

      <div ref={bodyRef} className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <div className="text-[13px] text-muted-foreground">
            <p>
              Answers come from the published programme information. Anything a person needs to
              decide, the assistant sends you to the admissions office instead of guessing.
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {SUGGESTIONS.map((item) => (
                <li key={item}>
                  <button
                    type="button"
                    onClick={() => submit(item)}
                    className="press rounded-full border border-border bg-surface-2 px-3 py-1.5 text-[12px] font-medium text-heading transition-colors hover:border-accent hover:text-accent-strong"
                  >
                    {item}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {messages.map((message, index) => (
          <div
            key={message.id ?? index}
            className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}
          >
            <div
              className={cn(
                "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed [overflow-wrap:anywhere]",
                message.role === "user"
                  ? "bg-accent text-accent-contrast"
                  : "border border-border bg-surface-2 text-foreground",
              )}
            >
              {message.role === "user" ? (
                <p className="m-0 whitespace-pre-wrap">{textOf(message)}</p>
              ) : (
                <Streamdown
                  className="assistant-markdown"
                  mode="streaming"
                  isAnimating={busy && index === messages.length - 1}
                  controls={{ code: { copy: false }, table: { download: false } }}
                >
                  {textOf(message) || "…"}
                </Streamdown>
              )}
            </div>
          </div>
        ))}

        {status === "submitted" && (
          <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
            <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden="true" />
            Thinking…
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/35 bg-danger-soft px-3 py-2.5 text-[12.5px] text-heading"
          >
            <CircleExclamationPoint className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
            <p className="m-0">{error.message}</p>
          </div>
        )}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(input);
        }}
        className="flex items-end gap-2 border-t border-border px-4 py-3"
      >
        <label htmlFor="assistant-input" className="sr-only">
          Your question
        </label>
        <textarea
          id="assistant-input"
          rows={1}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              submit(input);
            }
          }}
          placeholder="e.g. What are the entry requirements?"
          maxLength={1200}
          className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-border bg-surface px-3 py-2.5 text-[13.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-accent"
        />
        {busy ? (
          <button
            type="button"
            onClick={() => stop()}
            aria-label="Stop the assistant"
            className="press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground hover:border-danger hover:text-danger"
          >
            <Square className="h-4 w-4 fill-current" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={input.trim().length === 0}
            aria-label="Send your question"
            className="press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-contrast disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ArrowUp className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
          </button>
        )}
      </form>

      <p className="border-t border-border-soft px-4 py-2 text-[11px] text-muted-foreground">
        Automated answer — check important details with the admissions office.
      </p>
    </section>
  );
}
