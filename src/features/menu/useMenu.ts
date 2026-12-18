import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

export type Category = { id: string; name: string; sort_order: number }
export type Product = {
  id: string
  category_id: string | null
  name: string
  description: string | null
  price: number
  is_active: boolean
  track_stock: boolean
  stock: number
  low_stock: number
}
export type Variant = { id: string; product_id: string; name: string; price: number }

export function useCategories(tenantId: string) {
  return useQuery({
    queryKey: ['categories', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('id, name, sort_order')
        .eq('tenant_id', tenantId)
        .order('sort_order')
        .order('name')
      if (error) throw error
      return data as Category[]
    },
  })
}

export function useProducts(tenantId: string) {
  return useQuery({
    queryKey: ['products', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select('id, category_id, name, description, price, is_active, track_stock, stock, low_stock')
        .eq('tenant_id', tenantId)
        .order('name')
      if (error) throw error
      return data as Product[]
    },
  })
}

export function useVariants(tenantId: string) {
  return useQuery({
    queryKey: ['variants', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_variants')
        .select('id, product_id, name, price')
        .eq('tenant_id', tenantId)
        .order('created_at')
      if (error) throw error
      return data as Variant[]
    },
  })
}

export function useMenuActions(tenantId: string) {
  const qc = useQueryClient()

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await p
    if (error) throw new Error(error.message)
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['categories'] }),
      qc.invalidateQueries({ queryKey: ['products'] }),
      qc.invalidateQueries({ queryKey: ['variants'] }),
    ])
  }

  return {
    addCategory: (name: string) =>
      run(supabase.from('categories').insert({ tenant_id: tenantId, name })),
    deleteCategory: (id: string) =>
      run(supabase.from('categories').delete().eq('id', id)),
    addProduct: (p: { name: string; price: number; category_id: string | null }) =>
      run(supabase.from('products').insert({ tenant_id: tenantId, ...p })),
    toggleProduct: (id: string, is_active: boolean) =>
      run(supabase.from('products').update({ is_active }).eq('id', id)),
    deleteProduct: (id: string) =>
      run(supabase.from('products').delete().eq('id', id)),
    addVariant: (v: { product_id: string; name: string; price: number }) =>
      run(supabase.from('product_variants').insert({ tenant_id: tenantId, ...v })),
    deleteVariant: (id: string) =>
      run(supabase.from('product_variants').delete().eq('id', id)),
  }
}
