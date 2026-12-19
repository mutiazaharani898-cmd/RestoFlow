import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Store } from 'lucide-react'
import { supabase } from '../../lib/supabase'

export default function OnboardingPage() {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const qc = useQueryClient()

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('create_tenant', { tenant_name: name })
    if (error) setError(error.message)
    else await qc.invalidateQueries({ queryKey: ['membership'] })
    setBusy(false)
  }

  return (
    <div className="grid min-h-screen place-items-center px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm ring-1 ring-pink-baby-200"
      >
        <Store className="mb-4 text-burgundy-700" size={32} strokeWidth={1.75} />
        <h1 className="mb-1 text-lg font-semibold">Buat bisnis Anda</h1>
        <p className="mb-5 text-sm text-ink-900/60">
          Beri nama kafe atau restoran Anda. Nama bisa diubah nanti.
        </p>
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Contoh: Kopi Senja"
          className="mb-4 w-full rounded-lg border border-pink-baby-200 px-3 py-2 outline-none focus:border-burgundy-600"
        />
        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
        <button
          disabled={busy}
          className="w-full rounded-lg bg-burgundy-700 py-2 font-medium text-white hover:bg-burgundy-600 disabled:opacity-60"
        >
          {busy ? 'Membuat...' : 'Lanjut'}
        </button>

        <div className="mt-6 rounded-lg bg-pink-baby-50 p-3 text-sm text-ink-900/70">
          <p className="font-medium text-ink-900">Anda staf, bukan pemilik?</p>
          <p className="mt-1">
            Jangan buat bisnis. Minta pemilik menambahkan email Anda di menu Staf, lalu tekan tombol di bawah.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => qc.invalidateQueries({ queryKey: ['membership'] })}
              className="rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-200"
            >
              Cek lagi
            </button>
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
              className="rounded-lg px-3 py-1.5 text-xs text-ink-900/60 hover:underline"
            >
              Keluar
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
