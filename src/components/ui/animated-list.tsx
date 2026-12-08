"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ElementType,
  type ReactNode,
} from "react";
import { animate, useReducedMotion } from "motion/react";

import { cn } from "@/lib/utils";

/* Client-only so React never warns about useLayoutEffect during server
   rendering, and so the hide can never reach the served HTML. */
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Magic UI's AnimatedList (https://magicui.design/docs/components/animated-list),
 * copied in per the stack rule that UI accents are vendored, not depended on.
 * Children drop in one at a time on the library's own spring — stiffness 350,
 * damping 40, scale and opacity from nothing to full — `delay` ms apart.
 *
 * Two of the registry's behaviours do not survive contact with this repo, and
 * both are deliberate:
 *
 * 1. The registry renders `initial={{ scale: 0, opacity: 0 }}` and keeps only
 *    `index + 1` children in the tree, so the HTML it ships has one visible
 *    item and the rest appear only once JavaScript runs. That is the blank-band
 *    failure this page has been rejected for twice, and it costs an applicant
 *    reading the page without JavaScript two of the three promises. So every
 *    child is always rendered, and the hidden state is applied imperatively,
 *    in code that runs on the client, immediately before the animation starts.
 *    Nothing is ever hidden until it is about to move.
 * 2. The registry reverses its slice as the index advances, which is right for
 *    a notification feed — newest on top — and wrong for a sentence broken
 *    across three rows: the list would finish in the opposite order to the one
 *    it was written in. Reading order is kept.
 */
export function AnimatedList({
  children,
  className,
  delay = 260,
  from = "top",
  as,
}: {
  children: ReactNode;
  className?: string;
  /** Milliseconds between items arriving. */
  delay?: number;
  /** Which edge each item grows out of. `top` for a list that reads downward,
   *  `left` for a row of tiles, where a card that scales from its own centre
   *  looks like it is inflating rather than arriving. */
  from?: "top" | "left";
  /** The element to render. `ul`/`ol` so a list stays a list for a screen reader. */
  as?: Extract<ElementType, "div" | "ul" | "ol">;
}) {
  const Tag = (as ?? "div") as ElementType;
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();

  useIsoLayoutEffect(() => {
    const root = ref.current;
    if (!root || reduce) return;

    /* Read off the DOM rather than React.Children: the children arrive as a
       serialised server payload, whose elements have no usable keys, and the
       nodes we intend to animate are the ones actually in the document. */
    const items = Array.from(root.children) as HTMLElement[];
    if (items.length < 2) return;

    let started = false;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const run = () => {
      if (started) return;
      started = true;
      items.forEach((item, index) => {
        timers.push(
          setTimeout(() => {
            item.style.transformOrigin = from === "left" ? "0 50%" : "50% 0";
            animate(
              item,
              { opacity: [0, 1], scale: [0, 1] },
              { type: "spring", stiffness: 350, damping: 40 },
            );
          }, index * delay),
        );
      });
    };

    // Already on screen: animate now, the way the registry does on mount.
    if (root.getBoundingClientRect().top < window.innerHeight - 40) {
      run();
      return () => timers.forEach(clearTimeout);
    }

    /* Below the fold, wait for it. Measured from geometry on scroll instead of
       an IntersectionObserver for the reason spelled out in motion.tsx — a
       jump-scroll can carry an element past an observer without ever reporting
       it. The difference here is what a miss costs: the items were never
       hidden, so a listener that never fires leaves the reader with the text
       and no animation, which is the safe half of the trade. */
    let queued = false;
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        if (root.getBoundingClientRect().top < window.innerHeight - 40) run();
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      timers.forEach(clearTimeout);
    };
  }, [delay, from, reduce]);

  return (
    <Tag ref={ref} className={cn("flex flex-col items-stretch gap-4", className)}>
      {children}
    </Tag>
  );
}
