import { useMemo } from 'react'
import { Heart } from 'lucide-react'

// Pengacak berbenih agar posisi hati tetap sama setiap render.
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const COLORS = ['#f8c8dc', '#f4a6c4', '#ee86ad', '#fde4ee']

// Hati-hati kecil yang melayang pelan. Hiasan saja, disembunyikan dari pembaca layar.
export default function Hearts({
  count = 18,
  testId = 'splash-heart',
  opacity = 1,
}: {
  count?: number
  testId?: string
  opacity?: number
}) {
  const items = useMemo(() => {
    const rnd = mulberry32(2026)
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      left: 3 + rnd() * 94,
      size: 10 + rnd() * 18,
      duration: 8 + rnd() * 7,
      delay: -rnd() * 15,
      dx: (rnd() - 0.5) * 80,
      opacity: 0.18 + rnd() * 0.32,
      color: COLORS[Math.floor(rnd() * COLORS.length)],
    }))
  }, [count])
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {items.map((h) => (
        <span
          key={h.id}
          data-testid={testId}
          className="rf-heart absolute bottom-0"
          style={
            {
              left: `${h.left}%`,
              color: h.color,
              animationDuration: `${h.duration}s`,
              animationDelay: `${h.delay}s`,
              '--dx': `${h.dx}px`,
              '--o': h.opacity * opacity,
            } as React.CSSProperties
          }
        >
          <Heart size={h.size} fill="currentColor" strokeWidth={0} />
        </span>
      ))}
    </div>
  )
}

