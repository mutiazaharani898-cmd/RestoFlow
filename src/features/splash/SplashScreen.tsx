import { useEffect, useMemo, useRef, useState } from 'react'
import { Heart } from 'lucide-react'
import { DEVELOPER } from '../../lib/developer'

const MIN_MS = 2400 // lama minimum hitungan 0 sampai 100
const MAX_WAIT_MS = 8000 // batas menunggu data; setelah ini layar pembuka dilepas
const FADE_MS = 400
const HEARTS = 18

const STAGES: [number, string][] = [
  [0, 'Menyiapkan RestoFlow...'],
  [35, 'Menghubungkan cloud...'],
  [70, 'Memuat kasir dan menu...'],
  [95, 'Hampir siap...'],
]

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

function Hearts() {
  const items = useMemo(() => {
    const rnd = mulberry32(2026)
    return Array.from({ length: HEARTS }, (_, i) => ({
      id: i,
      left: 3 + rnd() * 94,
      size: 10 + rnd() * 18,
      duration: 8 + rnd() * 7,
      delay: -rnd() * 15,
      dx: (rnd() - 0.5) * 80,
      opacity: 0.18 + rnd() * 0.32,
      color: COLORS[Math.floor(rnd() * COLORS.length)],
    }))
  }, [])
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {items.map((h) => (
        <span
          key={h.id}
          data-testid="splash-heart"
          className="rf-heart absolute bottom-0"
          style={
            {
              left: `${h.left}%`,
              color: h.color,
              animationDuration: `${h.duration}s`,
              animationDelay: `${h.delay}s`,
              '--dx': `${h.dx}px`,
              '--o': h.opacity,
            } as React.CSSProperties
          }
        >
          <Heart size={h.size} fill="currentColor" strokeWidth={0} />
        </span>
      ))}
    </div>
  )
}

function CupLogo() {
  return (
    <svg viewBox="0 0 512 512" width="76" height="76" aria-hidden="true">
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

// ready = data awal (login dan bisnis) sudah siap. Hitungan baru mencapai 100 setelah itu.
export default function SplashScreen({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [pct, setPct] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const readyRef = useRef(ready)
  const doneRef = useRef(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    readyRef.current = ready
  }, [ready])

  function finish() {
    if (doneRef.current) return
    doneRef.current = true
    setLeaving(true)
    window.setTimeout(onDone, FADE_MS)
  }
  const finishRef = useRef(finish)
  useEffect(() => {
    finishRef.current = finish
  })

  useEffect(() => {
    rootRef.current?.focus()
    const start = performance.now()
    let raf = 0
    let last = -1
    let doneAt = 0
    const tick = (now: number) => {
      // Cap waktu frame pertama bisa sedikit lebih awal dari waktu mulai: jangan pernah negatif.
      const elapsed = Math.max(0, now - start)
      const t = Math.min(elapsed / MIN_MS, 1)
      const eased = 1 - Math.pow(1 - t, 2.2)
      const forced = elapsed > MAX_WAIT_MS
      // Selama data belum siap, hitungan berhenti di sekitar 92 sampai 99.
      const cap = readyRef.current || forced ? 100 : 92 + Math.min(7, Math.max(0, (elapsed - MIN_MS) / 1500))
      const value = Math.max(0, Math.min(Math.floor(eased * 100), Math.floor(cap)))
      if (value !== last) {
        last = value
        setPct(value)
      }
      if (value >= 100 && !doneAt) doneAt = now
      if (doneAt && now - doneAt > 350) {
        finishRef.current()
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault()
        finishRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const label = ([...STAGES].reverse().find(([from]) => pct >= from) ?? STAGES[0])[1]

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Layar pembuka RestoFlow"
      onClick={finish}
      className="fixed inset-0 z-[100] cursor-pointer overflow-y-auto text-white outline-none"
      style={{
        background:
          'radial-gradient(ellipse at 50% 28%, #8a2a4c 0%, #5a1630 42%, #2a0a15 100%)',
        opacity: leaving ? 0 : 1,
        transition: `opacity ${FADE_MS}ms ease`,
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(circle at 50% 30%, rgba(248,200,220,0.16), transparent 55%)' }}
      />
      <Hearts />

      <div className="relative mx-auto flex min-h-full max-w-xl flex-col items-center justify-center gap-5 px-6 py-8 text-center">
        <div
          className="rf-rise flex items-center gap-2 rounded-full border border-pink-baby-200/30 px-4 py-1.5 text-[11px] tracking-[0.28em] text-pink-baby-200/90"
          style={{ animationDelay: '0.1s' }}
        >
          <span className="size-2 rounded-full bg-pink-baby-200" /> SMART F&amp;B MANAGEMENT SUITE
        </div>

        <div className="rf-rise relative grid size-44 place-items-center" style={{ animationDelay: '0.25s' }}>
          <span aria-hidden="true" className="rf-ring absolute inset-0 rounded-full border border-pink-baby-200/25" />
          <span
            aria-hidden="true"
            className="rf-ring absolute inset-4 rounded-full border border-dashed border-pink-baby-200/30"
            style={{ animationDelay: '0.8s' }}
          />
          <div
            className="rf-float relative grid size-28 place-items-center overflow-hidden rounded-[2rem] border border-white/25 shadow-2xl"
            style={{ background: 'linear-gradient(145deg, rgba(255,255,255,0.18), rgba(255,255,255,0.04))' }}
          >
            <CupLogo />
            <span aria-hidden="true" className="rf-sheen absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/30 to-transparent" />
          </div>
        </div>

        <h1
          className="rf-rise font-display text-4xl font-bold tracking-[0.16em] sm:text-6xl"
          style={{
            animationDelay: '0.45s',
            backgroundImage: 'linear-gradient(90deg, #ffffff, #f8c8dc 60%, #ee86ad)',
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
          }}
        >
          RESTOFLOW
        </h1>

        <div aria-hidden="true" className="rf-rise flex items-center gap-3" style={{ animationDelay: '0.55s' }}>
          <span className="h-px w-16 bg-gradient-to-r from-transparent to-pink-baby-200/60" />
          <span className="size-1.5 rotate-45 bg-pink-baby-200" />
          <span className="h-px w-16 bg-gradient-to-l from-transparent to-pink-baby-200/60" />
        </div>

        <p className="rf-rise font-display text-xl italic text-white/95 sm:text-2xl" style={{ animationDelay: '0.65s' }}>
          Smart Food &amp; Beverage Management
        </p>
        <p className="rf-rise max-w-xs text-sm text-white/60" style={{ animationDelay: '0.75s' }}>
          Kasir, dapur, stok, dan laporan kafe Anda dalam satu aplikasi.
        </p>

        <div className="rf-rise w-[min(320px,82vw)]" style={{ animationDelay: '0.9s' }} role="status" aria-live="polite">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="text-white/75">{label}</span>
            <span className="font-semibold text-pink-baby-200" data-testid="splash-pct">
              {pct}%
            </span>
          </div>
          <div className="h-[3px] overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-gradient-to-r from-pink-baby-200 to-white"
              style={{ width: `${pct}%`, boxShadow: '0 0 10px rgba(248,200,220,0.8)' }}
            />
          </div>
        </div>

        <div
          className="rf-rise rounded-full border border-pink-baby-200/30 px-5 py-2 text-sm font-medium text-pink-baby-200"
          style={{ animationDelay: '1.05s' }}
        >
          Developer: {DEVELOPER.name} • {DEVELOPER.role}
        </div>

        <p className="rf-blink text-[11px] tracking-[0.25em] text-white/45">KETUK LAYAR UNTUK LANGSUNG MASUK</p>
      </div>
    </div>
  )
}
