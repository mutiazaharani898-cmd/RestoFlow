import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

export type Ingredient = {
  id: string
  name: string
  unit: string
  stock: number
  low_stock: number
}
export type RecipeItem = { id: string; product_id: string; ingredient_id: string; qty: number }
export type Movement = {
  id: string
  ingredient_id: string | null
  product_id: string | null
  change: number
  reason: 'sale' | 'cancel' | 'restock' | 'waste' | 'adjust'
  note: string | null
  created_at: string
}

export function useIngredients(tenantId: string) {
  return useQuery({
    queryKey: ['ingredients', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ingredients')
        .select('id, name, unit, stock, low_stock')
        .eq('tenant_id', tenantId)
        .order('name')
      if (error) throw new Error(error.message)
      // numeric dari Postgres bisa datang sebagai string
      return (data ?? []).map((i) => ({
        ...i,
        stock: Number(i.stock),
        low_stock: Number(i.low_stock),
      })) as Ingredient[]
    },
  })
}

export function useRecipes(tenantId: string) {
  return useQuery({
    queryKey: ['recipes', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recipe_items')
        .select('id, product_id, ingredient_id, qty')
        .eq('tenant_id', tenantId)
      if (error) throw new Error(error.message)
      return (data ?? []).map((r) => ({ ...r, qty: Number(r.qty) })) as RecipeItem[]
    },
  })
}

export function useMovements(tenantId: string) {
  return useQuery({
    queryKey: ['movements', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stock_movements')
        .select('id, ingredient_id, product_id, change, reason, note, created_at')
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(60)
      if (error) throw new Error(error.message)
      return (data ?? []).map((m) => ({ ...m, change: Number(m.change) })) as Movement[]
    },
  })
}

export function useInventoryActions(tenantId: string) {
  const qc = useQueryClient()

  async function refresh() {
    await Promise.all(
      ['ingredients', 'recipes', 'movements', 'products'].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    )
  }
  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await p
    if (error) throw new Error(error.message)
    await refresh()
  }

  return {
    addIngredient: (i: { name: string; unit: string; low_stock: number }) =>
      run(supabase.from('ingredients').insert({ tenant_id: tenantId, ...i })),
    deleteIngredient: (id: string) => run(supabase.from('ingredients').delete().eq('id', id)),
    adjust: (
      kind: 'ingredient' | 'product',
      id: string,
      change: number,
      reason: 'restock' | 'waste' | 'adjust',
      note?: string,
    ) =>
      run(
        supabase.rpc('adjust_stock', {
          p_tenant_id: tenantId,
          p_kind: kind,
          p_id: id,
          p_change: change,
          p_reason: reason,
          p_note: note ?? null,
        }),
      ),
    setTracking: (productId: string, track_stock: boolean) =>
      run(supabase.from('products').update({ track_stock }).eq('id', productId)),
    addRecipeItem: (r: { product_id: string; ingredient_id: string; qty: number }) =>
      run(
        supabase
          .from('recipe_items')
          .upsert({ tenant_id: tenantId, ...r }, { onConflict: 'product_id,ingredient_id' }),
      ),
    deleteRecipeItem: (id: string) => run(supabase.from('recipe_items').delete().eq('id', id)),
  }
}
