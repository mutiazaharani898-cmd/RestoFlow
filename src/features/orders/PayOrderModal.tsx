import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { rupiah } from '../../lib/format'

type Method = 'cash' | 'qris' | 'transfer'
const methods: { id: Method; label: string }[] = [
  { id: 'cash', label: 'Tunai' },
  { id: 'qris', label: 'QRIS' },
  { id: 'transfer', label: 'Transfer' },
]

// Kasir menerima pembayaran untuk pesanan yang dibuat pelanggan lewat QR.
export default function PayOrderModal({
  order,
  onClose,
  onPaid,
}: {
  order: { id: string; order_no: number; total: number }
  onClose: () => void
  onPaid: (orderId: string) => void
}) {
  const [method, setMethod] = useState<Method>('cash')
  const [received, setReceived] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const receivedNum = Number(received.replace(/\D/g, '')) || 0
  const change = receivedNum - order.total
  const canPay = !busy && (method !== 'cash' || receivedNum >= order.total)

  async function pay(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error: err } = await supabase.rpc('pay_order', {
      p_order_id: order.id,
      p_method: method,
      p_received: method === 'cash' ? receivedNum : null,
    })
    setBusy(false)
    if (err) return setError(err.message)
    onPaid(order.id)
  }

  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-label="Terima pembayaran">
      <form onSubmit={pay} className="w-full max-w-sm space-y-4 rounded-xl bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Terima pembayaran #{order.order_no}</h2>
          <button type="button" aria-label="Tutup" onClick={onClose} className="p-1 text-ink-900/60">
            <X size={18} />
          </button>
        </div>
        <p className="text-3xl font-semibold text-burgundy-700">{rupiah(order.total)}</p>

        <div className="flex gap-2" role="group" aria-label="Metode pembayaran">
          {methods.map((m) => (
            <button
              type="button"
              key={m.id}
              aria-pressed={method === m.id}
              onClick={() => setMethod(m.id)}
              className={`flex-1 rounded-lg py-2 text-sm ${
                method === m.id ? 'bg-burgundy-700 text-white' : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {method === 'cash' && (
          <div className="space-y-2">
            <input
              className="w-full rounded-lg border border-pink-baby-200 px-3 py-2 text-sm outline-none focus:border-burgundy-600"
              inputMode="numeric"
              placeholder="Uang diterima"
              aria-label="Uang diterima"
              value={received}
              onChange={(e) => setReceived(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              {[order.total, 50000, 100000].map((v, i) => (
                <button
                  type="button"
                  key={i}
                  onClick={() => setReceived(String(v))}
                  className="rounded-full px-3 py-1 text-xs text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-200"
                >
                  {i === 0 ? 'Uang pas' : rupiah(v)}
                </button>
              ))}
            </div>
            {receivedNum > 0 && (
              <p className={`text-sm ${change >= 0 ? 'text-green-800' : 'text-red-700'}`}>
                {change >= 0 ? `Kembalian: ${rupiah(change)}` : `Kurang: ${rupiah(-change)}`}
              </p>
            )}
          </div>
        )}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button
          disabled={!canPay}
          className="w-full rounded-lg bg-burgundy-700 py-2.5 text-sm font-medium text-white hover:bg-burgundy-600 disabled:opacity-50"
        >
          {busy ? 'Memproses...' : 'Konfirmasi pembayaran'}
        </button>
      </form>
    </div>,
    document.body,
  )
}
