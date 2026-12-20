import { useState, type FormEvent } from 'react'
import { Coffee } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { DEVELOPER } from '../../lib/developer'

export default function LoginPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } =
      mode === 'login'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password })
    if (error) setError(error.message)
    setBusy(false)
  }

  return (
    <div className="grid min-h-screen place-items-center px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm ring-1 ring-pink-baby-200"
      >
        <div className="mb-6 flex items-center gap-2 text-burgundy-700">
          <Coffee size={28} strokeWidth={1.75} />
          <span className="text-xl font-semibold">RestoFlow</span>
        </div>
        <h1 className="mb-1 text-lg font-semibold">
          {mode === 'login' ? 'Masuk' : 'Daftar akun'}
        </h1>
        <p className="mb-5 text-sm text-ink-900/60">
          Kelola kafe dan restoran Anda dalam satu tempat.
        </p>

        <label className="mb-1 block text-sm font-medium">Email</label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mb-4 w-full rounded-lg border border-pink-baby-200 px-3 py-2 outline-none focus:border-burgundy-600"
        />

        <label className="mb-1 block text-sm font-medium">Password</label>
        <input
          type="password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mb-4 w-full rounded-lg border border-pink-baby-200 px-3 py-2 outline-none focus:border-burgundy-600"
        />

        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}

        <button
          disabled={busy}
          className="w-full rounded-lg bg-burgundy-700 py-2 font-medium text-white hover:bg-burgundy-600 disabled:opacity-60"
        >
          {busy ? 'Memproses...' : mode === 'login' ? 'Masuk' : 'Daftar'}
        </button>

        <button
          type="button"
          onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
          className="mt-4 w-full text-sm text-burgundy-700 hover:underline"
        >
          {mode === 'login' ? 'Belum punya akun? Daftar' : 'Sudah punya akun? Masuk'}
        </button>
        <p className="mt-6 text-center text-xs text-ink-900/50">
          Dikembangkan oleh {DEVELOPER.name} | {DEVELOPER.role}
        </p>
      </form>
    </div>
  )
}
