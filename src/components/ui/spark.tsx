import { cn } from "@/lib/utils";

/**
 * A trend line drawn from real numbers. Deliberately not a chart library: this
 * shows direction, not values, and needs no axes, tooltips or bundle weight to
 * do that.
 */
export function Spark({
  points,
  className,
  label,
}: {
  points: number[];
  className?: string;
  label?: string;
}) {
  if (points.length < 2) return null;
  const width = 100;
  const height = 28;
  const max = Math.max(...points);
  const min = Math.min(...points);
  const span = max - min || 1;
  const coords = points.map((point, index) => {
    const x = (index / (points.length - 1)) * width;
    const y = height - ((point - min) / span) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const rising = points[points.length - 1]! >= points[0]!;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cn("h-7 w-full", className)}
      role="img"
      aria-label={label ?? (rising ? "Trend rising" : "Trend falling")}
    >
      <polyline
        points={`0,${height} ${coords.join(" ")} ${width},${height}`}
        fill="currentColor"
        fillOpacity={0.14}
        stroke="none"
      />
      <polyline
        points={coords.join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
