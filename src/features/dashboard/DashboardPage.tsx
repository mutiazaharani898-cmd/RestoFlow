import { useOutletContext } from 'react-router-dom'
import type { Membership } from '../auth/useMembership'

export default function DashboardPage() {
  const membership = useOutletContext<Membership>()
  return (
    <div>
      <h1 className="text-2xl font-semibold">{membership.tenants.name}</h1>
      <p className="mb-6 text-sm text-ink-900/60">Peran Anda: {membership.role}</p>
      <div className="grid gap-4 sm:grid-cols-3">
        {['Penjualan hari ini', 'Pesanan aktif', 'Produk terlaris'].map((t) => (
          <div key={t} className="rounded-xl bg-white p-5 ring-1 ring-pink-baby-200">
            <p className="text-sm text-ink-900/60">{t}</p>
            <p className="mt-2 text-2xl font-semibold text-burgundy-700">-</p>
          </div>
        ))}
      </div>
    </div>
  )
}
