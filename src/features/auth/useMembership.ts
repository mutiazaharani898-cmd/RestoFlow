import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

export type Membership = { role: string; tenant_id: string; tenants: { name: string } }

export function useMembership(userId?: string) {
  return useQuery({
    queryKey: ['membership', userId],
    enabled: !!userId,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('memberships')
        .select('role, tenant_id, tenants(name)')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()
      if (error) throw new Error(error.message)
      return data as unknown as Membership | null
    },
  })
}
