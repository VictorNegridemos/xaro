// Small pure helpers of the entry view. Word linking itself lives in src/lib/linking/ (plan §3.9).

/** `crew_rank` -> "Crew rank". */
export function humanizeKey(key: string): string {
  const words = key.replace(/[_-]+/g, ' ').trim()
  return words === '' ? key : words.charAt(0).toUpperCase() + words.slice(1)
}
