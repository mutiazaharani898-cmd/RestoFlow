import { useEffect, useRef, useState } from 'react'

// Animasi dimatikan bagi yang memilih "kurangi gerakan" (atau saat build tes).
export function animationsOff() {
  if (import.meta.env.VITE_DISABLE_SPLASH) return true
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return true
  }
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

// Angka berhitung naik dari nilai sebelumnya ke nilai baru. Selalu berakhir tepat di target.
export function useCountUp(target: number, ms = 800) {
  const off = animationsOff()
  const [shown, setShown] = useState(off ? target : 0)
  const from = useRef(off ? target : 0)

  useEffect(() => {
    if (off) return
    const start = from.current
    if (start === target) return
    let raf = 0
    let t0: number | null = null
    const step = (now: number) => {
      if (t0 === null) t0 = now
      const p = Math.min(1, Math.max(0, (now - t0) / ms))
      const v = p >= 1 ? target : Math.round(start + (target - start) * easeOut(p))
      from.current = v
      setShown(v)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, ms, off])

  return off ? target : shown
}
