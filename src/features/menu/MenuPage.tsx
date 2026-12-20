import { Fragment, useState, type FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react'
import type { Membership } from '../auth/useMembership'
import { rupiah } from '../../lib/format'
import { useCategories, useProducts, useVariants, useMenuActions } from './useMenu'
import { useProductCosts, useSetCost } from '../profit/useProfit'

const input =
  'w-full rounded-lg border border-pink-baby-200 bg-white px-3 py-2 text-sm outline-none focus:border-burgundy-600'
const btn =
  'inline-flex items-center gap-1 rounded-lg bg-burgundy-700 px-3 py-2 text-sm font-medium text-white hover:bg-burgundy-600'
const chip =
  'rounded-full border border-pink-baby-200 bg-white px-3 py-1 text-xs font-medium text-burgundy-700 hover:bg-pink-baby-200'

// Kolom harga modal: disimpan saat kolom ditinggalkan. Kosong = belum diisi.
function CostCell({
  cost,
  price,
  hasVariants,
  onSave,
}: {
  cost: number | undefined
  price: number
  hasVariants: boolean
  onSave: (v: number | null) => Promise<void>
}) {
  const [text, setText] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const shown = text ?? (cost === undefined ? '' : String(cost))

  async function commit() {
    if (text === null) return
    const clean = text.replace(/\D/g, '')
    const next = clean === '' ? null : Number(clean)
    setText(null)
    if (next === (cost ?? null)) return
    try {
      setErr('')
      await onSave(next)
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  const margin = cost !== undefined && !hasVariants && price > 0 ? Math.round(((price - cost) / price) * 100) : null
  return (
    <div>
      <input
        inputMode="numeric"
        aria-label="Harga modal"
        placeholder="Belum diisi"
        className="w-28 rounded-lg border border-pink-baby-200 bg-white px-2 py-1 text-sm outline-none focus:border-burgundy-600"
        value={shown}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
      />
      {margin !== null && <p className="mt-0.5 text-xs text-ink-900/50">Untung {margin}%</p>}
      {hasVariants && cost !== undefined && <p className="mt-0.5 text-xs text-ink-900/50">Semua varian</p>}
      {err && <p className="mt-0.5 text-xs text-red-700">{err}</p>}
    </div>
  )
}

export default function MenuPage() {
  const membership = useOutletContext<Membership>()
  const canEdit = ['owner', 'manager'].includes(membership.role)
  // Harga modal (HPP) hanya terlihat dan bisa diubah oleh owner.
  const canCost = membership.role === 'owner'
  const cols = 4 + (canCost ? 1 : 0) + (canEdit ? 1 : 0)

  const { data: categories = [] } = useCategories(membership.tenant_id)
  const { data: products = [], isLoading } = useProducts(membership.tenant_id)
  const { data: variants = [] } = useVariants(membership.tenant_id)
  const actions = useMenuActions(membership.tenant_id)
  const { data: costs = {} } = useProductCosts(membership.tenant_id, canCost)
  const setCost = useSetCost(membership.tenant_id)

  const [selected, setSelected] = useState('all')
  const [catInput, setCatInput] = useState('')
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [varName, setVarName] = useState('')
  const [varPrice, setVarPrice] = useState('')
  const [error, setError] = useState('')

  async function guard(fn: () => Promise<void>) {
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Terjadi kesalahan')
    }
  }

  function submitCategory(e: FormEvent) {
    e.preventDefault()
    guard(async () => {
      await actions.addCategory(catInput.trim())
      setCatInput('')
    })
  }

  function submitProduct(e: FormEvent) {
    e.preventDefault()
    guard(async () => {
      await actions.addProduct({
        name: name.trim(),
        price: Number(price),
        category_id: categoryId || null,
      })
      setName('')
      setPrice('')
    })
  }

  function submitVariant(e: FormEvent, productId: string) {
    e.preventDefault()
    guard(async () => {
      await actions.addVariant({
        product_id: productId,
        name: varName.trim(),
        price: Number(varPrice),
      })
      setVarName('')
      setVarPrice('')
    })
  }

  function toggleOpen(id: string) {
    setOpenId(openId === id ? null : id)
    setVarName('')
    setVarPrice('')
  }

  const visible =
    selected === 'all' ? products : products.filter((p) => p.category_id === selected)
  const categoryName = (id: string | null) =>
    categories.find((c) => c.id === id)?.name ?? 'Tanpa kategori'

  return (
    <div>
      <h1 className="text-2xl font-semibold">Menu</h1>
      <p className="mb-6 text-sm text-ink-900/60">Kelola kategori dan produk yang dijual.</p>

      {error && (
        <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr]">
        <section className="self-start rounded-xl bg-white p-4 ring-1 ring-pink-baby-200">
          <h2 className="mb-3 text-sm font-semibold text-burgundy-700">Kategori</h2>
          <div className="space-y-1">
            {[{ id: 'all', name: 'Semua' }, ...categories].map((c) => (
              <div
                key={c.id}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${
                  selected === c.id ? 'bg-pink-baby-200' : 'hover:bg-pink-baby-50'
                }`}
              >
                <button className="flex-1 text-left" onClick={() => setSelected(c.id)}>
                  {c.name}
                </button>
                {canEdit && c.id !== 'all' && (
                  <button
                    aria-label="Hapus kategori"
                    className="text-burgundy-700/70 hover:text-burgundy-700"
                    onClick={() => {
                      if (confirm(`Hapus kategori "${c.name}"?`)) {
                        guard(() => actions.deleteCategory(c.id))
                        setSelected('all')
                      }
                    }}
                  >
                    <Trash2 size={16} strokeWidth={1.75} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {canEdit && (
            <form onSubmit={submitCategory} className="mt-4 flex gap-2">
              <input
                required
                className={input}
                placeholder="Kategori baru"
                value={catInput}
                onChange={(e) => setCatInput(e.target.value)}
              />
              <button className={btn} aria-label="Tambah kategori">
                <Plus size={16} />
              </button>
            </form>
          )}
        </section>

        <section className="space-y-4">
          {canEdit && (
            <form
              onSubmit={submitProduct}
              className="grid gap-3 rounded-xl bg-white p-4 ring-1 ring-pink-baby-200 sm:grid-cols-[1fr_140px_180px_auto]"
            >
              <input
                required
                className={input}
                placeholder="Nama produk"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <input
                required
                type="number"
                min={0}
                className={input}
                placeholder="Harga, cth 22000"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
              <select
                className={input}
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">Tanpa kategori</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button className={btn}>
                <Plus size={16} /> Tambah
              </button>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-pink-baby-200">
            <table className="w-full text-sm">
              <thead className="bg-pink-baby-200/60 text-left text-burgundy-700">
                <tr>
                  <th className="px-4 py-3 font-medium">Produk</th>
                  <th className="px-4 py-3 font-medium">Kategori</th>
                  <th className="px-4 py-3 font-medium">Harga</th>
                  {canCost && <th className="px-4 py-3 font-medium">Modal</th>}
                  <th className="px-4 py-3 font-medium">Aktif</th>
                  {canEdit && <th className="px-4 py-3" />}
                </tr>
              </thead>
              <tbody>
                {isLoading && (
                  <tr>
                    <td className="px-4 py-6 text-center text-ink-900/60" colSpan={cols}>
                      Memuat...
                    </td>
                  </tr>
                )}
                {!isLoading && visible.length === 0 && (
                  <tr>
                    <td className="px-4 py-6 text-center text-ink-900/60" colSpan={cols}>
                      Belum ada produk.
                    </td>
                  </tr>
                )}
                {visible.map((p) => {
                  const pv = variants.filter((v) => v.product_id === p.id)
                  const open = openId === p.id
                  return (
                    <Fragment key={p.id}>
                      <tr className="border-t border-pink-baby-200/70 hover:bg-pink-baby-50">
                        <td className="px-4 py-3 font-medium">{p.name}</td>
                        <td className="px-4 py-3 text-ink-900/70">
                          {categoryName(p.category_id)}
                        </td>
                        <td className="px-4 py-3">
                          {pv.length === 0 ? (
                            rupiah(p.price)
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {pv.map((v) => (
                                <span
                                  key={v.id}
                                  className="rounded-full bg-pink-baby-200 px-2 py-0.5 text-xs"
                                >
                                  {v.name} {rupiah(v.price)}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        {canCost && (
                          <td className="px-4 py-3">
                            <CostCell
                              cost={costs[p.id]}
                              price={p.price}
                              hasVariants={pv.length > 0}
                              onSave={(v) => setCost(p.id, v)}
                            />
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={p.is_active}
                            disabled={!canEdit}
                            onChange={(e) =>
                              guard(() => actions.toggleProduct(p.id, e.target.checked))
                            }
                          />
                        </td>
                        {canEdit && (
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-3">
                              <button
                                className="inline-flex items-center gap-1 text-xs font-medium text-burgundy-700 hover:underline"
                                onClick={() => toggleOpen(p.id)}
                              >
                                Varian
                                {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                              </button>
                              <button
                                aria-label="Hapus produk"
                                className="text-burgundy-700/70 hover:text-burgundy-700"
                                onClick={() => {
                                  if (confirm(`Hapus produk "${p.name}"?`)) {
                                    guard(() => actions.deleteProduct(p.id))
                                  }
                                }}
                              >
                                <Trash2 size={16} strokeWidth={1.75} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>

                      {open && canEdit && (
                        <tr className="bg-pink-baby-50">
                          <td colSpan={cols} className="px-4 py-4">
                            <p className="mb-3 text-xs text-ink-900/60">
                              Varian punya harga sendiri (misalnya Panas dan Dingin). Jika ada
                              varian, kasir memakai harga varian, bukan harga dasar.
                            </p>

                            {pv.length > 0 && (
                              <ul className="mb-3 space-y-1">
                                {pv.map((v) => (
                                  <li
                                    key={v.id}
                                    className="flex items-center justify-between rounded-lg bg-white px-3 py-2 ring-1 ring-pink-baby-200"
                                  >
                                    <span>
                                      <span className="font-medium">{v.name}</span>
                                      <span className="ml-3 text-ink-900/70">
                                        {rupiah(v.price)}
                                      </span>
                                    </span>
                                    <button
                                      aria-label="Hapus varian"
                                      className="text-burgundy-700/70 hover:text-burgundy-700"
                                      onClick={() => {
                                        if (confirm(`Hapus varian "${v.name}"?`)) {
                                          guard(() => actions.deleteVariant(v.id))
                                        }
                                      }}
                                    >
                                      <Trash2 size={16} strokeWidth={1.75} />
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            )}

                            <div className="mb-2 flex gap-2">
                              {['Panas', 'Dingin'].map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  className={chip}
                                  onClick={() => setVarName(n)}
                                >
                                  {n}
                                </button>
                              ))}
                            </div>
                            <form
                              onSubmit={(e) => submitVariant(e, p.id)}
                              className="grid gap-3 sm:grid-cols-[1fr_160px_auto]"
                            >
                              <input
                                required
                                className={input}
                                placeholder="Nama varian, cth Panas"
                                value={varName}
                                onChange={(e) => setVarName(e.target.value)}
                              />
                              <input
                                required
                                type="number"
                                min={0}
                                className={input}
                                placeholder="Harga, cth 22000"
                                value={varPrice}
                                onChange={(e) => setVarPrice(e.target.value)}
                              />
                              <button className={btn}>
                                <Plus size={16} /> Tambah varian
                              </button>
                            </form>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}
