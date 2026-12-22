interface LiminwallMarkProps {
  size?: number;
  className?: string;
}

/**
 * 24x24 integer-grid architectural monogram representing Liminal corridor + double Wall.
 * Shared design language with site/src/components/LiminwallMark.tsx.
 */
export function LiminwallMark({ size = 24, className = "shrink-0" }: LiminwallMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      className={className}
    >
      <rect x="2" y="2" width="20" height="20" />
      <path d="M7 2v20M17 2v20" />
      <path d="M10.5 7v10h4" />
      <rect x="11.25" y="10.25" width="1.5" height="1.5" fill="var(--accent-brand, currentColor)" stroke="none" />
    </svg>
  );
}
