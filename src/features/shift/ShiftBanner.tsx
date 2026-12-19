import { Link } from 'react-router-dom'
import { Wallet } from 'lucide-react'
import { useCurrentShift } from './useShift'

// Pengingat lembut di halaman Kasir. Tidak memblokir penjualan.
export default function ShiftBanner({ tenantId }: { tenantId: string }) {
  const { data: shift, isLoading, error } = useCurrentShift(tenantId)
  if (isLoading || error || shift) return null
  return (
    <div
      role="status"
      className="mb-4 flex items-center gap-3 rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200"
    >
      <Wallet size={16} />
      <span>Shift belum dibuka, jadi uang laci belum tercatat.</span>
      <Link to="/shift" className="ml-auto font-medium text-burgundy-700 underline">
        Buka shift
      </Link>
    </div>
  )
}
