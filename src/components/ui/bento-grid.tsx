import type { ComponentPropsWithoutRef, ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { toneStyle, type Tone } from "@/components/ui/tint";
import { cn } from "@/lib/utils";

/* Magic UI's BentoGrid (https://magicui.design/docs/components/bento-grid),
   copied in per the stack rule that UI accents are vendored, not depended on.
   No "use client": the whole effect is CSS on a `group`, so this stays a Server
   Component and the illustrations never cross the serialisation boundary.

   Three of the registry's choices do not survive this repo's rules:
   - it hard-codes `bg-white`, `text-neutral-700` and a `group-hover:bg-black`
     wash, which fails the token rule and repaints a dark-mode card white. The
     surface and the wash are built from `--tint` in globals.css instead;
   - its CTA link is `opacity-0` until hover. Hover does not exist on a phone,
     which is how most applicants reach this page, and the link carries the
     facilitator's name — information a student chooses on, not a decoration
     that may be withheld. It is always rendered, and the hover moves the
     arrow and lifts the card instead;
   - `auto-rows-[22rem]` is a fixed height, and a fixed height on a text
     container is the 200%-font-scaling failure we refuse to ship. The rows are
     a minimum now and grow when the words need the room. */

interface BentoGridProps extends ComponentPropsWithoutRef<"div"> {
  children: ReactNode;
}

interface BentoCardProps extends Omit<ComponentPropsWithoutRef<"div">, "title"> {
  name: string;
  description: string;
  /** Optional together: a bento card can be a statement rather than a
   *  doorway, and a CTA invented to fill the slot is a link nobody asked for. */
  href?: string;
  cta?: string;
  /** Small uppercase line above the name — the registry has no eyebrow slot. */
  eyebrow?: string;
  /** Fills the watermark layer behind the copy. */
  background?: ReactNode;
  /** Photograph across the top of the card. When it is set, `eyebrow` moves
   *  onto the picture as a chip instead of sitting above the name. */
  image?: string;
  imageAlt?: string;
  /** The `sizes` hint for `image`, which only the caller knows because only the
   *  caller knows how many cards sit in a row. */
  imageSizes?: string;
  /** Put the photograph beside the copy instead of above it. A card that spans
   *  the grid would otherwise need a band taller than the screen. */
  imageSide?: boolean;
  /** How much of a side-mode card the photograph takes. The default suits a
   *  card one or two columns wide; a card that spans the whole grid needs more,
   *  because the copy is capped at a readable measure and would otherwise sit
   *  in a column twice as wide as its own lines. */
  imageSideWidth?: string;
  /** CSS `aspect-ratio` for the band. The default fits the landscape stills;
   *  the mission deck is portrait crops and passes its own ratio, so the box
   *  and the file agree and nothing is cut away. */
  imageRatio?: string;
  tone?: Tone;
}

/** The band is one third of a three-up grid on a wide screen and the full
 *  measure on a phone. Without the hint Next guesses `100vw` and ships a file
 *  several times larger than the box it is drawn into — so a deck that is two
 *  cards across passes its own `imageSizes` rather than borrowing this one. */
const BENTO_SIZES = "(max-width: 767px) 92vw, 32vw";

export function BentoGrid({ children, className, ...props }: BentoGridProps) {
  return (
    <div
      className={cn(
        "grid w-auto grid-cols-1 gap-4 md:grid-cols-3",
        "auto-rows-[minmax(13rem,auto)]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function BentoCard({
  name,
  description,
  href,
  cta,
  eyebrow,
  background,
  image,
  imageAlt,
  imageSizes,
  imageSide = false,
  imageSideWidth = "md:w-[40%]",
  imageRatio = "4 / 3",
  tone = "leaf",
  className,
  ...props
}: BentoCardProps) {
  return (
    <div
      className={cn(
        "group bento-card relative flex h-full flex-col overflow-hidden rounded-[20px]",
        "p-6 shadow-panel transition-[transform,box-shadow] duration-300 ease-out",
        "motion-reduce:transition-none hover:-translate-y-1 hover:shadow-float",
        imageSide ? "md:flex-row md:items-center md:gap-6" : null,
        className,
      )}
      style={toneStyle(tone)}
      {...props}
    >
      {image ? (
        /* Two ways to place the photograph, and the difference is what the box
           is allowed to do to it. Stacked, it bleeds to the card edge by paying
           back the padding, so the picture is the card’s header. Beside the
           copy it stays inside the padding, rounded, at its own ratio — because
           a card that spans two thirds of the page is taller than any landscape
           frame wants to be, and stretching the box to the card instead would
           cut the horizon out of the picture.
           The ratio is the caller’s, never the component’s: a `4 / 3` box
           around a 4:5 crop throws away the top and bottom of it. And
           `object-cover` is not optional — this version of Next leaves a `fill`
           image at the CSS initial value, `fill`, which stretches a photograph
           into whatever box it is given, which is what the owner read,
           correctly, as distortion.
           `w-full` belongs to the inset branch only. A block box with
           `width: 100%` is 100% of the *content* box, so the stacked branch’s
           `-mx-6` moved it 24px left and left the width unchanged — a full-bleed
           header with a 48px gap down its right edge, which is the “not looking
           proper” in the owner’s crop. With `width: auto` the negative margins
           do add their 48px back, and the picture reaches both edges. */
        <div
          className={cn(
            "relative shrink-0 overflow-hidden",
            imageSide ? cn("mb-5 rounded-[14px] md:mb-0", imageSideWidth) : "-mx-6 -mt-6 mb-5",
          )}
          style={{ aspectRatio: imageRatio }}
        >
          <Image
            src={image}
            alt={imageAlt ?? ""}
            fill
            sizes={imageSizes ?? BENTO_SIZES}
            className="object-cover"
          />
          {eyebrow ? (
            <span className="photo-chip absolute bottom-3 left-3 z-10">{eyebrow}</span>
          ) : null}
        </div>
      ) : null}

      {background ? (
        <div
          className="pointer-events-none absolute -bottom-4 -right-3 z-0 opacity-[0.45] transition-all duration-500 ease-out group-hover:scale-[1.07] group-hover:opacity-[0.62] motion-reduce:transition-none"
          aria-hidden="true"
        >
          {background}
        </div>
      ) : null}

      {/* `md:justify-center` belongs to the side layout only: there the
          photograph sets the card’s height, so two lines of copy would otherwise
          sit at the top of a tall box with a hole under them. */}
      <div
        className={cn(
          "relative z-10 flex min-w-0 flex-1 flex-col",
          imageSide ? "md:justify-center" : null,
        )}
      >
        <div className="flex flex-col gap-1.5">
          {eyebrow && !image ? (
            <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[color:var(--tint)]">
              {eyebrow}
            </span>
          ) : null}
          <h3 className="font-display text-[1.06rem] font-bold leading-snug text-heading">{name}</h3>
          <p className="fine max-w-[46ch]">{description}</p>
        </div>

        {/* The registry slides this link in on hover. Two reasons that does not
            work here: hover does not exist on a phone, which is how most
            applicants reach a Nigerian programme page on a shared connection, and
            the facilitator's name is information a prospective student is
            choosing on — not a decoration that may be withheld. It is always
            shown; the hover moves the arrow and lifts the card instead. */}
        {href && cta ? (
          <div className="mt-auto pt-5">
            <Link
              href={href}
              className="press inline-flex h-9 max-w-full items-center gap-2 rounded-lg border border-[color-mix(in_srgb,var(--tint)_34%,var(--border))] bg-[color-mix(in_srgb,var(--tint)_13%,var(--surface))] px-3 text-[12.5px] font-bold text-[color:var(--tint)] no-underline"
            >
              {/* `min-w-0` is what makes `truncate` real. A flex item's
                  automatic minimum size is its min-content width, so a nowrap
                  label refuses to shrink and the whole button ran past the
                  card's `overflow-hidden` — the CTA came out sliced in half at
                  834, where the narrow card is barely wider than the word
                  "months". */}
              <span className="min-w-0 truncate">{cta}</span>
              <ArrowRight
                className="h-3.5 w-3.5 shrink-0 transition-transform duration-300 ease-out group-hover:translate-x-1 motion-reduce:transition-none"
                aria-hidden="true"
              />
              <span className="sr-only">{`, ${name}`}</span>
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
