"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { animate, useInView, useReducedMotion } from "motion/react";

/* Picked per environment so React never warns about useLayoutEffect during
   server rendering, but the hide still happens before the first client paint. */
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Scroll reveal that fails open.
 *
 * The old version put `initial={{opacity: 0}}` on a motion.div, which Next
 * renders into the HTML — so on any page whose JavaScript did not run, every
 * wrapped section shipped invisible and the page read as a column of empty
 * bands. The hidden state now comes from code that only executes once the
 * client has taken over, so no-JS, broken-JS and crawlers all get the text.
 */
export function Reveal({
  children,
  delay = 0,
  y = 14,
  className,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduce) return;
    // Anything already on screen stays exactly as the server drew it.
    if (el.getBoundingClientRect().top < window.innerHeight) return;

    el.style.opacity = "0";
    el.style.transform = `translateY(${y}px)`;

    let revealed = false;
    let backstop: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      if (revealed) return;
      revealed = true;
      el.style.transition = `opacity 0.5s ${delay}s cubic-bezier(0.22, 0.7, 0.3, 1), transform 0.5s ${delay}s cubic-bezier(0.22, 0.7, 0.3, 1)`;
      requestAnimationFrame(() => {
        el.style.opacity = "1";
        el.style.transform = "none";
      });
      stop();
    };

    /* Measured from geometry rather than delegated to IntersectionObserver.
       An observer only reports a crossing, so a jump-scroll — an anchor link, a
       restored scroll position, a "read more" that reflows the page — can carry
       the element past the trigger without ever reporting it, and the section
       stays invisible for the rest of the visit. Six bands on the landing page
       went blank exactly that way. Reading the rect on every scroll tick has no
       such blind spot: the element is either in reach or it is not. */
    const check = () => {
      if (el.getBoundingClientRect().top < window.innerHeight - 40) show();
    };

    let queued = false;
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        check();
      });
    };
    const stop = () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      clearTimeout(backstop);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    /* Last resort for the cases no scroll event will ever reach: a screen-reader
       or find-in-page pass that moves content without scrolling us, a print or
       full-page capture, a container re-parented out from under the listener.
       Long enough that anyone actually scrolling still gets the animation. */
    backstop = setTimeout(show, 8000);
    check();
    return stop;
  }, [reduce, delay, y]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/**
 * A number that counts up when it enters view. Used on the landing stat strip
 * and the dashboard tiles.
 *
 * The first paint carries the real value, not zero: a figure a crawler or a
 * script-disabled visitor reads has to be the figure we are standing behind.
 */
export function CountUp({
  value,
  prefix = "",
  suffix = "",
  className,
}: {
  value: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const shown = reduce ? value : undefined;
  if (shown !== undefined) {
    return (
      <span className={className}>
        {prefix}
        {value}
        {suffix}
      </span>
    );
  }
  return <AnimatedNumber value={value} prefix={prefix} suffix={suffix} className={className} />;
}

function AnimatedNumber({
  value,
  prefix,
  suffix,
  className,
}: {
  value: number;
  prefix: string;
  suffix: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, value, {
      duration: 1.1,
      ease: [0.16, 0.8, 0.3, 1],
      onUpdate: (n) => setDisplay(Math.round(n)),
    });
    return () => controls.stop();
  }, [inView, value]);

  return (
    <span ref={ref} className={className}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
}
