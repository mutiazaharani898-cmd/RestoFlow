import { useEffect, useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, BellOff, Clock, Wifi, WifiOff } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { Membership } from '../auth/useMembership'
import { useOrdersRealtime } from '../orders/useOrdersRealtime'

type Status = 'pending' | 'preparing' | 'ready'
type Ticket = {
  id: string
  order_no: number
  order_type: 'dine_in' | 'takeaway'
  table_label: string | null
  status: Status
  created_at: string
  payment_status: 'paid' | 'unpaid'
  source: 'pos' | 'qr'
  customer_name: string | null
  order_items: { name: string; qty: number }[]
}

const columns: { status: Status; title: string; action?: { to: 'preparing' | 'ready' | 'completed'; text: string } }[] = [
  { status: 'pending', title: 'Baru', action: { to: 'preparing', text: 'Mulai buat' } },
  { status: 'preparing', title: 'Diproses', action: { to: 'ready', text: 'Siap' } },
  { status: 'ready', title: 'Siap diambil', action: { to: 'completed', text: 'Sudah diambil' } },
]

function minutesSince(iso: string, now: number) {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000))
}

function readSound() {
  try {
    return localStorage.getItem('kitchen-sound') === '1'
  } catch {
    return false
  }
}

function beep() {
  try {
    const Ctx = window.AudioContext
    const ctx = new Ctx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = 880
    gain.gain.value = 0.15
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.25)
    osc.onended = () => ctx.close()
  } catch {
    /* suara tidak didukung, abaikan */
  }
}

export default function KitchenPage() {
  const membership = useOutletContext<Membership>()
  const tenantId = membership.tenant_id
  const qc = useQueryClient()
  const live = useOrdersRealtime(tenantId)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [sound, setSound] = useState(readSound)
  const seen = useRef<Set<string> | null>(null)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20000)
    return () => clearInterval(t)
  }, [])

  const { data: tickets = [], isLoading, error: loadError } = useQuery({
    queryKey: ['kitchen', tenantId],
    refetchInterval: live ? 60000 : 5000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_no, order_type, table_label, status, created_at, payment_status, source, customer_name, order_items(name, qty)')
        .eq('tenant_id', tenantId)
        .in('status', ['pending', 'preparing', 'ready'])
        .order('created_at', { ascending: true })
        .limit(100)
      if (error) throw new Error(error.message)
      return data as unknown as Ticket[]
    },
  })

  // Bunyi saat ada pesanan baru (bukan saat pertama kali memuat)
  useEffect(() => {
    if (isLoading) return
    const ids = new Set(tickets.map((t) => t.id))
    if (seen.current && sound && tickets.some((t) => !seen.current!.has(t.id) && t.status === 'pending')) beep()
    seen.current = ids
  }, [tickets, isLoading, sound])

  function toggleSound() {
    const next = !sound
    setSound(next)
    try {
      localStorage.setItem('kitchen-sound', next ? '1' : '0')
    } catch {
      /* abaikan */
    }
    if (next) beep() // juga memberi izin suara dari browser
  }

  async function move(id: string, to: string) {
    setError('')
    const { error: err } = await supabase.from('orders').update({ status: to }).eq('id', id)
    if (err) return setError(err.message)
    await qc.invalidateQueries({ queryKey: ['kitchen'] })
    qc.invalidateQueries({ queryKey: ['orders'] })
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Dapur</h1>
          <p className="text-sm text-ink-900/60">Pesanan tertua di atas. Selesaikan dari yang paling lama.</p>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${
              live ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'
            }`}
          >
            {live ? <Wifi size={14} /> : <WifiOff size={14} />}
            {live ? 'Langsung' : 'Memeriksa berkala'}
          </span>
          <button
            onClick={toggleSound}
            aria-pressed={sound}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-200"
          >
            {sound ? <Bell size={14} /> : <BellOff size={14} />}
            Bunyi {sound ? 'aktif' : 'mati'}
          </button>
        </div>
      </div>

      {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {loadError && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{loadError.message}</p>}
      {isLoading && <p className="text-sm text-ink-900/60">Memuat...</p>}

      <div className="grid gap-5 lg:grid-cols-3">
        {columns.map((col) => {
          const list = tickets.filter((t) => t.status === col.status)
          return (
            <section key={col.status} aria-label={col.title} className="min-w-0">
              <h2 className="mb-3 flex items-center justify-between text-sm font-semibold text-burgundy-700">
                {col.title}
                <span className="rounded-full bg-burgundy-700 px-2.5 py-0.5 text-xs text-white">{list.length}</span>
              </h2>
              <div className="space-y-3">
                {list.length === 0 && (
                  <p className="rounded-xl bg-white/60 p-6 text-center text-sm text-ink-900/50 ring-1 ring-pink-baby-200">
                    Kosong
                  </p>
                )}
                {list.map((t) => {
                  const mins = minutesSince(t.created_at, now)
                  const late = col.status !== 'ready' && mins >= 20
                  const slow = col.status !== 'ready' && mins >= 10 && !late
                  return (
                    <article
                      key={t.id}
                      className={`rounded-xl bg-white p-4 ring-2 ${
                        late ? 'ring-red-400' : slow ? 'ring-amber-300' : 'ring-pink-baby-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-2xl font-bold text-burgundy-700">#{t.order_no}</p>
                          <p className="text-sm font-medium">
                            {t.order_type === 'dine_in' ? `Meja ${t.table_label ?? '-'}` : 'Bawa pulang'}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                            late
                              ? 'bg-red-50 text-red-700'
                              : slow
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-pink-baby-50 text-ink-900/70'
                          }`}
                        >
                          <Clock size={12} />
                          {mins} mnt{late ? ' · Lama' : slow ? ' · Agak lama' : ''}
                        </span>
                      </div>
                      {(t.source === 'qr' || t.payment_status === 'unpaid') && (
                        <div className="mt-2 flex flex-wrap gap-2 text-xs">
                          {t.source === 'qr' && (
                            <span className="rounded-full bg-pink-baby-50 px-2.5 py-1 font-medium text-burgundy-700 ring-1 ring-pink-baby-200">
                              Pesan QR{t.customer_name ? ` · ${t.customer_name}` : ''}
                            </span>
                          )}
                          {t.payment_status === 'unpaid' && (
                            <span className="rounded-full bg-amber-100 px-2.5 py-1 font-medium text-amber-900">
                              Belum dibayar
                            </span>
                          )}
                        </div>
                      )}
                      <ul className="my-3 space-y-1.5">
                        {t.order_items.map((it, i) => (
                          <li key={i} className="flex gap-3 text-lg leading-tight">
                            <span className="w-9 shrink-0 font-bold text-burgundy-700">{it.qty}×</span>
                            <span>{it.name}</span>
                          </li>
                        ))}
                      </ul>
                      {col.action && (
                        <button
                          onClick={() => move(t.id, col.action!.to)}
                          className="w-full rounded-lg bg-burgundy-700 py-3 text-base font-medium text-white hover:bg-burgundy-600"
                        >
                          {col.action.text}
                        </button>
                      )}
                    </article>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
