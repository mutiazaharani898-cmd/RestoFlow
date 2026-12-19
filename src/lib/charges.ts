export type DiscountType = 'none' | 'percent' | 'amount'

export type Charges = {
  subtotal: number
  discount: number
  service: number
  tax: number
  total: number
  invalid: string | null
}

// Rumus harus sama dengan fungsi create_order di database:
// diskon dulu, lalu layanan, lalu pajak (dari subtotal setelah diskon + layanan).
const round = (n: number) => Math.round(n + 1e-9)

export function computeCharges(
  subtotal: number,
  type: DiscountType,
  value: number,
  servicePct: number,
  taxPct: number,
): Charges {
  let discount = 0
  let invalid: string | null = null
  if (type === 'percent') {
    if (value > 100) invalid = 'Diskon persen maksimal 100.'
    else discount = round((subtotal * value) / 100)
  } else if (type === 'amount') {
    discount = round(value)
    if (discount > subtotal) invalid = 'Diskon melebihi subtotal.'
  }
  if (invalid) discount = 0
  const service = round(((subtotal - discount) * servicePct) / 100)
  const tax = round(((subtotal - discount + service) * taxPct) / 100)
  return { subtotal, discount, service, tax, total: subtotal - discount + service + tax, invalid }
}

export const pct = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 })
