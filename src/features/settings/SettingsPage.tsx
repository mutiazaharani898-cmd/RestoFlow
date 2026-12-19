import { useState, type FormEvent } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { Membership } from '../auth/useMembership'
import { computeCharges, pct } from '../../lib/charges'
import { rupiah } from '../../lib/format'

const input =
  'w-32 rounded-lg border border-pink-baby-200 bg-white px-3 py-2 text-sm outline-none focus:border-burgundy-600'

function QrCard({ membership }: { membership: Membership }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const enabled = membership.tenants.qr_enabled
  const link = `${window.location.origin}/m/${membership.tenants.public_code}?meja=1`

  async function toggle() {
    setBusy(true)
    setError('')
    const { error: err } = await supabase.rpc('set_qr_enabled', {
      p_tenant_id: membership.tenant_id,
      p_enabled: !enabled,
    })
    setBusy(false)
    if (err) return setError(err.message)
    await qc.invalidateQueries({ queryKey: ['membership'] })
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Tidak bisa menyalin otomatis. Salin tulisan link secara manual.')
    }
  }

  return (
    <section className="space-y-3 rounded-xl bg-white p-5 ring-1 ring-pink-baby-200">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold">Pesan lewat QR di meja</h2>
          <p className="text-sm text-ink-900/60">
            Pelanggan membuka link menu dari HP, memilih pesanan, lalu membayar di kasir.
          </p>
        </div>
        <button
          role="switch"
          aria-checked={enabled}
          aria-label="Aktifkan pesan lewat QR"
          disabled={busy}
          onClick={toggle}
          className={`relative h-7 w-12 shrink-0 rounded-full transition ${enabled ? 'bg-burgundy-700' : 'bg-gray-300'} disabled:opacity-50`}
        >
          <span
            className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${enabled ? 'left-[22px]' : 'left-0.5'}`}
          />
        </button>
      </div>
      <p className="text-sm font-medium">{enabled ? 'Aktif' : 'Nonaktif'}</p>

      {enabled && (
        <div className="space-y-2">
          <p className="text-xs text-ink-900/60">
            Link contoh untuk meja 1. Untuk QR code semua meja yang siap dicetak, buka menu{' '}
            <Link className="text-burgundy-700 underline" to="/qr-meja">
              QR Meja
            </Link>
            .
          </p>
          <div className="flex gap-2">
            <input
              readOnly
              aria-label="Link menu"
              value={link}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-lg border border-pink-baby-200 bg-pink-baby-50 px-3 py-2 text-xs"
            />
            <button
              onClick={copy}
              className="rounded-lg px-3 py-2 text-sm font-medium text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-200"
            >
              {copied ? 'Tersalin' : 'Salin'}
            </button>
          </div>
        </div>
      )}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </section>
  )
}

export default function SettingsPage() {
  const membership = useOutletContext<Membership>()
  const qc = useQueryClient()
  const [tax, setTax] = useState(String(membership.tenants.tax_percent))
  const [service, setService] = useState(String(membership.tenants.service_percent))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  if (!['owner', 'manager'].includes(membership.role)) {
    return (
      <div className="rounded-xl bg-white p-6 ring-1 ring-pink-baby-200">
        Pengaturan hanya untuk owner dan manajer.
      </div>
    )
  }

  const parse = (v: string) => (v.trim() === '' ? 0 : Number(v.replace(',', '.')))
  const taxNum = parse(tax)
  const svcNum = parse(service)
  const valid = [taxNum, svcNum].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)
  const example = computeCharges(100000, 'none', 0, valid ? svcNum : 0, valid ? taxNum : 0)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!valid) return setError('Isi persentase dengan angka antara 0 dan 100.')
    setBusy(true)
    setError('')
    setSaved(false)
    const { error: err } = await supabase.rpc('update_tenant_settings', {
      p_tenant_id: membership.tenant_id,
      p_tax: taxNum,
      p_service: svcNum,
    })
    setBusy(false)
    if (err) return setError(err.message)
    await qc.invalidateQueries({ queryKey: ['membership'] })
    setSaved(true)
  }

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Pengaturan</h1>
        <p className="text-sm text-ink-900/60">Pajak dan biaya layanan untuk {membership.tenants.name}.</p>
      </div>

      <form onSubmit={save} className="space-y-4 rounded-xl bg-white p-5 ring-1 ring-pink-baby-200">
        <label className="flex items-center justify-between gap-4 text-sm">
          <span>
            Pajak (PB1/PPN), %
            <span className="block text-xs text-ink-900/50">Isi 0 jika tidak dipungut.</span>
          </span>
          <input className={input} inputMode="decimal" aria-label="Pajak" value={tax} onChange={(e) => setTax(e.target.value)} />
        </label>
        <label className="flex items-center justify-between gap-4 text-sm">
          <span>
            Biaya layanan, %
            <span className="block text-xs text-ink-900/50">Isi 0 jika tidak ada.</span>
          </span>
          <input className={input} inputMode="decimal" aria-label="Biaya layanan" value={service} onChange={(e) => setService(e.target.value)} />
        </label>

        <p className="rounded-lg bg-pink-baby-50 p-3 text-xs text-ink-900/70">
          {valid
            ? `Contoh: belanja ${rupiah(100000)} → layanan ${pct(svcNum)}% ${rupiah(example.service)}, pajak ${pct(taxNum)}% ${rupiah(example.tax)}, total ${rupiah(example.total)}. Pajak dihitung dari subtotal setelah diskon ditambah layanan.`
            : 'Persentase belum valid.'}
        </p>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {saved && (
          <p className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
            <CheckCircle2 size={16} /> Tersimpan. Berlaku untuk pesanan berikutnya.
          </p>
        )}
        <button
          disabled={busy}
          className="rounded-lg bg-burgundy-700 px-4 py-2 text-sm font-medium text-white hover:bg-burgundy-600 disabled:opacity-50"
        >
          {busy ? 'Menyimpan...' : 'Simpan'}
        </button>
      </form>

      <QrCard membership={membership} />
    </div>
  )
}
