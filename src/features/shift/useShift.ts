import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

export type CashMovement = {
  id: string
  kind: 'in' | 'out'
  amount: number
  reason: string
  created_at: string
}

export type CurrentShift = {
  id: string
  opened_at: string
  opening_cash: number
  cash_sales: number
  qris_sales: number
  transfer_sales: number
  order_count: number
  cash_in: number
  cash_out: number
  expected_cash: number
  movements: CashMovement[]
}

export type ClosedShift = {
  id: string
  opened_at: string
  closed_at: string
  opening_cash: number
  cash_sales: number
  qris_sales: number
  transfer_sales: number
  order_count: number
  cash_in: number
  cash_out: number
  expected_cash: number
  counted_cash: number
  difference: number
  note: string | null
  opened_by_email: string | null
  closed_by_email: string | null
}

// Shift yang sedang terbuka (null jika belum ada). Diperbarui tiap 30 detik.
export function useCurrentShift(tenantId: string, enabled = true) {
  return useQuery({
    queryKey: ['shift', tenantId],
    enabled,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('current_shift', { p_tenant_id: tenantId })
      if (error) throw new Error(error.message)
      if (!data) return null
      // Tetap aman bila cash.sql belum dijalankan (kolom kas belum ada).
      const d = data as Partial<CurrentShift> & CurrentShift
      return { ...d, cash_in: d.cash_in ?? 0, cash_out: d.cash_out ?? 0, movements: d.movements ?? [] }
    },
  })
}

export function useShiftHistory(tenantId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['shift-history', tenantId],
    enabled,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_shifts', { p_tenant_id: tenantId, p_limit: 30 })
      if (error) throw new Error(error.message)
      return (data ?? []) as ClosedShift[]
    },
  })
}

export const fmtDateTime = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(
    new Date(iso),
  )

export const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
