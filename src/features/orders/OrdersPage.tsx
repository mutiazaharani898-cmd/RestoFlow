import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { rupiah } from '../../lib/format'
import type { Membership } from '../auth/useMembership'
import ReceiptModal from './ReceiptModal'
import PayOrderModal from './PayOrderModal'
import { useOrdersRealtime } from './useOrdersRealtime'

type Status = 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled'
type OrderRow = {
  id: string
  order_no: number
  order_type: 'dine_in' | 'takeaway'
  table_label: string | null
  status: Status
  total: number
  created_at: string
  order_items: { name: string; qty: number }[]
  payments: { method: string }[]
  payment_status: 'paid' | 'unpaid'
  source: 'pos' | 'qr'
  customer_name: string | null
}

const statusLabel: Record<Status, string> = {
  pending: 'Baru',
  preparing: 'Diproses',
  ready: 'Siap',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
}
const statusStyle: Record<Status, string> = {
  pending: 'bg-pink-baby-200 text-burgundy-700',
  preparing: 'bg-amber-100 text-amber-800',
  ready: 'bg-sky-100 text-sky-800',
  completed: 'bg-green-100 text-green-800',
  cancelled: 'bg-gray-100 text-gray-600',
}
const nextStep: Partial<Record<Status, { to: Status; text: string }>> = {
  pending: { to: 'preparing', text: 'Proses' },
  preparing: { to: 'ready', text: 'Siap' },
  ready: { to: 'completed', text: 'Selesai' },
}
const methodLabel: Record<string, string> = { cash: 'Tunai', qris: 'QRIS', transfer: 'Transfer' }

const tabs = [
  { id: 'active', label: 'Aktif', statuses: ['pending', 'preparing', 'ready'] },
  { id: 'done', label: 'Selesai', statuses: ['completed'] },
  { id: 'cancelled', label: 'Dibatalkan', statuses: ['cancelled'] },
]

export default function OrdersPage() {
  const membership = useOutletContext<Membership>()
  const qc = useQueryClient()
  const [tab, setTab] = useState('active')
  const [error, setError] = useState('')
  const [receiptId, setReceiptId] = useState<string | null>(null)
  const [payFor, setPayFor] = useState<OrderRow | null>(null)
  const live = useOrdersRealtime(membership.tenant_id)

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['orders', membership.tenant_id],
    refetchInterval: live ? 60000 : 5000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select(
          'id, order_no, order_type, table_label, status, total, created_at, payment_status, source, customer_name, order_items(name, qty), payments(method)',
        )
        .eq('tenant_id', membership.tenant_id)
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw error
      return data as unknown as OrderRow[]
    },
  })

  async function setStatus(id: string, status: Status) {
    setError('')
    const { error: err } = await supabase.from('orders').update({ status }).eq('id', id)
    if (err) setError(err.message)
    else await qc.invalidateQueries({ queryKey: ['orders'] })
  }

  const current = tabs.find((t) => t.id === tab) ?? tabs[0]
  const rows = orders.filter((o) => current.statuses.includes(o.status))
  const count = (id: string) =>
    orders.filter((o) => tabs.find((t) => t.id === id)?.statuses.includes(o.status)).length

  return (
    <div>
      <h1 className="text-2xl font-semibold">Pesanan</h1>
      <p className="mb-6 text-sm text-ink-900/60">
        Daftar diperbarui otomatis. Menampilkan 50 pesanan terakhir.
      </p>

      <div className="mb-4 flex gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-full px-4 py-1.5 text-sm ${
              tab === t.id
                ? 'bg-burgundy-700 text-white'
                : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-200'
            }`}
          >
            {t.label} ({count(t.id)})
          </button>
        ))}
      </div>

      {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {isLoading && <p className="text-sm text-ink-900/60">Memuat...</p>}
      {!isLoading && rows.length === 0 && (
        <p className="rounded-xl bg-white p-6 text-center text-sm text-ink-900/60 ring-1 ring-pink-baby-200">
          Belum ada pesanan di tab ini.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((o) => {
          const step = nextStep[o.status]
          const active = o.status !== 'completed' && o.status !== 'cancelled'
          return (
            <article key={o.id} className="rounded-xl bg-white p-4 ring-1 ring-pink-baby-200">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-lg font-semibold text-burgundy-700">#{o.order_no}</p>
                  <p className="text-xs text-ink-900/60">
                    {new Date(o.created_at).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {' · '}
                    {o.order_type === 'dine_in'
                      ? `Meja ${o.table_label ?? '-'}`
                      : 'Bawa pulang'}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle[o.status]}`}>
                  {statusLabel[o.status]}
                </span>
              </div>

              {(o.source === 'qr' || o.payment_status === 'unpaid') && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  {o.source === 'qr' && (
                    <span className="rounded-full bg-pink-baby-50 px-2.5 py-1 font-medium text-burgundy-700 ring-1 ring-pink-baby-200">
                      Pesan QR{o.customer_name ? ` · ${o.customer_name}` : ''}
                    </span>
                  )}
                  {o.payment_status === 'unpaid' && o.status !== 'cancelled' && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-1 font-medium text-amber-900">
                      Belum dibayar
                    </span>
                  )}
                </div>
              )}

              <ul className="my-3 space-y-1 text-sm">
                {o.order_items.map((it, i) => (
                  <li key={i} className="flex justify-between">
                    <span>{it.name}</span>
                    <span className="text-ink-900/60">x{it.qty}</span>
                  </li>
                ))}
              </ul>

              <div className="flex items-center justify-between border-t border-pink-baby-200 pt-3 text-sm">
                <span className="text-ink-900/60">
                  {o.payment_status === 'unpaid' ? 'Belum dibayar' : (methodLabel[o.payments[0]?.method ?? ''] ?? '-')}
                </span>
                <span className="font-semibold">{rupiah(o.total)}</span>
              </div>

              <button
                className="mt-3 w-full rounded-lg py-1.5 text-sm text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-50"
                onClick={() => setReceiptId(o.id)}
              >
                Struk
              </button>

              {o.payment_status === 'unpaid' && o.status !== 'cancelled' && (
                <button
                  className="mt-3 w-full rounded-lg bg-amber-500 py-2 text-sm font-medium text-ink-900 hover:bg-amber-400"
                  onClick={() => setPayFor(o)}
                >
                  Terima pembayaran
                </button>
              )}

              {active && (
                <div className="mt-3 flex gap-2">
                  {step && (
                    <button
                      className="flex-1 rounded-lg bg-burgundy-700 py-2 text-sm font-medium text-white hover:bg-burgundy-600"
                      onClick={() => setStatus(o.id, step.to)}
                    >
                      {step.text}
                    </button>
                  )}
                  <button
                    className="rounded-lg px-3 py-2 text-sm text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-50"
                    onClick={() => {
                      if (confirm(`Batalkan pesanan #${o.order_no}?`)) {
                        setStatus(o.id, 'cancelled')
                      }
                    }}
                  >
                    Batal
                  </button>
                </div>
              )}
            </article>
          )
        })}
      </div>

      {payFor && (
        <PayOrderModal
          order={payFor}
          onClose={() => setPayFor(null)}
          onPaid={(id) => {
            setPayFor(null)
            qc.invalidateQueries({ queryKey: ['orders'] })
            qc.invalidateQueries({ queryKey: ['receipt'] })
            setReceiptId(id)
          }}
        />
      )}

      {receiptId && (
        <ReceiptModal
          orderId={receiptId}
          tenantName={membership.tenants.name}
          onClose={() => setReceiptId(null)}
        />
      )}
    </div>
  )
}
