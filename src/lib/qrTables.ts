// Daftar nama meja: satu per baris atau dipisah koma. Duplikat dibuang.
export function parseTables(text: string) {
  const seen = new Set<string>()
  const labels: string[] = []
  for (const part of text.split(/[\n,]/)) {
    const label = part.trim()
    if (label && !seen.has(label.toLowerCase())) {
      seen.add(label.toLowerCase())
      labels.push(label)
    }
  }
  return labels
}

export function tableLink(base: string, code: string, label: string) {
  return `${base.replace(/\/+$/, '')}/m/${code}?meja=${encodeURIComponent(label)}`
}
