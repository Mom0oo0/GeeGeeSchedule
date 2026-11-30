/** The mark is a tiny week: five day columns with classes in them, echoing the schedule thumbnails. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className}>
      <rect x="1" y="1" width="22" height="22" rx="5" fill="var(--accent)" />
      <g fill="var(--accent-fg)">
        <rect x="4.5" y="5" width="2.4" height="6" rx="0.8" />
        <rect x="8.4" y="9" width="2.4" height="9" rx="0.8" opacity="0.85" />
        <rect x="12.3" y="5" width="2.4" height="4.5" rx="0.8" />
        <rect x="12.3" y="12" width="2.4" height="6" rx="0.8" opacity="0.85" />
        <rect x="16.2" y="7" width="2.4" height="7" rx="0.8" />
      </g>
    </svg>
  );
}
