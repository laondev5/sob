"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Art, type ArtKey } from "@/components/illustration";
import { toneStyle, type Tone } from "@/components/ui/tint";
import { cn } from "@/lib/utils";

export type Tile = {
  key: string;
  label: string;
  title: string;
  body: string;
  art: ArtKey;
  tone: Tone;
};

/**
 * The illustration rail under the hero. It scrolls rather than pages: on a
 * 320px screen a "carousel" that only advances by a full viewport hides the
 * fact that there is more to see, and a drag/scroll track with arrow buttons
 * for keyboard and mouse users shows it.
 */
export function TileCarousel({ tiles }: { tiles: Tile[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [edges, setEdges] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdges({ start: el.scrollLeft <= 2, end: el.scrollLeft >= max - 2 });
    const step = el.firstElementChild?.clientWidth ?? 1;
    setIndex(Math.round(el.scrollLeft / (step + 12)));
  }, []);

  useEffect(() => {
    measure();
    const el = track.current;
    if (!el) return;
    el.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      el.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  function nudge(direction: -1 | 1) {
    const el = track.current;
    if (!el) return;
    const step = (el.firstElementChild?.clientWidth ?? 220) + 12;
    el.scrollBy({ left: direction * step, behavior: "smooth" });
  }

  const arrow =
    "press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-heading hover:border-accent disabled:opacity-35 disabled:hover:border-border";

  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={() => nudge(-1)} disabled={edges.start} aria-label="Previous tiles" className={arrow}>
        <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
      </button>

      <div
        ref={track}
        className="scroll-thin flex min-w-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto pb-2"
      >
        {tiles.map((tile, i) => (
          <a
            key={tile.key}
            href="/programme"
            style={toneStyle(tile.tone)}
            className={cn(
              "tint-card lift group relative w-[62%] shrink-0 snap-start overflow-hidden p-4 no-underline sm:w-[42%] lg:w-[calc(25%-0.6rem)]",
              i === index && "ring-2 ring-[color:var(--tint)]/60",
            )}
          >
            <span className="block h-[86px] w-full text-[#f7f4ea] sm:h-[104px]">
              <Art art={tile.art} />
            </span>
            <span className="mt-3 block text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#f7f4ea]/70">
              {tile.label}
            </span>
            <span className="mt-1 block text-[13.5px] font-semibold leading-snug text-[#fbf9f2]">
              {tile.title}
            </span>
            <span className="clamp-2 mt-1 block text-[11.5px] leading-snug text-[#f7f4ea]/75">
              {tile.body}
            </span>
            <span className="absolute right-3 top-3 inline-flex h-7 w-7 translate-y-1 items-center justify-center rounded-full bg-[#fbf9f2]/18 opacity-0 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100">
              <ChevronRight className="h-4 w-4 text-[#fbf9f2]" strokeWidth={2.2} aria-hidden="true" />
            </span>
          </a>
        ))}
      </div>

      <button type="button" onClick={() => nudge(1)} disabled={edges.end} aria-label="Next tiles" className={arrow}>
        <ChevronRight className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}
