import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

export type Summary = {
  today_sales: number
  today_orders: number
  active_orders: number
  daily: { day: string; sales: number; orders: number }[]
  hourly: { hour: number; orders: number }[]
  top_products: { name: string; qty: number; revenue: number }[]
}

export function useDashboard(tenantId: string, days: number, enabled: boolean) {
  return useQuery({
    queryKey: ['dashboard', tenantId, days],
    enabled,
    retry: false,
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('dashboard_summary', {
        p_tenant_id: tenantId,
        p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        p_days: days,
      })
      if (error) throw new Error(error.message)
      return data as Summary
    },
  })
}
