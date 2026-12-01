// Shared normalisation of the word linker (plan §2.4, §3.1). Pure.

/** Every apostrophe variant treated as the same character: ' ‘ ’ ʼ ` ´ (decision 9). */
export const APOSTROPHES = "'‘’ʼ`´"

const APOSTROPHE_RUN = new RegExp(`[${APOSTROPHES}]`, 'gu')

/** Latin letters that look like Cyrillic ones → the Cyrillic letter (1 char → 1 char). */
const HOMOGLYPHS: Readonly<Record<string, string>> = {
  A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х',
  a: 'а', c: 'с', e: 'е', o: 'о', p: 'р', x: 'х', y: 'у',
}

const CYRILLIC = /\p{Script=Cyrillic}/u
const LATIN = /\p{Script=Latin}/u

export function countScripts(s: string): { cyr: number; lat: number } {
  let cyr = 0
  let lat = 0
  for (const ch of s) {
    if (CYRILLIC.test(ch)) cyr += 1
    else if (LATIN.test(ch)) lat += 1
  }
  return { cyr, lat }
}

/**
 * Hybrid token: a Latin part followed by `-` and a Cyrillic suffix (`warp-а`, `RPG-та`, `headset-и`).
 * Returns the Latin part, or null when the token is not a hybrid.
 */
export function hybridBase(token: string): string | null {
  const dash = token.lastIndexOf('-')
  if (dash <= 0 || dash === token.length - 1) return null
  const base = token.slice(0, dash)
  const suffix = token.slice(dash + 1)
  if (!/^\p{Script=Cyrillic}+$/u.test(suffix)) return null
  const counts = countScripts(base)
  return counts.lat > 0 && counts.cyr === 0 ? base : null
}

/**
 * Folds Latin look-alikes into Cyrillic in every whitespace-separated chunk that has more Cyrillic than Latin
 * letters (`K’саро` with Latin K → `К’саро`). Hybrids are never folded. Length and positions are preserved.
 */
export function foldHomoglyphs(s: string): string {
  return s.replace(/\S+/gu, (chunk) => {
    const { cyr, lat } = countScripts(chunk)
    if (lat === 0 || cyr <= lat || hybridBase(chunk) !== null) return chunk
    let out = ''
    for (const ch of chunk) out += HOMOGLYPHS[ch] ?? ch
    return out
  })
}

/** Every apostrophe variant → `'`. */
export function unifyApostrophes(s: string): string {
  return s.replace(APOSTROPHE_RUN, "'")
}

/**
 * Key for exact matching and lexicon terms: fold homoglyphs → NFC → lower-case → apostrophes → `'` → no space
 * after `'` (`Ипаг‘ Тангол` → `ипаг'тангол`).
 */
export function normalizeKey(surface: string): string {
  return unifyApostrophes(foldHomoglyphs(surface).normalize('NFC').toLowerCase()).replace(/' +/gu, "'")
}
