import { useState, type FormEvent } from 'react'
import { ChefHat, Eye, EyeOff, ShoppingCart, Store } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { DEVELOPER } from '../../lib/developer'
import { authMessage, saveLanding, type LoginTab } from '../../lib/landing'
import CupLogo from '../splash/CupLogo'
import Hearts from '../splash/Hearts'

const TABS: { id: LoginTab; label: string; icon: typeof Store; title: string; hint: string }[] = [
  {
    id: 'owner',
    label: 'Pemilik / Manajer',
    icon: Store,
    title: 'Masuk Pemilik / Manajer',
    hint: 'Kelola menu, stok, laporan, dan staf kafe Anda.',
  },
  {
    id: 'cashier',
    label: 'Kasir',
    icon: ShoppingCart,
    title: 'Masuk Kasir',
    hint: 'Catat penjualan, terima pembayaran, dan tutup shift.',
  },
  {
    id: 'kitchen',
    label: 'Dapur',
    icon: ChefHat,
    title: 'Masuk Dapur',
    hint: 'Lihat antrean pesanan dan tandai yang sudah siap.',
  },
]

const field =
  'w-full rounded-xl border border-white/15 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-white/35 focus:border-pink-baby-200'

export default function LoginPage() {
  const [tab, setTab] = useState<LoginTab>('owner')
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const current = TABS.find((t) => t.id === tab)!

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setInfo('')
    if (mode === 'login') saveLanding(tab)
    const { error, data } =
      mode === 'login'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password })
    if (error) setError(authMessage(error.message))
    else if (mode === 'register' && !data.session) {
      setInfo('Pendaftaran berhasil. Cek email Anda untuk konfirmasi, lalu masuk.')
    }
    setBusy(false)
  }

  return (
    <div
      className="relative grid min-h-screen place-items-center overflow-hidden px-4 py-10"
      style={{ background: 'radial-gradient(ellipse at 50% 20%, #7a2342 0%, #4a1226 48%, #240912 100%)' }}
    >
      <Hearts count={10} testId="login-heart" opacity={0.7} />

      <div className="rf-rise relative w-full max-w-md rounded-3xl border border-white/15 bg-white/10 p-6 text-white shadow-2xl backdrop-blur-md sm:p-8">
        <div className="mb-5 flex items-center justify-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl border border-white/20 bg-white/10">
            <CupLogo size={34} />
          </span>
          <span className="font-display text-2xl font-bold tracking-[0.14em]">RESTOFLOW</span>
        </div>

        <div role="tablist" aria-label="Masuk sebagai" className="mb-6 grid grid-cols-3 gap-1 rounded-2xl border border-white/15 bg-black/15 p-1.5">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-xs font-medium transition sm:flex-row sm:justify-center sm:gap-2 sm:text-sm ${
                tab === id ? 'bg-pink-baby-200 text-burgundy-700 shadow' : 'text-white/75 hover:bg-white/10'
              }`}
            >
              <Icon size={16} strokeWidth={2} /> <span>{label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={submit} role="tabpanel" aria-label={current.title}>
          <div key={tab + mode} className="rf-rise mb-5 text-center">
            <h1 className="font-display text-2xl font-bold sm:text-3xl">
              {mode === 'login' ? current.title : 'Daftar akun'}
            </h1>
            <p className="mt-1.5 text-sm text-white/65">
              {mode === 'login'
                ? current.hint
                : 'Pemilik: daftar lalu buat bisnis. Staf: daftar dulu, lalu minta pemilik menambahkan email Anda di menu Staf.'}
            </p>
          </div>

          <label htmlFor="login-email" className="mb-1.5 block text-sm text-white/80">
            Email
          </label>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            placeholder="nama@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${field} mb-4`}
          />

          <label htmlFor="login-password" className="mb-1.5 block text-sm text-white/80">
            Password
          </label>
          <div className="relative mb-4">
            <input
              id="login-password"
              type={showPw ? 'text' : 'password'}
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              placeholder="Minimal 6 karakter"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${field} pr-12`}
            />
            <button
              type="button"
              aria-label={showPw ? 'Sembunyikan password' : 'Tampilkan password'}
              onClick={() => setShowPw((v) => !v)}
              className="absolute inset-y-0 right-0 grid w-12 place-items-center text-white/60 hover:text-white"
            >
              {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          {error && (
            <p role="alert" className="mb-3 rounded-lg bg-red-500/20 px-3 py-2 text-sm text-red-100">
              {error}
            </p>
          )}
          {info && (
            <p role="status" className="mb-3 rounded-lg bg-emerald-500/20 px-3 py-2 text-sm text-emerald-100">
              {info}
            </p>
          )}

          <button
            disabled={busy}
            className="w-full rounded-xl bg-pink-baby-200 py-3 text-sm font-bold tracking-[0.12em] text-burgundy-700 transition hover:bg-white disabled:opacity-60"
          >
            {busy ? 'MEMPROSES...' : mode === 'login' ? 'MASUK KE RESTOFLOW' : 'DAFTAR AKUN'}
          </button>
        </form>

        <div className="mt-6 border-t border-white/15 pt-4 text-center">
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login')
              setError('')
              setInfo('')
            }}
            className="text-sm text-pink-baby-200 hover:underline"
          >
            {mode === 'login' ? 'Belum punya akun? Daftar' : 'Sudah punya akun? Masuk'}
          </button>
          <p className="mt-4 text-xs text-white/45">
            Dikembangkan oleh {DEVELOPER.name} | {DEVELOPER.role}
          </p>
        </div>
      </div>
    </div>
  )
}
