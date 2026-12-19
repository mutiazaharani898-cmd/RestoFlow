import { useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Coffee, Minus, Plus, ShoppingBag, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { rupiah } from '../../lib/format'
import { computeCharges, pct } from '../../lib/charges'

type Variant = { id: string; name: string; price: number }
type PublicProduct = {
  id: string
  category_id: string | null
  name: string
  description: string | null
  price: number
  sold_out: boolean
  variants: Variant[]
}
type PublicMenu = {
  name: string
  tax_percent: number
  service_percent: number
  categories: { id: string; name: string }[]
  products: PublicProduct[]
}
type Line = { key: string; product_id: string; variant_id: string | null; name: string; price: number; qty: number }
type OrderStatus = { order_no: number; status: string; payment_status: 'paid' | 'unpaid'; total: number }

const statusText: Record<string, string> = {
  pending: 'Pesanan diterima',
  preparing: 'Sedang dibuat',
  ready: 'Siap diambil',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
}

const input =
  'w-full rounded-lg border border-pink-baby-200 bg-white px-3 py-2.5 text-base outline-none focus:border-burgundy-600'

function storageKey(code: string) {
  return `qr-last-${code}`
}
function loadLast(code: string): string | null {
  try {
    return localStorage.getItem(storageKey(code))
  } catch {
    return null
  }
}
function saveLast(code: string, id: string | null) {
  try {
    if (id) localStorage.setItem(storageKey(code), id)
    else localStorage.removeItem(storageKey(code))
  } catch {
    /* penyimpanan tidak tersedia, abaikan */
  }
}

function OrderTracker({ code, orderId, onNew }: { code: string; orderId: string; onNew: () => void }) {
  const { data, error } = useQuery({
    queryKey: ['public-order', code, orderId],
    refetchInterval: 5000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('public_order_status', { p_code: code, p_order_id: orderId })
      if (error) throw new Error(error.message)
      return data as OrderStatus
    },
  })

  if (error) {
    return (
      <div className="mx-auto max-w-md p-6 text-center">
        <p className="mb-4 text-sm text-ink-900/70">Pesanan tidak ditemukan.</p>
        <button onClick={onNew} className="rounded-lg bg-burgundy-700 px-5 py-2.5 font-medium text-white">
          Pesan lagi
        </button>
      </div>
    )
  }
  if (!data) return <p className="p-6 text-center text-sm text-ink-900/60">Memuat pesanan...</p>

  const unpaid = data.payment_status === 'unpaid' && data.status !== 'cancelled'
  const finished = data.status === 'completed' || data.status === 'cancelled'
  return (
    <div className="mx-auto max-w-md p-6 text-center">
      <CheckCircle2 className="mx-auto mb-3 text-green-700" size={44} />
      <p className="text-sm text-ink-900/60">Nomor pesanan</p>
      <p className="text-5xl font-bold text-burgundy-700">#{data.order_no}</p>
      <p className="mt-4 text-lg font-semibold">{statusText[data.status] ?? data.status}</p>
      {unpaid && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Silakan bayar <strong>{rupiah(data.total)}</strong> di kasir dengan menyebutkan nomor pesanan Anda.
        </p>
      )}
      {data.payment_status === 'paid' && !finished && (
        <p className="mt-3 rounded-lg bg-green-50 p-3 text-sm text-green-800">Pembayaran sudah diterima. Terima kasih!</p>
      )}
      <p className="mt-4 text-xs text-ink-900/50">Halaman ini diperbarui otomatis.</p>
      <button
        onClick={onNew}
        className="mt-6 rounded-lg px-5 py-2.5 font-medium text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-200"
      >
        {finished ? 'Pesan lagi' : 'Tambah pesanan baru'}
      </button>
    </div>
  )
}

export default function PublicMenuPage() {
  const { code = '' } = useParams()
  const [params] = useSearchParams()
  const tableFromLink = (params.get('meja') ?? '').slice(0, 20)

  const [trackId, setTrackId] = useState<string | null>(() => loadLast(code))
  const [cart, setCart] = useState<Line[]>([])
  const [category, setCategory] = useState<string>('all')
  const [open, setOpen] = useState(false)
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway'>(tableFromLink ? 'dine_in' : 'dine_in')
  const [table, setTable] = useState(tableFromLink)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const { data: menu, error: menuError, isLoading } = useQuery({
    queryKey: ['public-menu', code],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('public_menu', { p_code: code })
      if (error) throw new Error(error.message)
      const m = data as PublicMenu
      return { ...m, tax_percent: Number(m.tax_percent), service_percent: Number(m.service_percent) }
    },
  })

  useEffect(() => {
    if (menu) document.title = `Pesan di ${menu.name}`
  }, [menu])

  const visible = useMemo(
    () => (menu?.products ?? []).filter((p) => category === 'all' || p.category_id === category),
    [menu, category],
  )

  if (isLoading) return <p className="p-10 text-center text-burgundy-700">Memuat menu...</p>
  if (menuError || !menu) {
    return (
      <div className="grid min-h-screen place-items-center px-6 text-center">
        <div>
          <Coffee className="mx-auto mb-3 text-burgundy-700" size={36} />
          <p className="font-semibold">Menu tidak tersedia</p>
          <p className="mt-1 text-sm text-ink-900/60">
            Pemesanan lewat QR belum aktif atau link tidak valid. Silakan pesan langsung ke kasir.
          </p>
        </div>
      </div>
    )
  }

  const subtotal = cart.reduce((s, l) => s + l.price * l.qty, 0)
  const count = cart.reduce((s, l) => s + l.qty, 0)
  const charges = computeCharges(subtotal, 'none', 0, menu.service_percent, menu.tax_percent)

  function add(p: PublicProduct, v?: Variant) {
    const key = `${p.id}:${v?.id ?? ''}`
    setCart((c) => {
      const found = c.find((l) => l.key === key)
      if (found) return c.map((l) => (l.key === key ? { ...l, qty: Math.min(l.qty + 1, 20) } : l))
      return [
        ...c,
        { key, product_id: p.id, variant_id: v?.id ?? null, name: v ? `${p.name} (${v.name})` : p.name, price: v?.price ?? p.price, qty: 1 },
      ]
    })
  }
  const change = (key: string, d: number) =>
    setCart((c) => c.map((l) => (l.key === key ? { ...l, qty: l.qty + d } : l)).filter((l) => l.qty > 0))

  async function submit() {
    setError('')
    if (orderType === 'dine_in' && !table.trim()) return setError('Isi nomor meja Anda.')
    setBusy(true)
    const { data, error: err } = await supabase.rpc('create_public_order', {
      p_code: code,
      p_items: cart.map((l) => ({ product_id: l.product_id, variant_id: l.variant_id, qty: l.qty })),
      p_order_type: orderType,
      p_table_label: orderType === 'dine_in' ? table.trim() : null,
      p_customer_name: name.trim() || null,
    })
    setBusy(false)
    if (err) return setError(err.message)
    const id = (data as { id: string }).id
    saveLast(code, id)
    setTrackId(id)
    setCart([])
    setOpen(false)
  }

  if (trackId) {
    return (
      <Shell title={menu.name}>
        <OrderTracker
          code={code}
          orderId={trackId}
          onNew={() => {
            saveLast(code, null)
            setTrackId(null)
          }}
        />
      </Shell>
    )
  }

  return (
    <Shell title={menu.name} sub={tableFromLink ? `Meja ${tableFromLink}` : undefined}>
      <div className="mx-auto max-w-2xl px-4 pb-28">
        {menu.categories.length > 0 && (
          <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 py-1">
            {[{ id: 'all', name: 'Semua' }, ...menu.categories].map((c) => (
              <button
                key={c.id}
                onClick={() => setCategory(c.id)}
                aria-pressed={category === c.id}
                className={`shrink-0 rounded-full px-4 py-1.5 text-sm ${
                  category === c.id ? 'bg-burgundy-700 text-white' : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}

        {visible.length === 0 && <p className="py-10 text-center text-sm text-ink-900/60">Belum ada menu.</p>}
        <ul className="space-y-3">
          {visible.map((p) => (
            <li key={p.id} className="rounded-xl bg-white p-4 ring-1 ring-pink-baby-200">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{p.name}</p>
                  {p.description && <p className="mt-0.5 text-sm text-ink-900/60">{p.description}</p>}
                  {p.variants.length === 0 && <p className="mt-1 font-semibold text-burgundy-700">{rupiah(p.price)}</p>}
                </div>
                {p.variants.length === 0 &&
                  (p.sold_out ? (
                    <span className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600">Habis</span>
                  ) : (
                    <button
                      aria-label={`Tambah ${p.name}`}
                      onClick={() => add(p)}
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-burgundy-700 text-white"
                    >
                      <Plus size={18} />
                    </button>
                  ))}
              </div>
              {p.variants.length > 0 &&
                (p.sold_out ? (
                  <p className="mt-2 text-sm text-gray-600">Habis</p>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {p.variants.map((v) => (
                      <button
                        key={v.id}
                        aria-label={`Tambah ${p.name} ${v.name}`}
                        onClick={() => add(p, v)}
                        className="flex items-center gap-2 rounded-full bg-pink-baby-50 py-1.5 pr-1.5 pl-4 text-sm ring-1 ring-pink-baby-200"
                      >
                        <span>
                          {v.name} · <span className="font-semibold text-burgundy-700">{rupiah(v.price)}</span>
                        </span>
                        <span className="grid h-7 w-7 place-items-center rounded-full bg-burgundy-700 text-white">
                          <Plus size={14} />
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
            </li>
          ))}
        </ul>
      </div>

      {count > 0 && !open && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-pink-baby-200 bg-white p-3">
          <button
            onClick={() => setOpen(true)}
            className="mx-auto flex w-full max-w-2xl items-center justify-between rounded-xl bg-burgundy-700 px-5 py-3.5 font-medium text-white"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag size={18} /> Lihat pesanan ({count})
            </span>
            <span>{rupiah(subtotal)}</span>
          </button>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-30 flex items-end bg-black/40 sm:items-center sm:justify-center" role="dialog" aria-label="Pesanan Anda">
          <div className="max-h-[92vh] w-full overflow-auto rounded-t-2xl bg-white p-5 sm:max-w-lg sm:rounded-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Pesanan Anda</h2>
              <button aria-label="Tutup" onClick={() => setOpen(false)} className="p-1 text-ink-900/60">
                <X size={20} />
              </button>
            </div>

            <ul className="mb-4 divide-y divide-pink-baby-200/70">
              {cart.map((l) => (
                <li key={l.key} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{l.name}</p>
                    <p className="text-sm text-ink-900/60">{rupiah(l.price)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button aria-label={`Kurangi ${l.name}`} onClick={() => change(l.key, -1)} className="grid h-8 w-8 place-items-center rounded-full ring-1 ring-pink-baby-200">
                      <Minus size={14} />
                    </button>
                    <span className="w-6 text-center font-medium">{l.qty}</span>
                    <button aria-label={`Tambah ${l.name} lagi`} onClick={() => change(l.key, 1)} className="grid h-8 w-8 place-items-center rounded-full ring-1 ring-pink-baby-200">
                      <Plus size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mb-3 grid grid-cols-2 gap-2">
              {(
                [
                  ['dine_in', 'Makan di tempat'],
                  ['takeaway', 'Bawa pulang'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setOrderType(id)}
                  aria-pressed={orderType === id}
                  className={`rounded-lg px-3 py-2.5 text-sm ${
                    orderType === id ? 'bg-burgundy-700 text-white' : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {orderType === 'dine_in' && (
              <input
                className={`${input} mb-3`}
                placeholder="Nomor meja, cth 5"
                aria-label="Nomor meja"
                maxLength={20}
                value={table}
                onChange={(e) => setTable(e.target.value)}
              />
            )}
            <input
              className={`${input} mb-4`}
              placeholder="Nama Anda (opsional)"
              aria-label="Nama"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />

            <dl className="mb-4 space-y-1 text-sm">
              <div className="flex justify-between text-ink-900/70">
                <dt>Subtotal</dt>
                <dd>{rupiah(charges.subtotal)}</dd>
              </div>
              {menu.service_percent > 0 && (
                <div className="flex justify-between text-ink-900/70">
                  <dt>Layanan {pct(menu.service_percent)}%</dt>
                  <dd>{rupiah(charges.service)}</dd>
                </div>
              )}
              {menu.tax_percent > 0 && (
                <div className="flex justify-between text-ink-900/70">
                  <dt>Pajak {pct(menu.tax_percent)}%</dt>
                  <dd>{rupiah(charges.tax)}</dd>
                </div>
              )}
              <div className="flex justify-between pt-1 text-lg font-semibold text-burgundy-700">
                <dt>Total</dt>
                <dd>{rupiah(charges.total)}</dd>
              </div>
            </dl>

            {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <button
              disabled={busy || cart.length === 0}
              onClick={submit}
              className="w-full rounded-xl bg-burgundy-700 py-3.5 font-medium text-white disabled:opacity-50"
            >
              {busy ? 'Mengirim...' : 'Kirim pesanan'}
            </button>
            <p className="mt-2 text-center text-xs text-ink-900/60">Pembayaran dilakukan di kasir.</p>
          </div>
        </div>
      )}
    </Shell>
  )
}

function Shell({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-pink-baby-50">
      <header className="mb-4 bg-burgundy-700 px-4 py-5 text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <Coffee size={26} strokeWidth={1.75} />
          <div>
            <h1 className="text-lg leading-tight font-semibold">{title}</h1>
            {sub && <p className="text-sm text-white/80">{sub}</p>}
          </div>
        </div>
      </header>
      {children}
    </div>
  )
}
