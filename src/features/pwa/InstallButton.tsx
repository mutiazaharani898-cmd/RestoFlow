import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'

type InstallEvent = Event & { prompt: () => Promise<void> }

// Peristiwa ini bisa datang sebelum tombol tampil, jadi ditangkap di tingkat modul.
let deferred: InstallEvent | null = null
const listeners = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallEvent
    listeners.forEach((l) => l())
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    listeners.forEach((l) => l())
  })
}

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)

// Tombol "Pasang aplikasi" di menu samping. Tersembunyi jika sudah terpasang atau tidak didukung.
export default function InstallButton() {
  const [, force] = useState(0)
  const [hint, setHint] = useState(false)

  useEffect(() => {
    const l = () => force((n) => n + 1)
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, [])

  if (isStandalone()) return null
  const ios = isIos()
  if (!deferred && !ios) return null

  async function install() {
    if (deferred) {
      await deferred.prompt()
      deferred = null
      force((n) => n + 1)
    } else {
      setHint((h) => !h)
    }
  }

  return (
    <div className="mb-1">
      <button
        onClick={install}
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/80 hover:bg-white/10"
      >
        <Download size={18} strokeWidth={1.75} /> Pasang aplikasi
      </button>
      {hint && (
        <p className="mx-3 mt-1 rounded-lg bg-white/10 p-2 text-xs text-white/80">
          Di iPhone atau iPad: ketuk tombol Bagikan di Safari, lalu pilih “Tambah ke Layar Utama”.
        </p>
      )}
    </div>
  )
}
