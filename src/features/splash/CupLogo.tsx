export default function CupLogo({ size = 76 }: { size?: number }) {
  return (
    <svg viewBox="0 0 512 512" width={size} height={size} aria-hidden="true">
      <path
        d="M200 190c-18-22 18-36 0-62M256 190c-18-22 18-36 0-62M312 190c-18-22 18-36 0-62"
        fill="none"
        stroke="#f8c8dc"
        strokeWidth="16"
        strokeLinecap="round"
        transform="translate(-10 10)"
      />
      <path d="M140 232H340V300C340 352 298 394 240 394C182 394 140 352 140 300Z" fill="#fff" />
      <path d="M338 262h28a40 40 0 0 1 0 80h-36" fill="none" stroke="#fff" strokeWidth="24" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="112" y="410" width="256" height="22" rx="11" fill="#f8c8dc" />
    </svg>
  )
}
