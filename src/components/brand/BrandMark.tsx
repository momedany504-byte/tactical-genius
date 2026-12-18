interface BrandMarkProps {
  className?: string
}

/** Geometric pitch mark used in the header, favicon, and exported tactical scenes. */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={className}
      role="img"
      aria-label="Tactical Genius mark"
      fill="none"
    >
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="11.25" fill="#0D1612" stroke="#24382F" strokeWidth="1.5" />
      <rect x="8.5" y="11" width="23" height="18" rx="2.5" stroke="#F2F6F4" strokeWidth="1.8" />
      <path d="M20 11v18" stroke="#F2F6F4" strokeWidth="1.8" />
      <circle cx="20" cy="20" r="4.2" stroke="#3FC884" strokeWidth="1.8" />
      <path d="M8.5 16.5h4v7h-4" stroke="#3FC884" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M31.5 16.5h-4v7h4" stroke="#3FC884" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="31.5" cy="9" r="3" fill="#3FC884" />
    </svg>
  )
}
