// Light stemmers for inflected name matching (plan §3.2). Pure. Input: a normalizeKey form (lower-case).

const ends = (s: string, suffix: string) => s.endsWith(suffix)

/** Port of Lucene's BulgarianStemmer (Savoy, "Searching strategies for the Bulgarian language", 2007). */
export function stemBg(word: string): string {
  let s = [...word]
  const str = () => s.join('')
  let len = s.length
  if (len < 4) return word
  if (len > 5 && ends(str(), 'ища')) return s.slice(0, len - 3).join('')

  // removeArticle
  const w = str()
  if (len > 6 && ends(w, 'ият')) len -= 3
  else if (len > 5 && (ends(w, 'ът') || ends(w, 'то') || ends(w, 'те') || ends(w, 'та') || ends(w, 'ия'))) len -= 2
  else if (len > 4 && ends(w, 'ят')) len -= 2
  s = s.slice(0, len)

  // removePlural
  const p = str()
  if (len > 6 && ends(p, 'овци')) len -= 3
  else if (len > 6 && ends(p, 'ове')) len -= 3
  else if (len > 6 && ends(p, 'еве')) { s[len - 3] = 'й'; len -= 2 }
  else if (len > 5 && ends(p, 'ища')) len -= 3
  else if (len > 5 && ends(p, 'та')) len -= 2
  else if (len > 5 && ends(p, 'ци')) { s[len - 2] = 'к'; len -= 1 }
  else if (len > 5 && ends(p, 'зи')) { s[len - 2] = 'г'; len -= 1 }
  else if (len > 5 && ends(p, 'е') && s[len - 2] === 'и') { s[len - 2] = 'я'; len -= 1 }
  else if (len > 5 && ends(p, 'си')) { s[len - 2] = 'х'; len -= 1 }
  else if (len > 4 && ends(p, 'и')) len -= 1
  s = s.slice(0, len)

  if (len > 3) {
    if (s[len - 1] === 'я') len -= 1
    const last = s[len - 1]
    if (last === 'а' || last === 'о' || last === 'е') len -= 1
    s = s.slice(0, len)
  }
  if (len > 4 && ends(str(), 'ен')) { s[len - 2] = 'н'; len -= 1; s = s.slice(0, len) }
  if (len > 5 && s[len - 2] === 'ъ') { s[len - 2] = s[len - 1] ?? ''; len -= 1; s = s.slice(0, len) }
  return str()
}

/** English: possessive `'s`, `ies→y`, `ches/shes/ses/xes` → minus `es`, final `s` (not `ss`), stem ≥ 3. */
export function stemEn(word: string): string {
  let w = word.endsWith("'s") ? word.slice(0, -2) : word
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`
  if (/(?:ch|sh|s|x)es$/u.test(w) && w.length - 2 >= 3) return w.slice(0, -2)
  if (w.endsWith('s') && !w.endsWith('ss') && w.length - 1 >= 3) w = w.slice(0, -1)
  return w
}

const CYRILLIC_ONLY = /^[\p{Script=Cyrillic}\p{M}'-]+$/u
const LATIN_ONLY = /^[\p{Script=Latin}\p{M}'-]+$/u

/** Stem of a key by its script; null for numbers and mixed-script keys (exact matching only). */
export function stemKey(key: string): string | null {
  if (!/\p{L}/u.test(key)) return null
  if (CYRILLIC_ONLY.test(key)) return stemBg(key)
  if (LATIN_ONLY.test(key)) return stemEn(key)
  return null
}
