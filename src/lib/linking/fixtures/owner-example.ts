// The owner's example (WORD_LINKING_PROMPT.md §2; plan §0 and §7.0), viewed on `record-19` (Посланието на
// машините). Labels are binding (24/24 target). `predicted` are hand-written PREDICTED tags (02-diagnosis.md §1,
// BTB conventions) for unit tests before the real tagger output exists; they are not measured.
import type { EvalLabel } from './eval-set'
import type { Upos } from '../types'

export const OWNER_EXAMPLE_VIEW = 'record-19'

export const OWNER_EXAMPLE_TEXT =
  'Съобщението гласи: „Сигналът дойде. Започва процедурата по пробуждане на детето. Утробата ще стане люлка, а люлката крила. Бездната ще трепери когато срещне погледа му“.'

export interface OwnerExampleWord {
  word: string
  label: EvalLabel
  predicted: { upos: Upos; lemma: string }
  /** Why the label holds (plan §7.0). */
  why: string
}

/** All 24 word tokens of the example in text order. */
export const OWNER_EXAMPLE_WORDS: readonly OwnerExampleWord[] = [
  { word: 'Съобщението', label: 'search', predicted: { upos: 'NOUN', lemma: 'съобщение' }, why: 'common noun, DF 19' },
  { word: 'гласи', label: 'plain', predicted: { upos: 'VERB', lemma: 'глася' }, why: 'verb (no key match to Гласът)' },
  { word: 'Сигналът', label: 'search', predicted: { upos: 'NOUN', lemma: 'сигнал' }, why: 'common noun, DF 24' },
  { word: 'дойде', label: 'plain', predicted: { upos: 'VERB', lemma: 'дойда' }, why: 'verb' },
  { word: 'Започва', label: 'plain', predicted: { upos: 'VERB', lemma: 'започвам' }, why: 'verb' },
  { word: 'процедурата', label: 'plain', predicted: { upos: 'NOUN', lemma: 'процедура' }, why: 'DF 2 < N_BG' },
  { word: 'по', label: 'plain', predicted: { upos: 'ADP', lemma: 'по' }, why: 'function word' },
  { word: 'пробуждане', label: 'search', predicted: { upos: 'NOUN', lemma: 'пробуждане' }, why: 'DF 3' },
  { word: 'на', label: 'plain', predicted: { upos: 'ADP', lemma: 'на' }, why: 'function word' },
  { word: 'детето', label: 'search', predicted: { upos: 'NOUN', lemma: 'дете' }, why: 'lower-case ordinary alias → noun rule (decision 16), DF 15' },
  { word: 'Утробата', label: 'plain', predicted: { upos: 'NOUN', lemma: 'утроба' }, why: 'lemma DF 2 < N_BG (owner decision 20: accepted)' },
  { word: 'ще', label: 'plain', predicted: { upos: 'AUX', lemma: 'ща' }, why: 'auxiliary' },
  { word: 'стане', label: 'plain', predicted: { upos: 'VERB', lemma: 'стана' }, why: 'verb' },
  { word: 'люлка', label: 'plain', predicted: { upos: 'NOUN', lemma: 'люлка' }, why: 'DF 2 < N_BG' },
  { word: 'а', label: 'plain', predicted: { upos: 'CCONJ', lemma: 'а' }, why: 'function word' },
  { word: 'люлката', label: 'plain', predicted: { upos: 'NOUN', lemma: 'люлка' }, why: 'DF 2 < N_BG' },
  { word: 'крила', label: 'plain', predicted: { upos: 'NOUN', lemma: 'крило' }, why: 'verb look-alike: the form is a verb in "се е крила" (decision 11)' },
  { word: 'Бездната', label: 'search', predicted: { upos: 'NOUN', lemma: 'бездна' }, why: 'sentence-initial ordinary-word name → noun rule (decision 13)' },
  { word: 'ще', label: 'plain', predicted: { upos: 'AUX', lemma: 'ща' }, why: 'auxiliary' },
  { word: 'трепери', label: 'plain', predicted: { upos: 'VERB', lemma: 'треперя' }, why: 'verb' },
  { word: 'когато', label: 'plain', predicted: { upos: 'SCONJ', lemma: 'когато' }, why: 'function word' },
  { word: 'срещне', label: 'plain', predicted: { upos: 'VERB', lemma: 'срещна' }, why: 'verb' },
  { word: 'погледа', label: 'search', predicted: { upos: 'NOUN', lemma: 'поглед' }, why: 'DF 5' },
  { word: 'му', label: 'plain', predicted: { upos: 'PRON', lemma: 'той' }, why: 'pronoun' },
]
