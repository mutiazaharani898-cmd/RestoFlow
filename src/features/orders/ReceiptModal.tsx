import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { Printer, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { rupiah } from '../../lib/format'

type ReceiptOrder = {
  id: string
  order_no: number
  order_type: 'dine_in' | 'takeaway'
  table_label: string | null
  status: string
  payment_status: 'paid' | 'unpaid'
  subtotal: number
  discount: number
  service: number
  tax: number
  total: number
  created_at: string
  order_items: { name: string; unit_price: number; qty: number; line_total: number }[]
  payments: { method: string; amount: number; received: number | null }[]
}

const methodLabel: Record<string, string> = { cash: 'Tunai', qris: 'QRIS', transfer: 'Transfer' }

function readWidth(): 58 | 80 {
  try {
    return localStorage.getItem('receipt-width') === '58' ? 58 : 80
  } catch {
    return 80
  }
}

function Row({ left, right, bold }: { left: string; right: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${bold ? 'font-bold' : ''}`}>
      <span className="whitespace-nowrap">{left}</span>
      <span className="whitespace-nowrap">{right}</span>
    </div>
  )
}

export default function ReceiptModal({
  orderId,
  tenantName,
  onClose,
}: {
  orderId: string
  tenantName: string
  onClose: () => void
}) {
  const [width, setWidth] = useState<58 | 80>(readWidth)
  const { data: o, error, isLoading } = useQuery({
    queryKey: ['receipt', orderId],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select(
          'id, order_no, order_type, table_label, status, payment_status, subtotal, discount, service, tax, total, created_at, order_items(name, unit_price, qty, line_total), payments(method, amount, received)',
        )
        .eq('id', orderId)
        .single()
      if (error) throw new Error(error.message)
      return data as unknown as ReceiptOrder
    },
  })

  function pickWidth(w: 58 | 80) {
    setWidth(w)
    try {
      localStorage.setItem('receipt-width', String(w))
    } catch {
      /* penyimpanan tidak tersedia, abaikan */
    }
  }

  const pay = o?.payments[0]
  const change = pay?.method === 'cash' && pay.received != null ? pay.received - o!.total : 0

  return createPortal(
    <div
      className="receipt-portal fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/40 p-4 print:static print:block print:overflow-visible print:bg-transparent print:p-0"
      role="dialog"
      aria-label="Struk"
    >
      <div className="w-full max-w-sm rounded-xl bg-white p-4 shadow-xl print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        <div className="mb-3 flex items-center justify-between print:hidden">
          <h2 className="font-semibold">Struk</h2>
          <button aria-label="Tutup" onClick={onClose} className="p-1 text-ink-900/60 hover:text-ink-900">
            <X size={18} />
          </button>
        </div>

        <div className="mb-3 flex items-center gap-2 text-sm print:hidden">
          <span className="text-ink-900/60">Kertas:</span>
          {([58, 80] as const).map((w) => (
            <button
              key={w}
              aria-pressed={width === w}
              onClick={() => pickWidth(w)}
              className={`rounded-full px-3 py-1 text-xs ${
                width === w
                  ? 'bg-burgundy-700 text-white'
                  : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200'
              }`}
            >
              {w} mm
            </button>
          ))}
        </div>

        {isLoading && <p className="text-sm text-ink-900/60">Memuat struk...</p>}
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error.message}</p>}

        {o && (
          <div className="overflow-x-auto rounded-lg bg-pink-baby-50 p-3 print:overflow-visible print:bg-transparent print:p-0">
            <div
              id="receipt-print"
              className="mx-auto bg-white p-2 font-mono text-[12px] leading-snug text-black"
              style={{ width: width === 58 ? '48mm' : '72mm' }}
            >
              <p className="text-center text-sm font-bold">{tenantName}</p>
              <p className="text-center">
                {new Date(o.created_at).toLocaleString('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
              <div className="my-1 border-t border-dashed border-black" />
              <Row left={`Pesanan #${o.order_no}`} right={o.order_type === 'dine_in' ? `Meja ${o.table_label ?? '-'}` : 'Bawa pulang'} />
              <div className="my-1 border-t border-dashed border-black" />

              {o.order_items.map((it, i) => (
                <div key={i} className="mb-1">
                  <p>{it.name}</p>
                  <Row left={`${it.qty} x ${rupiah(it.unit_price).replace('Rp', '').trim()}`} right={rupiah(it.line_total)} />
                </div>
              ))}

              <div className="my-1 border-t border-dashed border-black" />
              <Row left="Subtotal" right={rupiah(o.subtotal)} />
              {o.discount > 0 && <Row left="Diskon" right={`-${rupiah(o.discount)}`} />}
              {o.service > 0 && <Row left="Layanan" right={rupiah(o.service)} />}
              {o.tax > 0 && <Row left="Pajak" right={rupiah(o.tax)} />}
              <Row left="TOTAL" right={rupiah(o.total)} bold />
              <div className="my-1 border-t border-dashed border-black" />
              {o.payment_status === 'unpaid' ? (
                <p className="text-center font-bold">BELUM DIBAYAR</p>
              ) : (
                <Row left="Bayar" right={methodLabel[pay?.method ?? ''] ?? '-'} />
              )}
              {pay?.method === 'cash' && pay.received != null && (
                <>
                  <Row left="Diterima" right={rupiah(pay.received)} />
                  <Row left="Kembali" right={rupiah(change)} />
                </>
              )}
              {o.status === 'cancelled' && <p className="mt-1 text-center font-bold">** DIBATALKAN **</p>}
              <div className="my-1 border-t border-dashed border-black" />
              <p className="text-center">Terima kasih</p>
              <p className="text-center">Powered by RestoFlow</p>
            </div>
          </div>
        )}

        <button
          disabled={!o}
          onClick={() => window.print()}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-burgundy-700 py-2.5 text-sm font-medium text-white hover:bg-burgundy-600 disabled:opacity-50 print:hidden"
        >
          <Printer size={16} /> Cetak
        </button>
      </div>
    </div>,
    document.body,
  )
}
