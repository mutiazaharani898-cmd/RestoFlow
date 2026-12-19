import { useState, type FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowDownCircle, ArrowUpCircle, CheckCircle2, Trash2, Wallet } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { rupiah } from '../../lib/format'
import type { Membership } from '../auth/useMembership'
import { fmtDateTime, fmtTime, useCurrentShift, useShiftHistory, type ClosedShift } from './useShift'

const input =
  'w-full rounded-lg border border-pink-baby-200 bg-white px-3 py-2 text-sm outline-none focus:border-burgundy-600'
const card = 'rounded-xl bg-white p-5 ring-1 ring-pink-baby-200'

const toNum = (s: string) => Number(s.replace(/\D/g, '')) || 0

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between py-1.5 text-sm ${strong ? 'font-semibold' : ''}`}>
      <span className="text-ink-900/70">{label}</span>
      <span>{value}</span>
    </div>
  )
}

function Diff({ value }: { value: number }) {
  if (value === 0) return <span className="font-medium text-green-800">Pas, tidak ada selisih</span>
  return value > 0 ? (
    <span className="font-medium text-amber-700">Lebih {rupiah(value)}</span>
  ) : (
    <span className="font-medium text-red-700">Kurang {rupiah(-value)}</span>
  )
}

export default function ShiftPage() {
  const membership = useOutletContext<Membership>()
  const tenantId = membership.tenant_id
  const canSeeHistory = ['owner', 'manager'].includes(membership.role)
  const qc = useQueryClient()
  const { data: shift, isLoading, error: loadError } = useCurrentShift(tenantId)
  const { data: history = [], error: historyError } = useShiftHistory(tenantId, canSeeHistory)

  const [opening, setOpening] = useState('')
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [closed, setClosed] = useState<ClosedShift | null>(null)
  const [kind, setKind] = useState<'in' | 'out'>('out')
  const [kasAmount, setKasAmount] = useState('')
  const [kasReason, setKasReason] = useState('')
  const [kasBusy, setKasBusy] = useState(false)
  const [kasError, setKasError] = useState('')
  const canDelete = canSeeHistory

  function refresh() {
    qc.invalidateQueries({ queryKey: ['shift', tenantId] })
    qc.invalidateQueries({ queryKey: ['shift-history', tenantId] })
  }

  async function open(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setClosed(null)
    const { error: err } = await supabase.rpc('open_shift', {
      p_tenant_id: tenantId,
      p_opening_cash: toNum(opening),
    })
    setBusy(false)
    if (err) return setError(err.message)
    setOpening('')
    refresh()
  }

  async function close(e: FormEvent) {
    e.preventDefault()
    if (!shift) return
    setBusy(true)
    setError('')
    const { data, error: err } = await supabase.rpc('close_shift', {
      p_tenant_id: tenantId,
      p_shift_id: shift.id,
      p_counted_cash: toNum(counted),
      p_note: note.trim() || null,
    })
    setBusy(false)
    if (err) return setError(err.message)
    const r = data as Omit<ClosedShift, 'id' | 'opened_at' | 'closed_at' | 'note' | 'opened_by_email' | 'closed_by_email'>
    setClosed({
      ...r,
      id: shift.id,
      opened_at: shift.opened_at,
      closed_at: new Date().toISOString(),
      note: note.trim() || null,
      opened_by_email: null,
      closed_by_email: null,
    })
    setCounted('')
    setNote('')
    refresh()
  }

  async function addCash(e: FormEvent) {
    e.preventDefault()
    setKasBusy(true)
    setKasError('')
    const { error: err } = await supabase.rpc('add_cash_movement', {
      p_tenant_id: tenantId,
      p_kind: kind,
      p_amount: toNum(kasAmount),
      p_reason: kasReason.trim(),
    })
    setKasBusy(false)
    if (err) return setKasError(err.message)
    setKasAmount('')
    setKasReason('')
    refresh()
  }

  async function removeCash(id: string) {
    if (!window.confirm('Hapus catatan kas ini?')) return
    setKasError('')
    const { error: err } = await supabase.rpc('delete_cash_movement', { p_tenant_id: tenantId, p_id: id })
    if (err) return setKasError(err.message)
    refresh()
  }

  const countedNum = toNum(counted)

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold">Shift kasir</h1>
      <p className="mb-6 text-sm text-ink-900/60">
        Catat modal awal saat buka, lalu hitung uang di laci saat tutup untuk melihat selisihnya.
      </p>

      {loadError && (
        <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          Gagal memuat shift: {loadError.message}. Pastikan file shifts.sql sudah dijalankan di Supabase.
        </p>
      )}
      {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {closed && (
        <section className={`${card} mb-6`} aria-label="Hasil tutup shift">
          <h2 className="mb-2 flex items-center gap-2 font-semibold text-green-800">
            <CheckCircle2 size={18} /> Shift ditutup
          </h2>
          <Row label="Modal awal" value={rupiah(closed.opening_cash)} />
          <Row label="Penjualan tunai" value={rupiah(closed.cash_sales)} />
          <Row label="Kas masuk" value={rupiah(closed.cash_in)} />
          <Row label="Kas keluar" value={rupiah(closed.cash_out)} />
          <Row label="Uang seharusnya di laci" value={rupiah(closed.expected_cash)} strong />
          <Row label="Uang yang dihitung" value={rupiah(closed.counted_cash)} strong />
          <div className="mt-2 border-t border-pink-baby-200 pt-2 text-sm">
            Selisih: <Diff value={closed.difference} />
          </div>
          <p className="mt-3 text-xs text-ink-900/60">
            Non-tunai: QRIS {rupiah(closed.qris_sales)} · Transfer {rupiah(closed.transfer_sales)} ·{' '}
            {closed.order_count} transaksi
          </p>
        </section>
      )}

      {isLoading ? (
        <p className="text-sm text-ink-900/60">Memuat...</p>
      ) : !shift ? (
        !loadError && (
          <form onSubmit={open} className={`${card} space-y-3`} aria-label="Buka shift">
            <h2 className="flex items-center gap-2 font-semibold">
              <Wallet size={18} className="text-burgundy-700" /> Belum ada shift yang terbuka
            </h2>
            <label className="block text-sm">
              <span className="mb-1 block text-ink-900/70">Modal awal di laci (uang receh untuk kembalian)</span>
              <input
                className={input}
                inputMode="numeric"
                aria-label="Modal awal"
                placeholder="Contoh: 200000"
                value={opening}
                onChange={(e) => setOpening(e.target.value)}
              />
            </label>
            {toNum(opening) > 0 && <p className="text-sm text-ink-900/60">{rupiah(toNum(opening))}</p>}
            <button
              disabled={busy || opening.trim() === ''}
              className="rounded-lg bg-burgundy-700 px-4 py-2 text-sm font-medium text-white hover:bg-burgundy-600 disabled:opacity-50"
            >
              {busy ? 'Membuka...' : 'Buka shift'}
            </button>
          </form>
        )
      ) : (
        <>
          <section className={`${card} mb-6`} aria-label="Shift berjalan">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold">Shift berjalan</h2>
              <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs text-green-800">
                Dibuka {fmtDateTime(shift.opened_at)}
              </span>
            </div>
            <Row label="Modal awal" value={rupiah(shift.opening_cash)} />
            <Row label="Penjualan tunai" value={rupiah(shift.cash_sales)} />
            <Row label="Kas masuk" value={rupiah(shift.cash_in)} />
            <Row label="Kas keluar" value={rupiah(shift.cash_out)} />
            <Row label="Penjualan QRIS" value={rupiah(shift.qris_sales)} />
            <Row label="Penjualan transfer" value={rupiah(shift.transfer_sales)} />
            <Row label="Jumlah transaksi" value={String(shift.order_count)} />
            <div className="mt-2 border-t border-pink-baby-200 pt-2">
              <Row label="Uang seharusnya di laci" value={rupiah(shift.expected_cash)} strong />
            </div>
            <p className="mt-1 text-xs text-ink-900/50">
              Uang di laci = modal awal + penjualan tunai + kas masuk − kas keluar. QRIS dan transfer tidak masuk laci. Pesanan yang
              dibatalkan tidak dihitung.
            </p>
          </section>

          <section className={`${card} mb-6`} aria-label="Kas masuk dan keluar">
            <h2 className="mb-3 font-semibold">Kas masuk dan keluar</h2>
            <form onSubmit={addCash} className="space-y-3" aria-label="Catat kas">
              <div className="flex gap-2" role="group" aria-label="Jenis kas">
                {(
                  [
                    ['out', 'Kas keluar', ArrowUpCircle],
                    ['in', 'Kas masuk', ArrowDownCircle],
                  ] as const
                ).map(([k, label, Icon]) => (
                  <button
                    type="button"
                    key={k}
                    aria-pressed={kind === k}
                    onClick={() => setKind(k)}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm ${
                      kind === k ? 'bg-burgundy-700 text-white' : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200'
                    }`}
                  >
                    <Icon size={16} /> {label}
                  </button>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-[160px_1fr]">
                <input
                  className={input}
                  inputMode="numeric"
                  aria-label="Jumlah kas"
                  placeholder="Jumlah"
                  value={kasAmount}
                  onChange={(e) => setKasAmount(e.target.value)}
                />
                <input
                  className={input}
                  aria-label="Alasan kas"
                  maxLength={100}
                  placeholder={kind === 'out' ? 'Contoh: beli es batu' : 'Contoh: tambah uang receh'}
                  value={kasReason}
                  onChange={(e) => setKasReason(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {(kind === 'out'
                  ? ['Beli bahan', 'Setor ke pemilik', 'Ongkir']
                  : ['Tambah uang receh', 'Modal tambahan']
                ).map((r) => (
                  <button
                    type="button"
                    key={r}
                    onClick={() => setKasReason(r)}
                    className="rounded-full px-3 py-1 text-xs text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-200"
                  >
                    {r}
                  </button>
                ))}
              </div>
              {toNum(kasAmount) > 0 && <p className="text-sm text-ink-900/60">{rupiah(toNum(kasAmount))}</p>}
              {kasError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{kasError}</p>}
              <button
                disabled={kasBusy || toNum(kasAmount) <= 0 || kasReason.trim() === ''}
                className="rounded-lg bg-burgundy-700 px-4 py-2 text-sm font-medium text-white hover:bg-burgundy-600 disabled:opacity-50"
              >
                {kasBusy ? 'Menyimpan...' : 'Simpan catatan'}
              </button>
            </form>

            {shift.movements.length > 0 && (
              <ul className="mt-4 divide-y divide-pink-baby-200 border-t border-pink-baby-200" aria-label="Catatan kas shift ini">
                {shift.movements.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="w-12 shrink-0 text-xs text-ink-900/50">{fmtTime(m.created_at)}</span>
                    <span className="flex-1">{m.reason}</span>
                    <span className={m.kind === 'in' ? 'font-medium text-green-800' : 'font-medium text-red-700'}>
                      {m.kind === 'in' ? '+' : '−'}
                      {rupiah(m.amount)}
                    </span>
                    {canDelete && (
                      <button
                        type="button"
                        aria-label={`Hapus catatan ${m.reason}`}
                        onClick={() => removeCash(m.id)}
                        className="p-1 text-ink-900/40 hover:text-red-700"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <form onSubmit={close} className={`${card} space-y-3`} aria-label="Tutup shift">
            <h2 className="font-semibold">Tutup shift</h2>
            <label className="block text-sm">
              <span className="mb-1 block text-ink-900/70">Uang yang ada di laci sekarang (hitung manual)</span>
              <input
                className={input}
                inputMode="numeric"
                aria-label="Uang di laci"
                placeholder="Jumlah uang tunai"
                value={counted}
                onChange={(e) => setCounted(e.target.value)}
              />
            </label>
            {counted.trim() !== '' && (
              <p className="text-sm" aria-live="polite">
                {rupiah(countedNum)} · Selisih: <Diff value={countedNum - shift.expected_cash} />
              </p>
            )}
            <label className="block text-sm">
              <span className="mb-1 block text-ink-900/70">Catatan (opsional)</span>
              <input
                className={input}
                aria-label="Catatan"
                maxLength={200}
                placeholder="Contoh: kembalian kurang"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <button
              disabled={busy || counted.trim() === ''}
              className="rounded-lg bg-burgundy-700 px-4 py-2 text-sm font-medium text-white hover:bg-burgundy-600 disabled:opacity-50"
            >
              {busy ? 'Menutup...' : 'Tutup shift'}
            </button>
          </form>
        </>
      )}

      {canSeeHistory && (
        <section className="mt-8" aria-label="Riwayat shift">
          <h2 className="mb-3 font-semibold">Riwayat shift</h2>
          {historyError && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{historyError.message}</p>
          )}
          {history.length === 0 && !historyError ? (
            <p className="text-sm text-ink-900/60">Belum ada shift yang ditutup.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-pink-baby-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-pink-baby-50 text-xs text-ink-900/60">
                  <tr>
                    <th className="px-3 py-2">Dibuka</th>
                    <th className="px-3 py-2">Kasir</th>
                    <th className="px-3 py-2 text-right">Tunai</th>
                    <th className="px-3 py-2 text-right">Seharusnya</th>
                    <th className="px-3 py-2 text-right">Dihitung</th>
                    <th className="px-3 py-2">Selisih</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id} className="border-t border-pink-baby-200 align-top">
                      <td className="px-3 py-2 whitespace-nowrap">{fmtDateTime(h.opened_at)}</td>
                      <td className="px-3 py-2">
                        {h.opened_by_email ?? '-'}
                        {h.note && <div className="text-xs text-ink-900/50">“{h.note}”</div>}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{rupiah(h.cash_sales)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{rupiah(h.expected_cash)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{rupiah(h.counted_cash)}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <Diff value={h.difference} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
