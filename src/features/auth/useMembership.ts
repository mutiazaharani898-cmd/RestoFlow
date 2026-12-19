import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

export type Membership = { role: string; tenant_id: string; tenants: {
    name: string
    tax_percent: number
    service_percent: number
    qr_enabled: boolean
    public_code: string
  }
}

export function useMembership(userId?: string) {
  return useQuery({
    queryKey: ['membership', userId],
    enabled: !!userId,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('memberships')
        .select('role, tenant_id, tenants(name, tax_percent, service_percent, qr_enabled, public_code)')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()
      if (error) throw new Error(error.message)
      if (!data) return null
      const m = data as unknown as Membership
      // numeric dari Postgres bisa datang sebagai string
      return {
        ...m,
        tenants: {
          ...m.tenants,
          tax_percent: Number(m.tenants.tax_percent ?? 0),
          service_percent: Number(m.tenants.service_percent ?? 0),
        },
      }
    },
  })
}
