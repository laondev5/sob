import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * The real PIGD School of Biodiversity logo, cut from the artwork the office supplied
 * — `scripts/brand-assets.py` regenerates `public/brand/*` from their files. Nothing
 * here redraws the mark; it is the artwork itself.
 *
 * Two lockups exist because the wordmark is dark forest green and would vanish on the
 * near-black dark mode: `lockup.png` on light surfaces, `lockup-knockout.png` — the
 * same silhouette filled with the brand's cream — on dark ones. The pairing is done
 * with `logo-light` / `logo-dark` rather than only the `dark:` variant, because a
 * printed page is always light paper even when the screen was in dark mode.
 */

const LOCKUP_W = 1200;
const LOCKUP_H = 476;
const LOCKUP_ALT = "School of Biodiversity — a PIGD programme";

/** The three-leaf mark on its own, for light and dark surfaces alike. */
export function BrandMark({
  size = 36,
  className,
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src="/brand/mark.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      sizes={`${size}px`}
      priority={priority}
      className={cn("shrink-0 object-contain", className)}
      style={{ width: size, height: size }}
    />
  );
}

/**
 * The mark on its cream plate. Used where the surface is dark in both themes — the
 * portal rail, the forest footer — because bare leaves are too close to forest green
 * and coal to read as a shape.
 */
export function BrandPlate({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <Image
      src="/brand/icon-plate.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      sizes={`${size}px`}
      className={cn("shrink-0 object-contain", className)}
      style={{ width: size, height: size }}
    />
  );
}

/** The full horizontal logo. Names itself, so a link around it needs its own label. */
export function BrandLockup({
  height = 34,
  className,
  priority = false,
}: {
  height?: number;
  className?: string;
  priority?: boolean;
}) {
  const width = Math.round((height * LOCKUP_W) / LOCKUP_H);
  return (
    <span
      role="img"
      aria-label={LOCKUP_ALT}
      className={cn("inline-flex min-w-0 shrink-0", className)}
      style={{ width, height }}
    >
      <Image
        src="/brand/lockup.png"
        alt=""
        aria-hidden="true"
        width={LOCKUP_W}
        height={LOCKUP_H}
        sizes={`${width}px`}
        priority={priority}
        className="logo-light h-full w-full object-contain"
      />
      <Image
        src="/brand/lockup-knockout.png"
        alt=""
        aria-hidden="true"
        width={LOCKUP_W}
        height={LOCKUP_H}
        sizes={`${width}px`}
        priority={priority}
        className="logo-dark h-full w-full object-contain"
      />
    </span>
  );
}

/** A surface that commits to dark in both themes can skip the pairing entirely. */
export function BrandLockupOnDark({ height = 34, className }: { height?: number; className?: string }) {
  const width = Math.round((height * LOCKUP_W) / LOCKUP_H);
  return (
    <Image
      src="/brand/lockup-knockout.png"
      alt={LOCKUP_ALT}
      width={width}
      height={height}
      sizes={`${width}px`}
      className={cn("w-auto shrink-0 object-contain", className)}
      style={{ width, height }}
    />
  );
}
