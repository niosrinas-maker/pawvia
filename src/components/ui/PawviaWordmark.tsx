import type { SVGProps } from "react";
import { cn } from "@/lib/cn";

export function PawGlyph({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="currentColor"
      aria-hidden="true"
      className={cn("h-6 w-6", className)}
      {...props}
    >
      <ellipse cx="24" cy="31" rx="10.5" ry="8.5" />
      <circle cx="12" cy="19" r="4.2" />
      <circle cx="19.5" cy="12.5" r="4.2" />
      <circle cx="28.5" cy="12.5" r="4.2" />
      <circle cx="36" cy="19" r="4.2" />
    </svg>
  );
}

interface PawviaWordmarkProps {
  className?: string;
  size?: "sm" | "md" | "lg";
}

export function PawviaWordmark({ className, size = "md" }: PawviaWordmarkProps) {
  const heightClass = size === "sm" ? "h-8" : size === "lg" ? "h-12" : "h-9 sm:h-10";

  return (
    <span className={cn("inline-flex items-center gap-1.5 select-none", className)} dir="ltr">
      <svg
        viewBox="0 0 184 52"
        className={cn(heightClass, "w-auto text-chocolate")}
        aria-hidden="true"
      >
        {/* Stylized rounded 'P' with paw-print inside the counter */}
        <g transform="translate(4, 5)">
          <path
            d="M10 42V10C10 5.5 13.5 2 18 2H29C39 2 46 8.5 46 18C46 27.5 39 34 29 34H20V42C20 44.8 17.8 47 15 47C12.2 47 10 44.8 10 42Z"
            fill="currentColor"
          />
          {/* Negative-space blush paw inside the 'P' loop */}
          <ellipse cx="28" cy="21" rx="5.2" ry="4.2" fill="#FFF9F3" />
          <circle cx="22.2" cy="14.5" r="2.1" fill="#F299A9" />
          <circle cx="26.3" cy="12.1" r="2.1" fill="#F299A9" />
          <circle cx="31.2" cy="12.3" r="2.1" fill="#F299A9" />
          <circle cx="34.6" cy="15.1" r="2.1" fill="#F299A9" />
        </g>
        {/* Wordmark "awvia" in rounded Fredoka-compatible style (invisible 'P' preserves label match with 'Pawvia') */}
        <text
          x="52"
          y="39"
          fill="currentColor"
          fontFamily="var(--font-locale-display), 'Fredoka', system-ui, sans-serif"
          fontSize="35"
          fontWeight="700"
          letterSpacing="-0.5"
        >
          <tspan fill="transparent" fontSize="1">
            P
          </tspan>
          awvia
        </text>
        {/* Tiny blush heart accent above the 'i' */}
        <path
          d="M139 9.5C139 7.8 140.4 6.5 142 6.5C143.1 6.5 144 7.1 144.5 7.9C145 7.1 145.9 6.5 147 6.5C148.6 6.5 150 7.8 150 9.5C150 12.2 144.5 15.2 144.5 15.2C144.5 15.2 139 12.2 139 9.5Z"
          fill="#D9566E"
        />
      </svg>
    </span>
  );
}
