import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

export type ProfitProduct = {
  name: string
  qty: number
  net_sales: number
  costed_net: number
  uncosted_net: number
  hpp: number
  profit: number
}

export type ProfitReport = {
  days: number
  net_sales: number
  costed_net: number
  uncosted_net: number
  hpp: number
  gross_profit: number
  orders: number
  products: ProfitProduct[]
  missing_cost: string[]
}

export const TZ = 'Asia/Jakarta'

// Harga modal per produk (hanya owner/manajer yang bisa membacanya).
export function useProductCosts(tenantId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['product-costs', tenantId],
    enabled,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_costs')
        .select('product_id, cost_price')
        .eq('tenant_id', tenantId)
      if (error) throw new Error(error.message)
      const map: Record<string, number> = {}
      for (const r of data ?? []) map[r.product_id as string] = Number(r.cost_price)
      return map
    },
  })
}

export function useSetCost(tenantId: string) {
  const qc = useQueryClient()
  // cost null = hapus modal (kembali "belum diisi")
  return async (productId: string, cost: number | null) => {
    const { error } =
      cost === null
        ? await supabase.from('product_costs').delete().eq('product_id', productId)
        : await supabase
            .from('product_costs')
            .upsert({ product_id: productId, tenant_id: tenantId, cost_price: cost }, { onConflict: 'product_id' })
    if (error) throw new Error(error.message)
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['product-costs', tenantId] }),
      qc.invalidateQueries({ queryKey: ['profit', tenantId] }),
    ])
  }
}

export function useProfitReport(tenantId: string, days: number, enabled = true) {
  return useQuery({
    queryKey: ['profit', tenantId, days],
    enabled,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('profit_report', {
        p_tenant_id: tenantId,
        p_tz: TZ,
        p_days: days,
      })
      if (error) throw new Error(error.message)
      return data as ProfitReport
    },
  })
}
