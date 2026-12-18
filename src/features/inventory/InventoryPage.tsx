import { useState, type FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { AlertTriangle, Trash2 } from 'lucide-react'
import type { Membership } from '../auth/useMembership'
import { useProducts, type Product } from '../menu/useMenu'
import {
  useIngredients,
  useInventoryActions,
  useMovements,
  useRecipes,
  type Ingredient,
} from './useInventory'

const input =
  'rounded-lg border border-pink-baby-200 bg-white px-3 py-2 text-sm outline-none focus:border-burgundy-600'
const btn =
  'rounded-lg bg-burgundy-700 px-4 py-2 text-sm font-medium text-white hover:bg-burgundy-600 disabled:opacity-50'
const ghost =
  'rounded-lg px-3 py-1.5 text-sm font-medium text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-200'

const num = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 3 })
const units = ['g', 'ml', 'pcs', 'kg', 'l']

const reasonLabel = {
  sale: 'Terjual',
  cancel: 'Pesanan batal',
  restock: 'Stok masuk',
  waste: 'Buang/rusak',
  adjust: 'Hitung ulang',
} as const

// Tahap 1: hanya bahan baku + resep. Ubah ke true untuk mengaktifkan stok produk jadi.
const SHOW_PRODUCT_STOCK = false

type Tab = 'bahan' | 'produk' | 'resep' | 'riwayat'
const tabs: { id: Tab; label: string }[] = [
  { id: 'bahan', label: 'Bahan baku' },
  ...(SHOW_PRODUCT_STOCK ? [{ id: 'produk' as Tab, label: 'Produk jadi' }] : []),
  { id: 'resep', label: 'Resep' },
  { id: 'riwayat', label: 'Riwayat' },
]

function StockBadge({ stock, low }: { stock: number; low: number }) {
  const out = stock <= 0
  const warn = !out && stock <= low
  if (!out && !warn) return null
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
        out ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'
      }`}
    >
      <AlertTriangle size={12} />
      {out ? (stock < 0 ? 'Minus' : 'Habis') : 'Menipis'}
    </span>
  )
}

// Form kecil untuk stok masuk / buang / hitung ulang
function Adjuster({
  current,
  integer,
  onSubmit,
  onClose,
}: {
  current: number
  integer?: boolean
  onSubmit: (change: number, reason: 'restock' | 'waste' | 'adjust', note: string) => Promise<void>
  onClose: () => void
}) {
  const [mode, setMode] = useState<'restock' | 'waste' | 'count'>('restock')
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const v = Number(value.replace(',', '.'))
    if (value.trim() === '' || !Number.isFinite(v) || v < 0) return setErr('Isi jumlah dengan angka 0 atau lebih.')
    if (integer && !Number.isInteger(v)) return setErr('Produk jadi harus bilangan bulat.')
    let change = v
    let reason: 'restock' | 'waste' | 'adjust' = 'restock'
    if (mode === 'waste') {
      change = -v
      reason = 'waste'
    } else if (mode === 'count') {
      change = Math.round((v - current) * 1000) / 1000
      reason = 'adjust'
    }
    if (change === 0) return setErr('Tidak ada perubahan.')
    setBusy(true)
    setErr('')
    try {
      await onSubmit(change, reason, note)
      onClose()
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Gagal menyimpan')
      setBusy(false)
    }
  }

  const modes = [
    { id: 'restock', label: 'Stok masuk' },
    { id: 'waste', label: 'Buang/rusak' },
    { id: 'count', label: 'Hitung ulang' },
  ] as const

  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg bg-pink-baby-50 p-3">
      <div className="flex flex-wrap gap-2">
        {modes.map((m) => (
          <button
            type="button"
            key={m.id}
            onClick={() => setMode(m.id)}
            aria-pressed={mode === m.id}
            className={`rounded-full px-3 py-1 text-xs ${
              mode === m.id ? 'bg-burgundy-700 text-white' : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          className={`${input} w-32`}
          inputMode="decimal"
          placeholder={mode === 'count' ? 'Jumlah sebenarnya' : 'Jumlah'}
          aria-label="Jumlah"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <input
          className={`${input} min-w-40 flex-1`}
          placeholder="Catatan (opsional)"
          aria-label="Catatan"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button className={btn} disabled={busy}>
          Simpan
        </button>
        <button type="button" className={ghost} onClick={onClose}>
          Batal
        </button>
      </div>
      <p className="text-xs text-ink-900/60">
        {mode === 'count'
          ? `Isi jumlah hasil hitung fisik. Stok sistem sekarang: ${num(current)}.`
          : mode === 'restock'
            ? 'Jumlah yang ditambahkan ke stok.'
            : 'Jumlah yang dikurangi dari stok.'}
      </p>
      {err && <p className="text-sm text-red-700">{err}</p>}
    </form>
  )
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl bg-white p-5 ring-1 ring-pink-baby-200">{children}</div>
}

export default function InventoryPage() {
  const membership = useOutletContext<Membership>()
  const tenantId = membership.tenant_id
  const { data: ingredients = [], isLoading } = useIngredients(tenantId)
  const { data: products = [] } = useProducts(tenantId)
  const { data: recipes = [] } = useRecipes(tenantId)
  const { data: movements = [] } = useMovements(tenantId)
  const act = useInventoryActions(tenantId)

  const [tab, setTab] = useState<Tab>('bahan')
  const [adjusting, setAdjusting] = useState<string | null>(null)
  const [error, setError] = useState('')

  // form bahan baru
  const [name, setName] = useState('')
  const [unit, setUnit] = useState('g')
  const [low, setLow] = useState('')

  // form resep
  const [recipeProduct, setRecipeProduct] = useState('')
  const [recipeIngredient, setRecipeIngredient] = useState('')
  const [recipeQty, setRecipeQty] = useState('')

  if (!['owner', 'manager'].includes(membership.role)) {
    return (
      <div className="rounded-xl bg-white p-6 ring-1 ring-pink-baby-200">
        Inventori hanya untuk owner dan manajer.
      </div>
    )
  }

  const guard = async (fn: () => Promise<unknown>) => {
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Terjadi kesalahan')
    }
  }

  const ingById = new Map(ingredients.map((i) => [i.id, i]))
  const prodById = new Map(products.map((p) => [p.id, p]))
  const lowCount =
    ingredients.filter((i) => i.stock <= i.low_stock).length +
    (SHOW_PRODUCT_STOCK ? products.filter((p) => p.track_stock && p.stock <= p.low_stock).length : 0)

  async function addIngredient(e: FormEvent) {
    e.preventDefault()
    const lowNum = low.trim() === '' ? 0 : Number(low.replace(',', '.'))
    if (!name.trim()) return setError('Nama bahan wajib diisi.')
    if (!Number.isFinite(lowNum) || lowNum < 0) return setError('Batas menipis harus angka 0 atau lebih.')
    await guard(async () => {
      await act.addIngredient({ name: name.trim(), unit, low_stock: lowNum })
      setName('')
      setLow('')
    })
  }

  async function addRecipe(e: FormEvent) {
    e.preventDefault()
    const q = Number(recipeQty.replace(',', '.'))
    if (!recipeProduct || !recipeIngredient) return setError('Pilih produk dan bahan.')
    if (!Number.isFinite(q) || q <= 0) return setError('Jumlah bahan harus lebih dari 0.')
    await guard(async () => {
      await act.addRecipeItem({ product_id: recipeProduct, ingredient_id: recipeIngredient, qty: q })
      setRecipeQty('')
    })
  }

  const recipeRows = recipes.filter((r) => r.product_id === recipeProduct)
  const chosenIng = ingById.get(recipeIngredient)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Inventori</h1>
          <p className="text-sm text-ink-900/60">
            Stok berkurang otomatis setiap ada penjualan di Kasir, dan kembali jika pesanan dibatalkan.
          </p>
        </div>
        {lowCount > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-800">
            <AlertTriangle size={14} /> {lowCount} item menipis atau habis
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setTab(t.id)
              setAdjusting(null)
              setError('')
            }}
            className={`rounded-full px-4 py-1.5 text-sm ${
              tab === t.id
                ? 'bg-burgundy-700 text-white'
                : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {tab === 'bahan' && (
        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 font-semibold">Tambah bahan baku</h2>
            <form onSubmit={addIngredient} className="flex flex-wrap gap-2">
              <input
                className={`${input} min-w-48 flex-1`}
                placeholder="Nama bahan, mis. Biji kopi"
                aria-label="Nama bahan"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <select className={input} aria-label="Satuan" value={unit} onChange={(e) => setUnit(e.target.value)}>
                {units.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
              <input
                className={`${input} w-44`}
                inputMode="decimal"
                placeholder="Batas menipis"
                aria-label="Batas menipis"
                value={low}
                onChange={(e) => setLow(e.target.value)}
              />
              <button className={btn}>Tambah</button>
            </form>
            <p className="mt-2 text-xs text-ink-900/60">
              Stok awal 0. Setelah bahan dibuat, klik &quot;Ubah stok&quot; untuk mengisi stok masuk.
            </p>
          </Card>

          <Card>
            {isLoading && <p className="text-sm text-ink-900/60">Memuat...</p>}
            {!isLoading && ingredients.length === 0 && (
              <p className="text-sm text-ink-900/60">Belum ada bahan baku.</p>
            )}
            <ul className="divide-y divide-pink-baby-200/70">
              {ingredients.map((i: Ingredient) => (
                <li key={i.id} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-40 flex-1">
                      <p className="font-medium">{i.name}</p>
                      <p className="text-xs text-ink-900/50">Menipis di {num(i.low_stock)} {i.unit}</p>
                    </div>
                    <p className="text-lg font-semibold text-burgundy-700">
                      {num(i.stock)} <span className="text-sm font-normal">{i.unit}</span>
                    </p>
                    <StockBadge stock={i.stock} low={i.low_stock} />
                    <button className={ghost} onClick={() => setAdjusting(adjusting === i.id ? null : i.id)}>
                      Ubah stok
                    </button>
                    <button
                      aria-label={`Hapus ${i.name}`}
                      className="p-1.5 text-ink-900/50 hover:text-red-700"
                      onClick={() => {
                        if (confirm(`Hapus bahan "${i.name}"? Resep yang memakainya ikut terhapus.`))
                          guard(() => act.deleteIngredient(i.id))
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  {adjusting === i.id && (
                    <Adjuster
                      current={i.stock}
                      onClose={() => setAdjusting(null)}
                      onSubmit={(c, r, n) => act.adjust('ingredient', i.id, c, r, n)}
                    />
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {SHOW_PRODUCT_STOCK && tab === 'produk' && (
        <Card>
          <p className="mb-3 text-sm text-ink-900/60">
            Aktifkan &quot;Lacak stok&quot; untuk produk jadi/kemasan (mis. roti, air mineral). Pesanan akan ditolak jika
            stok tidak cukup. Untuk minuman atau makanan racikan, gunakan tab Resep.
          </p>
          {products.length === 0 && <p className="text-sm text-ink-900/60">Belum ada produk di Menu.</p>}
          <ul className="divide-y divide-pink-baby-200/70">
            {products.map((p: Product) => (
              <li key={p.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="min-w-40 flex-1 font-medium">{p.name}</p>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={p.track_stock}
                      onChange={(e) => guard(() => act.setTracking(p.id, e.target.checked))}
                    />
                    Lacak stok
                  </label>
                  {p.track_stock && (
                    <>
                      <p className="text-lg font-semibold text-burgundy-700">
                        {num(p.stock)} <span className="text-sm font-normal">pcs</span>
                      </p>
                      <StockBadge stock={p.stock} low={p.low_stock} />
                      <button className={ghost} onClick={() => setAdjusting(adjusting === p.id ? null : p.id)}>
                        Ubah stok
                      </button>
                    </>
                  )}
                </div>
                {adjusting === p.id && p.track_stock && (
                  <Adjuster
                    integer
                    current={p.stock}
                    onClose={() => setAdjusting(null)}
                    onSubmit={(c, r, n) => act.adjust('product', p.id, c, r, n)}
                  />
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {tab === 'resep' && (
        <div className="space-y-4">
          <Card>
            <h2 className="mb-1 font-semibold">Resep per 1 porsi</h2>
            <p className="mb-3 text-sm text-ink-900/60">
              Pilih produk, lalu isi bahan yang dipakai untuk 1 porsi. Berlaku untuk semua varian (Panas/Dingin).
            </p>
            <select
              className={`${input} w-full max-w-sm`}
              aria-label="Produk"
              value={recipeProduct}
              onChange={(e) => setRecipeProduct(e.target.value)}
            >
              <option value="">Pilih produk...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Card>

          {recipeProduct && (
            <Card>
              {recipeRows.length === 0 && <p className="mb-3 text-sm text-ink-900/60">Resep masih kosong.</p>}
              <ul className="mb-4 divide-y divide-pink-baby-200/70">
                {recipeRows.map((r) => {
                  const ing = ingById.get(r.ingredient_id)
                  return (
                    <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                      <span className="flex-1">{ing?.name ?? 'Bahan dihapus'}</span>
                      <span className="font-medium">
                        {num(r.qty)} {ing?.unit}
                      </span>
                      <button
                        aria-label="Hapus baris resep"
                        className="p-1.5 text-ink-900/50 hover:text-red-700"
                        onClick={() => guard(() => act.deleteRecipeItem(r.id))}
                      >
                        <Trash2 size={16} />
                      </button>
                    </li>
                  )
                })}
              </ul>
              <form onSubmit={addRecipe} className="flex flex-wrap items-center gap-2">
                <select
                  className={`${input} min-w-48 flex-1`}
                  aria-label="Bahan"
                  value={recipeIngredient}
                  onChange={(e) => setRecipeIngredient(e.target.value)}
                >
                  <option value="">Pilih bahan...</option>
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.unit})
                    </option>
                  ))}
                </select>
                <input
                  className={`${input} w-32`}
                  inputMode="decimal"
                  placeholder={chosenIng ? `Jumlah (${chosenIng.unit})` : 'Jumlah'}
                  aria-label="Jumlah bahan"
                  value={recipeQty}
                  onChange={(e) => setRecipeQty(e.target.value)}
                />
                <button className={btn}>Simpan baris</button>
              </form>
              {ingredients.length === 0 && (
                <p className="mt-2 text-xs text-ink-900/60">Buat bahan baku dulu di tab Bahan baku.</p>
              )}
            </Card>
          )}
        </div>
      )}

      {tab === 'riwayat' && (
        <Card>
          {movements.length === 0 && <p className="text-sm text-ink-900/60">Belum ada pergerakan stok.</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-burgundy-700">
                <tr>
                  <th className="py-1.5 pr-4 font-medium">Waktu</th>
                  <th className="py-1.5 pr-4 font-medium">Item</th>
                  <th className="py-1.5 pr-4 font-medium">Perubahan</th>
                  <th className="py-1.5 pr-4 font-medium">Alasan</th>
                  <th className="py-1.5 font-medium">Catatan</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => {
                  const ing = m.ingredient_id ? ingById.get(m.ingredient_id) : undefined
                  const prod = m.product_id ? prodById.get(m.product_id) : undefined
                  const label = ing?.name ?? prod?.name ?? 'Item dihapus'
                  const unitLabel = ing ? ` ${ing.unit}` : prod ? ' pcs' : ''
                  return (
                    <tr key={m.id} className="border-t border-pink-baby-200/70">
                      <td className="py-1.5 pr-4 whitespace-nowrap">
                        {new Date(m.created_at).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-1.5 pr-4">{label}</td>
                      <td className="py-1.5 pr-4 font-medium">
                        {m.change > 0 ? '+' : ''}
                        {num(m.change)}
                        {unitLabel}
                      </td>
                      <td className="py-1.5 pr-4">{reasonLabel[m.reason]}</td>
                      <td className="py-1.5 text-ink-900/60">{m.note}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
