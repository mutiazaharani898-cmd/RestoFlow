import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { rupiah } from '../../lib/format'
import type { Membership } from '../auth/useMembership'
import { useProfitReport } from './useProfit'

const ranges = [7, 30, 90]
const card = 'rounded-xl bg-white p-5 ring-1 ring-pink-baby-200'

const pctText = (profit: number, base: number) =>
  base > 0 ? `${(Math.round((profit / base) * 1000) / 10).toString().replace('.', ',')}%` : '-'

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className={card}>
      <p className="text-xs text-ink-900/60">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-burgundy-700">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-900/50">{hint}</p>}
    </div>
  )
}

export default function ProfitPage() {
  const membership = useOutletContext<Membership>()
  const canView = ['owner', 'manager'].includes(membership.role)
  const [days, setDays] = useState(7)
  const { data, isLoading, error } = useProfitReport(membership.tenant_id, days)

  if (!canView) {
    return (
      <div className="rounded-xl bg-white p-6 ring-1 ring-pink-baby-200">
        Laporan laba hanya untuk owner dan manajer.
      </div>
    )
  }

  const partial = !!data && (data.uncosted_net > 0 || data.missing_cost.length > 0)

  return (
    <div className="max-w-5xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Laporan laba</h1>
          <p className="text-sm text-ink-900/60">
            Laba kotor = penjualan bersih dikurangi harga modal. Pesanan yang dibatalkan atau belum dibayar tidak
            dihitung.
          </p>
        </div>
        <div className="flex gap-2" role="group" aria-label="Rentang waktu">
          {ranges.map((r) => (
            <button
              key={r}
              aria-pressed={days === r}
              onClick={() => setDays(r)}
              className={`rounded-lg px-3 py-1.5 text-sm ${
                days === r ? 'bg-burgundy-700 text-white' : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200'
              }`}
            >
              {r} hari
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          Gagal memuat laporan: {error.message}. Pastikan file profit.sql sudah dijalankan di Supabase.
        </p>
      )}
      {isLoading && <p className="text-sm text-ink-900/60">Memuat...</p>}

      {data && (
        <>
          {partial && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200"
            >
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <div>
                {data.uncosted_net > 0 && (
                  <p>
                    Penjualan <strong>{rupiah(data.uncosted_net)}</strong> belum punya harga modal, jadi belum
                    masuk hitungan laba.
                  </p>
                )}
                {data.missing_cost.length > 0 && (
                  <p>
                    Produk tanpa modal: {data.missing_cost.slice(0, 5).join(', ')}
                    {data.missing_cost.length > 5 && ` dan ${data.missing_cost.length - 5} lainnya`}.
                  </p>
                )}
                <p className="mt-1">
                  Isi harga modal di{' '}
                  <Link to="/menu" className="font-medium text-burgundy-700 underline">
                    menu Menu
                  </Link>
                  . Modal yang diisi hanya berlaku untuk penjualan berikutnya.
                </p>
              </div>
            </div>
          )}

          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Penjualan bersih" value={rupiah(data.net_sales)} hint="Setelah diskon, sebelum pajak dan layanan" />
            <Tile label="Harga modal (HPP)" value={rupiah(data.hpp)} />
            <Tile
              label="Laba kotor"
              value={rupiah(data.gross_profit)}
              hint={partial ? 'Dari penjualan yang modalnya sudah diisi' : `${data.orders} pesanan`}
            />
            <Tile label="Margin" value={pctText(data.gross_profit, data.costed_net)} hint="Laba kotor dibagi penjualan" />
          </div>

          <section aria-label="Laba per produk">
            <h2 className="mb-3 font-semibold">Laba per produk ({data.days} hari terakhir)</h2>
            {data.products.length === 0 ? (
              <p className="text-sm text-ink-900/60">Belum ada penjualan pada rentang ini.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-pink-baby-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-pink-baby-50 text-xs text-ink-900/60">
                    <tr>
                      <th className="px-3 py-2">Produk</th>
                      <th className="px-3 py-2 text-right">Terjual</th>
                      <th className="px-3 py-2 text-right">Penjualan</th>
                      <th className="px-3 py-2 text-right">Modal</th>
                      <th className="px-3 py-2 text-right">Laba</th>
                      <th className="px-3 py-2 text-right">Margin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.products.map((p) => (
                      <tr key={p.name} className="border-t border-pink-baby-200">
                        <td className="px-3 py-2">
                          {p.name}
                          {p.uncosted_net > 0 && (
                            <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                              {p.costed_net === 0 ? 'Modal kosong' : 'Sebagian tanpa modal'}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">{p.qty}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{rupiah(p.net_sales)}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{rupiah(p.hpp)}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap font-medium">{rupiah(p.profit)}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{pctText(p.profit, p.costed_net)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
