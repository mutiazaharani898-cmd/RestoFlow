import { useState, type FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import type { Membership } from '../auth/useMembership'

type Staff = { user_id: string; email: string; role: string; created_at: string }

const roleLabel: Record<string, string> = {
  owner: 'Owner',
  manager: 'Manajer',
  cashier: 'Kasir',
  kitchen: 'Dapur',
}
const roleHint: Record<string, string> = {
  manager: 'Semua fitur kecuali laba, modal, dan mengelola manajer',
  cashier: 'Kasir dan melihat pesanan',
  kitchen: 'Hanya melihat dan memproses pesanan',
}

const input =
  'rounded-lg border border-pink-baby-200 bg-white px-3 py-2 text-sm outline-none focus:border-burgundy-600'

export default function StaffPage() {
  const membership = useOutletContext<Membership>()
  const { session } = useAuth()
  const qc = useQueryClient()
  const tenantId = membership.tenant_id
  const isOwner = membership.role === 'owner'
  const canManage = ['owner', 'manager'].includes(membership.role)

  const [email, setEmail] = useState('')
  const [role, setRole] = useState('cashier')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  const { data: staff = [], isLoading, error: loadError } = useQuery({
    queryKey: ['staff', tenantId],
    enabled: canManage,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_staff', { p_tenant_id: tenantId })
      if (error) throw new Error(error.message)
      return (data ?? []) as Staff[]
    },
  })

  if (!canManage) {
    return (
      <div className="rounded-xl bg-white p-6 ring-1 ring-pink-baby-200">
        Daftar staf hanya untuk owner dan manajer.
      </div>
    )
  }

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>, ok?: string) {
    setError('')
    setInfo('')
    const { error: err } = await fn()
    if (err) {
      setError(err.message)
      return false
    }
    await qc.invalidateQueries({ queryKey: ['staff', tenantId] })
    if (ok) setInfo(ok)
    return true
  }

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!email.trim()) return setError('Isi email staf.')
    setBusy(true)
    const ok = await run(
      () => supabase.rpc('add_staff', { p_tenant_id: tenantId, p_email: email.trim(), p_role: role }),
      `${email.trim()} ditambahkan sebagai ${roleLabel[role]}. Minta staf membuka aplikasi lagi atau menyegarkan halaman.`,
    )
    if (ok) setEmail('')
    setBusy(false)
  }

  const addable = isOwner ? ['manager', 'cashier', 'kitchen'] : ['cashier', 'kitchen']

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Staf</h1>
        <p className="text-sm text-ink-900/60">Atur siapa saja yang dapat memakai {membership.tenants.name}.</p>
      </div>

      <section className="rounded-xl bg-white p-5 ring-1 ring-pink-baby-200">
        <h2 className="mb-1 font-semibold">Tambah staf</h2>
        <ol className="mb-3 list-decimal pl-5 text-sm text-ink-900/60">
          <li>Staf membuka alamat aplikasi ini lalu memilih &quot;Daftar&quot; dengan emailnya.</li>
          <li>Staf TIDAK perlu membuat bisnis. Biarkan di halaman &quot;Buat bisnis&quot;.</li>
          <li>Anda memasukkan emailnya di bawah ini dan memilih perannya.</li>
        </ol>
        <form onSubmit={add} className="flex flex-wrap gap-2">
          <input
            type="email"
            className={`${input} min-w-56 flex-1`}
            placeholder="Email staf"
            aria-label="Email staf"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <select className={input} aria-label="Peran" value={role} onChange={(e) => setRole(e.target.value)}>
            {addable.map((r) => (
              <option key={r} value={r}>
                {roleLabel[r]}
              </option>
            ))}
          </select>
          <button
            disabled={busy}
            className="rounded-lg bg-burgundy-700 px-4 py-2 text-sm font-medium text-white hover:bg-burgundy-600 disabled:opacity-50"
          >
            {busy ? 'Menambah...' : 'Tambah'}
          </button>
        </form>
        <p className="mt-2 text-xs text-ink-900/60">{roleHint[role]}</p>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {info && <p className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{info}</p>}
      </section>

      <section className="rounded-xl bg-white p-5 ring-1 ring-pink-baby-200">
        <h2 className="mb-3 font-semibold">Anggota ({staff.length})</h2>
        {isLoading && <p className="text-sm text-ink-900/60">Memuat...</p>}
        {loadError && <p className="text-sm text-red-700">{loadError.message}</p>}
        <ul className="divide-y divide-pink-baby-200/70">
          {staff.map((s) => {
            const me = s.user_id === session?.user.id
            const target = s.role !== 'owner' && !me
            const canRoleChange = isOwner && target
            const canRemove = target && (isOwner || s.role !== 'manager')
            return (
              <li key={s.user_id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-48 flex-1">
                  <p className="font-medium">
                    {s.email}
                    {me && <span className="ml-2 rounded-full bg-pink-baby-200 px-2 py-0.5 text-xs text-burgundy-700">Anda</span>}
                  </p>
                </div>
                {canRoleChange ? (
                  <select
                    className={input}
                    aria-label={`Peran ${s.email}`}
                    value={s.role}
                    onChange={(e) =>
                      run(() => supabase.rpc('set_staff_role', { p_tenant_id: tenantId, p_user_id: s.user_id, p_role: e.target.value }))
                    }
                  >
                    {['manager', 'cashier', 'kitchen'].map((r) => (
                      <option key={r} value={r}>
                        {roleLabel[r]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="rounded-full bg-pink-baby-50 px-3 py-1 text-sm text-burgundy-700 ring-1 ring-pink-baby-200">
                    {roleLabel[s.role] ?? s.role}
                  </span>
                )}
                {canRemove ? (
                  <button
                    aria-label={`Hapus ${s.email}`}
                    className="p-1.5 text-ink-900/50 hover:text-red-700"
                    onClick={() => {
                      if (confirm(`Hapus ${s.email} dari bisnis? Akunnya tidak ikut terhapus, hanya aksesnya.`))
                        run(() => supabase.rpc('remove_staff', { p_tenant_id: tenantId, p_user_id: s.user_id }))
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                ) : (
                  <span className="w-8" />
                )}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
