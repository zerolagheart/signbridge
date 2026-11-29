import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Scalloped ("bristled") circle path: the shape language shared by Pom, badges and confetti. */
export function scallopPath(cx: number, cy: number, r: number, bumps = 14, depth = 0.09): string {
  const steps = bumps * 12;
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const rr = r * (1 - depth / 2 + (depth / 2) * Math.cos(a * bumps));
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(2)},${(cy + rr * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}

/** Shared SVG filters: fuzzy felt edges and fibre texture. Rendered once in the root layout. */
export function FeltDefs() {
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: "absolute" }}>
      <defs>
        {/* bristled edge: displaces the outline with fine noise */}
        <filter id="felt-fuzz" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="3.4" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        {/* fibre grain, used as a translucent overlay clipped to a felt shape */}
        <filter id="felt-grain">
          <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="3" seed="11" />
          <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 0.94  0 0 0 0 0.9  0 0 0 0.55 -0.12" />
        </filter>
      </defs>
    </svg>
  );
}

/** Section heading in the reference's outlined-pill voice. It is the heading, not a label above one. */
export function PillHeading({
  children,
  id,
  as: Tag = "h2",
  tone = "default",
  className,
}: {
  children: ReactNode;
  id?: string;
  as?: "h2" | "h3";
  tone?: "default" | "light";
  className?: string;
}) {
  return (
    <Tag
      id={id}
      className={cn(
        "inline-flex items-center rounded-full border-[1.5px] px-3 py-0.5 text-[11px] font-semibold tracking-[0.12em] uppercase",
        tone === "light" ? "border-white/45 text-white" : "border-cocoa/25 text-cocoa/80",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

/** Scalloped felt badge (numbers, counts, small icons). */
export function ScallopBadge({
  children,
  size = 36,
  className,
  fill = "var(--peach)",
}: {
  children: ReactNode;
  size?: number;
  className?: string;
  fill?: string;
}) {
  return (
    <span className={cn("relative inline-flex shrink-0 items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden="true">
        <path d={scallopPath(50, 50, 48, 12, 0.14)} fill={fill} filter="url(#felt-fuzz)" />
      </svg>
      <span className="relative text-sm font-semibold">{children}</span>
    </span>
  );
}

/** Big faint serif word behind a page heading, as on the reference's posters. */
export function Watermark({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "serif-accent pointer-events-none absolute -z-10 select-none whitespace-nowrap text-[clamp(6rem,18vw,15rem)] leading-none text-terracotta/[0.07]",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Headline with a serif-italic accent phrase. */
export function Headline({ lead, accent, className, id }: { lead: string; accent: string; className?: string; id?: string }) {
  return (
    <h1 id={id} className={cn("display text-[clamp(2.25rem,5vw,3.75rem)]", className)}>
      {lead} <span className="serif-accent text-terracotta">{accent}</span>
    </h1>
  );
}
