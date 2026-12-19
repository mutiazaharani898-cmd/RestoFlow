import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useOutletContext } from 'react-router-dom'
import QRCode from 'qrcode'
import { Printer, TriangleAlert } from 'lucide-react'
import type { Membership } from '../auth/useMembership'
import { parseTables, tableLink } from '../../lib/qrTables'

const MAX_TABLES = 100
const MAX_LABEL = 20 // sama dengan batas di database

function read(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* penyimpanan tidak tersedia, abaikan */
  }
}

function Card({ name, label, src }: { name: string; label: string; src: string | undefined }) {
  return (
    <div className="qr-card flex flex-col items-center rounded-xl border border-gray-300 bg-white p-4 text-center text-black">
      <p className="mb-2 text-sm font-semibold">{name}</p>
      {src ? <img src={src} alt={`QR ${label}`} className="h-44 w-44" /> : <div className="h-44 w-44 bg-gray-100" />}
      <p className="mt-2 text-2xl font-bold">Meja {label}</p>
      <p className="text-xs">Scan untuk memesan dari HP Anda</p>
    </div>
  )
}

export default function QrTablesPage() {
  const membership = useOutletContext<Membership>()
  const { tenants } = membership
  const storeKey = `qr-tables-${membership.tenant_id}`

  const [count, setCount] = useState('10')
  const [text, setText] = useState(() => read(storeKey, ''))
  const [base, setBase] = useState(() => read('qr-base-url', window.location.origin))
  const [images, setImages] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  const labels = useMemo(() => parseTables(text), [text])
  const tooLong = labels.find((l) => l.length > MAX_LABEL)
  const tooMany = labels.length > MAX_TABLES
  const isLocal = /localhost|127\.0\.0\.1/.test(base)
  const usable = labels.length > 0 && !tooLong && !tooMany

  useEffect(() => write(storeKey, text), [storeKey, text])
  useEffect(() => write('qr-base-url', base), [base])

  useEffect(() => {
    if (!usable) return
    let cancelled = false
    ;(async () => {
      try {
        const entries = await Promise.all(
          labels.map(async (l) => {
            const url = tableLink(base, tenants.public_code, l)
            const data = await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 1, width: 480 })
            return [l, data] as const
          }),
        )
        if (!cancelled) {
          setImages(Object.fromEntries(entries))
          setError('')
        }
      } catch {
        if (!cancelled) setError('Gagal membuat QR code. Periksa alamat situs.')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [labels, usable, base, tenants.public_code])

  if (!['owner', 'manager'].includes(membership.role)) {
    return <div className="rounded-xl bg-white p-6 ring-1 ring-pink-baby-200">QR meja hanya untuk owner dan manajer.</div>
  }

  if (!tenants.qr_enabled) {
    return (
      <div className="max-w-xl rounded-xl bg-white p-6 ring-1 ring-pink-baby-200">
        <h1 className="mb-1 text-lg font-semibold">QR Meja</h1>
        <p className="text-sm text-ink-900/70">
          Pesan lewat QR belum diaktifkan. Nyalakan dulu di{' '}
          <Link className="text-burgundy-700 underline" to="/pengaturan">
            Pengaturan
          </Link>
          .
        </p>
      </div>
    )
  }

  const input =
    'rounded-lg border border-pink-baby-200 bg-white px-3 py-2 text-sm outline-none focus:border-burgundy-600'

  function generate() {
    const n = Math.floor(Number(count))
    if (!Number.isFinite(n) || n < 1 || n > MAX_TABLES) return setError(`Isi jumlah meja 1 sampai ${MAX_TABLES}.`)
    setError('')
    setText(Array.from({ length: n }, (_, i) => String(i + 1)).join('\n'))
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">QR Meja</h1>
        <p className="text-sm text-ink-900/60">Buat QR code untuk ditempel di setiap meja, lalu cetak.</p>
      </div>

      <section className="space-y-4 rounded-xl bg-white p-5 ring-1 ring-pink-baby-200 print:hidden">
        <div>
          <p className="mb-1 text-sm font-medium">1. Isi daftar meja</p>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <label className="text-sm" htmlFor="jml">
              Jumlah meja
            </label>
            <input
              id="jml"
              className={`${input} w-24`}
              inputMode="numeric"
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
            <button
              onClick={generate}
              className="rounded-lg px-3 py-2 text-sm font-medium text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-200"
            >
              Buat nomor 1 sampai {Math.max(1, Math.floor(Number(count)) || 1)}
            </button>
          </div>
          <textarea
            aria-label="Daftar meja"
            className={`${input} h-32 w-full max-w-md`}
            placeholder={'Satu nama meja per baris, mis.\nA1\nA2\nTeras 1'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <p className="mt-1 text-xs text-ink-900/60">
            Boleh nomor atau nama bebas (maksimal {MAX_LABEL} huruf). Anda juga bisa memisahkan dengan koma.
          </p>
          {tooLong && <p className="mt-1 text-sm text-red-700">&quot;{tooLong}&quot; terlalu panjang (maksimal {MAX_LABEL} huruf).</p>}
          {tooMany && <p className="mt-1 text-sm text-red-700">Maksimal {MAX_TABLES} meja.</p>}
        </div>

        <div>
          <p className="mb-1 text-sm font-medium">2. Alamat situs</p>
          <input
            aria-label="Alamat situs"
            className={`${input} w-full max-w-md`}
            value={base}
            onChange={(e) => setBase(e.target.value.trim())}
          />
          {isLocal && (
            <p className="mt-2 flex max-w-md items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              <TriangleAlert size={16} className="mt-0.5 shrink-0" />
              <span>
                Alamat ini hanya bisa dibuka dari komputer Anda, bukan dari HP pelanggan. Buka halaman ini dari alamat
                Vercel Anda (…vercel.app), atau ganti kolom di atas dengan alamat Vercel, sebelum mencetak.
              </span>
            </p>
          )}
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button
          disabled={!usable || isLocal}
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-lg bg-burgundy-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-burgundy-600 disabled:opacity-50"
        >
          <Printer size={16} /> Cetak {usable ? `${labels.length} QR` : ''}
        </button>
        {isLocal && <p className="text-xs text-ink-900/60">Tombol cetak aktif setelah alamat situs bukan localhost.</p>}
      </section>

      {usable && (
        <section aria-label="Pratinjau" className="print:hidden">
          <h2 className="mb-3 text-sm font-semibold text-burgundy-700">Pratinjau ({labels.length} meja)</h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {labels.map((l) => (
              <Card key={l} name={tenants.name} label={l} src={images[l]} />
            ))}
          </div>
        </section>
      )}

      {usable &&
        createPortal(
          <div id="qr-print-sheet" className="hidden grid-cols-2 gap-6 p-[12mm] print:grid">
            {labels.map((l) => (
              <Card key={l} name={tenants.name} label={l} src={images[l]} />
            ))}
          </div>,
          document.body,
        )}
    </div>
  )
}
