import { useEffect } from 'react'
import { supabase } from './lib/supabase'

export default function App() {
  useEffect(() => {
    supabase.auth.getSession().then((r) => {
      console.log('Hasil koneksi Supabase:', r)
    })
  }, [])

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white">
      <h1 className="text-2xl font-bold">RestoFlow — Tes Koneksi Supabase</h1>
    </div>
  )
}