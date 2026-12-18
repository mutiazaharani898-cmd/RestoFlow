export const rupiah = (n: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(n)

// Angka ringkas untuk sumbu grafik: 0, 500 rb, 1 jt, 2,5 jt
export const rupiahCompact = (n: number) => {
  if (n >= 1_000_000) {
    const v = n / 1_000_000
    return `${Number.isInteger(v) ? v : v.toFixed(1).replace('.', ',')} jt`
  }
  if (n >= 1_000) return `${Math.round(n / 1_000)} rb`
  return String(n)
}
