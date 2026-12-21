import { cn } from "@/lib/cn";

interface NetPhantomLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * Geometric "Spectral Node" emblem per docs/design/02_BRAND_IDENTITY.md Section 2.
 * 24x24 integer viewBox, 1.75px uniform stroke, zero glow/bloom.
 */
export function NetPhantomLogo({ compact = false, className }: NetPhantomLogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Outer hexagonal spectral network silhouette (#60A5FA Electric Blue) */}
        <path
          d="M12 2.5L20 7.1V16.9L12 21.5L4 16.9V7.1L12 2.5Z"
          stroke="#60A5FA"
          strokeWidth="1.75"
          strokeLinejoin="miter"
        />
        {/* Internal precision signal trace (#A78BFA Violet diagnostic axis) */}
        <path
          d="M7.5 14.5L10.5 11.5L13.5 13.5L16.5 9.5"
          stroke="#A78BFA"
          strokeWidth="1.75"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        {/* Hollow core vertex representing hidden network behavior revealed */}
        <circle cx="16.5" cy="9.5" r="1.5" fill="#0A0F1A" stroke="#60A5FA" strokeWidth="1.5" />
        <circle cx="7.5" cy="14.5" r="1.25" fill="#A78BFA" />
      </svg>
      {!compact && (
        <span className="font-display text-[17px] font-semibold tracking-[-0.025em] text-[var(--text-primary)]">
          NetPhantom
        </span>
      )}
    </span>
  );
}
