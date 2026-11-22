/** Loose Arabic matching: no tashkeel/tatweel, one alef, ة = ه, ى = ي, so "فته" finds "فتة". */
export function normalizeAr(s: string): string {
  return s
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
}

export function matchesQuery(name: string, query: string): boolean {
  const q = normalizeAr(query)
  return !q || normalizeAr(name).includes(q)
}
