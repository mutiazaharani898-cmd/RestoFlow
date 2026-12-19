import { useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Minus, Plus, Search, Trash2, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { Membership } from '../auth/useMembership'
import { rupiah } from '../../lib/format'
import ReceiptModal from '../orders/ReceiptModal'
import ShiftBanner from '../shift/ShiftBanner'
import { computeCharges, pct, type DiscountType } from '../../lib/charges'
import {
  useCategories,
  useProducts,
  useVariants,
  type Product,
  type Variant,
} from '../menu/useMenu'

type Line = {
  key: string
  product_id: string
  variant_id: string | null
  name: string
  price: number
  qty: number
}
type Method = 'cash' | 'qris' | 'transfer'
type OrderType = 'dine_in' | 'takeaway'

const methods: { id: Method; label: string }[] = [
  { id: 'cash', label: 'Tunai' },
  { id: 'qris', label: 'QRIS' },
  { id: 'transfer', label: 'Transfer' },
]

const input =
  'w-full rounded-lg border border-pink-baby-200 bg-white px-3 py-2 text-sm outline-none focus:border-burgundy-600'

export default function PosPage() {
  const membership = useOutletContext<Membership>()
  const qc = useQueryClient()
  const { data: categories = [] } = useCategories(membership.tenant_id)
  const { data: products = [], isLoading } = useProducts(membership.tenant_id)
  const { data: variants = [] } = useVariants(membership.tenant_id)

  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState('all')
  const [cart, setCart] = useState<Line[]>([])
  const [picking, setPicking] = useState<Product | null>(null)
  const [orderType, setOrderType] = useState<OrderType>('dine_in')
  const [tableLabel, setTableLabel] = useState('')
  const [method, setMethod] = useState<Method>('cash')
  const [received, setReceived] = useState('')
  const [discountType, setDiscountType] = useState<DiscountType>('none')
  const [discountValue, setDiscountValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ id: string; order_no: number; change: number } | null>(null)
  const [showReceipt, setShowReceipt] = useState(false)

  const variantsOf = (productId: string) => variants.filter((v) => v.product_id === productId)

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter(
      (p) =>
        p.is_active &&
        (selected === 'all' || p.category_id === selected) &&
        p.name.toLowerCase().includes(q),
    )
  }, [products, selected, search])

  const subtotal = cart.reduce((sum, l) => sum + l.price * l.qty, 0)
  const servicePct = membership.tenants.service_percent
  const taxPct = membership.tenants.tax_percent
  const discountNum = Number(discountValue.replace(',', '.')) || 0
  const charges = computeCharges(subtotal, discountType, discountNum, servicePct, taxPct)
  const total = charges.total
  const receivedNum = Number(received) || 0
  const change = receivedNum - total
  const canPay = cart.length > 0 && !busy && !charges.invalid && (method !== 'cash' || receivedNum >= total)

  function addLine(p: Product, v?: Variant) {
    const key = `${p.id}:${v?.id ?? ''}`
    setDone(null)
    setCart((prev) => {
      const i = prev.findIndex((l) => l.key === key)
      if (i >= 0) {
        return prev.map((l, idx) => (idx === i ? { ...l, qty: Math.min(l.qty + 1, 99) } : l))
      }
      return [
        ...prev,
        {
          key,
          product_id: p.id,
          variant_id: v?.id ?? null,
          name: v ? `${p.name} (${v.name})` : p.name,
          price: v ? v.price : p.price,
          qty: 1,
        },
      ]
    })
  }

  function changeQty(key: string, delta: number) {
    setCart((prev) =>
      prev.flatMap((l) => {
        if (l.key !== key) return [l]
        const qty = l.qty + delta
        return qty <= 0 ? [] : [{ ...l, qty: Math.min(qty, 99) }]
      }),
    )
  }

  // Jumlah produk ini yang sudah ada di keranjang (semua varian)
  const inCart = (productId: string) =>
    cart.filter((l) => l.product_id === productId).reduce((s, l) => s + l.qty, 0)
  const soldOut = (p: Product) => p.track_stock && inCart(p.id) >= p.stock

  function onProductClick(p: Product) {
    if (soldOut(p)) return
    if (variantsOf(p.id).length === 0) addLine(p)
    else setPicking(p)
  }

  async function pay() {
    setBusy(true)
    setError('')
    const { data, error: err } = await supabase.rpc('create_order', {
      p_tenant_id: membership.tenant_id,
      p_items: cart.map((l) => ({
        product_id: l.product_id,
        variant_id: l.variant_id,
        qty: l.qty,
      })),
      p_order_type: orderType,
      p_table_label: orderType === 'dine_in' ? tableLabel : '',
      p_payment_method: method,
      p_received: method === 'cash' ? receivedNum : null,
      p_discount_type: discountType,
      p_discount_value: discountType === 'none' ? 0 : discountNum,
    })
    setBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    const res = data as { id: string; order_no: number; total: number }
    setDone({ id: res.id, order_no: res.order_no, change: method === 'cash' ? receivedNum - res.total : 0 })
    setCart([])
    setReceived('')
    setTableLabel('')
    setDiscountType('none')
    setDiscountValue('')
    qc.invalidateQueries({ queryKey: ['orders'] })
    qc.invalidateQueries({ queryKey: ['products'] })
    qc.invalidateQueries({ queryKey: ['ingredients'] })
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold">Kasir</h1>
      <p className="mb-6 text-sm text-ink-900/60">Pilih produk, isi keranjang, lalu bayar.</p>
      <ShiftBanner tenantId={membership.tenant_id} />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <section>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative min-w-52 flex-1">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-900/40"
              />
              <input
                className={`${input} pl-9`}
                placeholder="Cari produk"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {[{ id: 'all', name: 'Semua' }, ...categories].map((c) => (
              <button
                key={c.id}
                onClick={() => setSelected(c.id)}
                className={`rounded-full px-3 py-1.5 text-sm ${
                  selected === c.id
                    ? 'bg-burgundy-700 text-white'
                    : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-200'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          {isLoading && <p className="text-sm text-ink-900/60">Memuat...</p>}
          {!isLoading && shown.length === 0 && (
            <p className="rounded-xl bg-white p-6 text-center text-sm text-ink-900/60 ring-1 ring-pink-baby-200">
              Tidak ada produk aktif. Tambahkan produk di halaman Menu.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {shown.map((p) => {
              const pv = variantsOf(p.id)
              const lowest = pv.length ? Math.min(...pv.map((v) => v.price)) : p.price
              const out = soldOut(p)
              const left = p.stock - inCart(p.id)
              return (
                <button
                  key={p.id}
                  onClick={() => onProductClick(p)}
                  disabled={out}
                  className="rounded-xl bg-white p-4 text-left ring-1 ring-pink-baby-200 transition hover:ring-burgundy-600 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:ring-pink-baby-200"
                >
                  <p className="font-medium">{p.name}</p>
                  <p className="mt-1 text-sm text-burgundy-700">
                    {pv.length ? `Mulai ${rupiah(lowest)}` : rupiah(p.price)}
                  </p>
                  {pv.length > 0 && (
                    <p className="mt-1 text-xs text-ink-900/50">
                      {pv.map((v) => v.name).join(' / ')}
                    </p>
                  )}
                  {p.track_stock && (
                    <p
                      className={`mt-1 text-xs ${
                        out ? 'font-medium text-red-700' : left <= p.low_stock ? 'font-medium text-amber-700' : 'text-ink-900/50'
                      }`}
                    >
                      {out ? 'Stok habis' : `Sisa ${left}`}
                    </p>
                  )}
                </button>
              )
            })}
          </div>
        </section>

        <aside className="h-fit space-y-4 rounded-xl bg-white p-4 ring-1 ring-pink-baby-200 xl:sticky xl:top-8">
          <h2 className="text-sm font-semibold text-burgundy-700">Keranjang</h2>

          {done && (
            <div className="flex items-start gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-800">
              <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-medium">Pesanan #{done.order_no} berhasil dibuat</p>
                {done.change > 0 && <p>Kembalian: {rupiah(done.change)}</p>}
                <button
                  onClick={() => setShowReceipt(true)}
                  className="mt-1 font-medium underline hover:no-underline"
                >
                  Cetak struk
                </button>
              </div>
            </div>
          )}

          {cart.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-900/50">Keranjang masih kosong.</p>
          ) : (
            <ul className="space-y-2">
              {cart.map((l) => (
                <li key={l.key} className="rounded-lg bg-pink-baby-50 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium">{l.name}</p>
                    <button
                      aria-label="Hapus dari keranjang"
                      className="text-burgundy-700/70 hover:text-burgundy-700"
                      onClick={() => changeQty(l.key, -l.qty)}
                    >
                      <Trash2 size={15} strokeWidth={1.75} />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <button
                        aria-label="Kurangi"
                        className="grid h-7 w-7 place-items-center rounded-full bg-white ring-1 ring-pink-baby-200"
                        onClick={() => changeQty(l.key, -1)}
                      >
                        <Minus size={14} />
                      </button>
                      <span className="w-6 text-center text-sm">{l.qty}</span>
                      <button
                        aria-label="Tambah"
                        className="grid h-7 w-7 place-items-center rounded-full bg-white ring-1 ring-pink-baby-200"
                        onClick={() => changeQty(l.key, 1)}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <p className="text-sm">{rupiah(l.price * l.qty)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'dine_in', label: 'Makan di tempat' },
                { id: 'takeaway', label: 'Bawa pulang' },
              ] as { id: OrderType; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setOrderType(t.id)}
                className={`rounded-lg px-3 py-2 text-sm ${
                  orderType === t.id
                    ? 'bg-burgundy-700 text-white'
                    : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {orderType === 'dine_in' && (
            <input
              className={input}
              placeholder="Nomor meja, cth 5"
              value={tableLabel}
              onChange={(e) => setTableLabel(e.target.value)}
            />
          )}

          <div className="grid grid-cols-3 gap-2">
            {methods.map((m) => (
              <button
                key={m.id}
                onClick={() => setMethod(m.id)}
                className={`rounded-lg px-3 py-2 text-sm ${
                  method === m.id
                    ? 'bg-burgundy-700 text-white'
                    : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {method === 'cash' && (
            <div className="space-y-2">
              <input
                type="number"
                min={0}
                className={input}
                placeholder="Uang diterima"
                value={received}
                onChange={(e) => setReceived(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                {[total, 50000, 100000]
                  .filter((n) => n > 0)
                  .map((n, i) => (
                    <button
                      key={`${n}-${i}`}
                      className="rounded-full border border-pink-baby-200 px-3 py-1 text-xs text-burgundy-700 hover:bg-pink-baby-200"
                      onClick={() => setReceived(String(n))}
                    >
                      {i === 0 ? 'Uang pas' : rupiah(n)}
                    </button>
                  ))}
              </div>
              {received !== '' && (
                <p className={`text-sm ${change < 0 ? 'text-red-600' : 'text-ink-900/70'}`}>
                  {change < 0 ? `Kurang ${rupiah(-change)}` : `Kembalian ${rupiah(change)}`}
                </p>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-sm text-ink-900/70">Diskon</span>
              <div className="ml-auto flex gap-1" role="group" aria-label="Jenis diskon">
                {(
                  [
                    ['none', 'Tidak ada'],
                    ['amount', 'Rp'],
                    ['percent', '%'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={discountType === id}
                    onClick={() => setDiscountType(id)}
                    className={`rounded-full px-3 py-1 text-xs ${
                      discountType === id
                        ? 'bg-burgundy-700 text-white'
                        : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {discountType !== 'none' && (
              <input
                className={input}
                inputMode="decimal"
                aria-label="Nilai diskon"
                placeholder={discountType === 'percent' ? 'Diskon dalam %, cth 10' : 'Diskon dalam rupiah, cth 5000'}
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
              />
            )}
            {charges.invalid && <p className="text-sm text-red-600">{charges.invalid}</p>}
          </div>

          <dl className="space-y-1 border-t border-pink-baby-200 pt-3 text-sm">
            {(charges.discount > 0 || charges.service > 0 || charges.tax > 0) && (
              <div className="flex justify-between text-ink-900/70">
                <dt>Subtotal</dt>
                <dd>{rupiah(charges.subtotal)}</dd>
              </div>
            )}
            {charges.discount > 0 && (
              <div className="flex justify-between text-ink-900/70">
                <dt>Diskon</dt>
                <dd>-{rupiah(charges.discount)}</dd>
              </div>
            )}
            {subtotal > 0 && servicePct > 0 && (
              <div className="flex justify-between text-ink-900/70">
                <dt>Layanan {pct(servicePct)}%</dt>
                <dd>{rupiah(charges.service)}</dd>
              </div>
            )}
            {subtotal > 0 && taxPct > 0 && (
              <div className="flex justify-between text-ink-900/70">
                <dt>Pajak {pct(taxPct)}%</dt>
                <dd>{rupiah(charges.tax)}</dd>
              </div>
            )}
            <div className="flex items-center justify-between pt-1">
              <dt className="text-sm text-ink-900/70">Total</dt>
              <dd className="text-xl font-semibold text-burgundy-700">{rupiah(total)}</dd>
            </div>
          </dl>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <button
            disabled={!canPay}
            onClick={pay}
            className="w-full rounded-lg bg-burgundy-700 py-3 font-medium text-white hover:bg-burgundy-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Memproses...' : 'Bayar'}
          </button>
        </aside>
      </div>

      {picking && (
        <div
          className="fixed inset-0 z-10 grid place-items-center bg-black/40 px-4"
          onClick={() => setPicking(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold">{picking.name}</h3>
              <button aria-label="Tutup" onClick={() => setPicking(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="space-y-2">
              {variantsOf(picking.id).map((v) => (
                <button
                  key={v.id}
                  className="flex w-full items-center justify-between rounded-lg bg-pink-baby-50 px-4 py-3 text-left hover:bg-pink-baby-200"
                  onClick={() => {
                    addLine(picking, v)
                    setPicking(null)
                  }}
                >
                  <span className="font-medium">{v.name}</span>
                  <span className="text-burgundy-700">{rupiah(v.price)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {showReceipt && done && (
        <ReceiptModal
          orderId={done.id}
          tenantName={membership.tenants.name}
          onClose={() => setShowReceipt(false)}
        />
      )}
    </div>
  )
}
