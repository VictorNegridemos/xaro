import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { encodeTokens } from './codec'
import { TOKENIZER_VERSION } from './config'
import { EVAL_SET } from './fixtures/eval-set'
import { OWNER_EXAMPLE_TEXT, OWNER_EXAMPLE_WORDS } from './fixtures/owner-example'
import { OWNER_EXAMPLE_LEXICON_ROWS, ownerExampleTags, predictedNameTags } from './fixtures/predicted'
import { TEST_ENTITIES, idOf, lexiconOf, testIndex } from './fixtures/test-entities'
import { explainText, isNameDerivedAdjective, linkText, type WordDecision } from './link'
import { buildNameIndex } from './name-index'
import { sha256Hex } from '../data/text'
import { tokenizeField } from './tokenize'
import type { LexiconRow, NameIndex, Lexicon, StoredTokensV1, Upos } from './types'

type Spec = Record<string, [Upos, string?, boolean?]>

/** Tags for every word of `text`: words listed in `spec` get [upos, lemma, participle]; others ADV (inert). */
function tagsFor(text: string, spec: Spec = {}): StoredTokensV1 {
  const words = tokenizeField(text).words
  return encodeTokens(words.map((w) => w.surface), words.map((w) => {
    const [upos, lemma, participle] = spec[w.surface] ?? ['ADV']
    return { upos, lemma: lemma ?? w.surface.toLowerCase(), participle: participle ?? false }
  }))
}

const lemmaRow = (lang: 'bg' | 'en', term: string, nEntries: number): LexiconRow => ({
  lang, kind: 'lemma', term, upos: null, lemma: null, nTokens: nEntries, nEntries, verbSeen: false, lowerSeen: true, participle: false,
})
const formRow = (lang: 'bg' | 'en', term: string, upos: Upos, lemma: string, extra: Partial<LexiconRow> = {}): LexiconRow => ({
  lang, kind: 'form', term, upos, lemma, nTokens: 3, nEntries: 3, verbSeen: false, lowerSeen: true, participle: false, ...extra,
})

const LEXICON: Lexicon = lexiconOf([
  ...OWNER_EXAMPLE_LEXICON_ROWS,
  lemmaRow('bg', 'имплант', 4), lemmaRow('bg', 'система', 30), lemmaRow('bg', 'станция', 8), lemmaRow('bg', 'година', 40),
  lemmaRow('bg', 'тон', 9), lemmaRow('bg', 'сън', 5), lemmaRow('bg', 'мъж', 2), lemmaRow('bg', 'планета', 50),
  lemmaRow('en', 'energy', 3), lemmaRow('en', 'maneuver', 1), lemmaRow('en', 'ship', 6), lemmaRow('en', 'travel', 4),
  formRow('en', 'travel', 'NOUN', 'travel', { verbSeen: true }),
  formRow('bg', 'имплант', 'NOUN', 'имплант'), formRow('bg', 'оцелели', 'VERB', 'оцелея', { participle: true }),
  formRow('bg', 'стане', 'VERB', 'стана'), formRow('bg', 'години', 'NOUN', 'година'),
  formRow('bg', 'електрически', 'ADJ', 'електрически'), formRow('bg', 'дамортски', 'ADJ', 'дамортски'),
])
const INDEX: NameIndex = testIndex(LEXICON)

function run(text: string, view: string | number, tags: StoredTokensV1 | null, options: { index?: NameIndex; lexicon?: Lexicon } = {}) {
  const selfId = typeof view === 'number' ? view : idOf(view)
  const input = { text, tags, index: options.index ?? INDEX, lexicon: options.lexicon ?? LEXICON, selfId }
  return { explained: explainText(input), linked: linkText(input) }
}

/** Outcome label of the word(s) `word` (first occurrence on token boundaries), as in linking:eval. */
function outcome(words: readonly WordDecision[], word: string): string {
  const target = tokenizeField(word).words.map((w) => w.surface)
  for (let i = 0; i + target.length <= words.length; i += 1) {
    if (target.every((s, j) => words[i + j]?.surface === s)) {
      const w = words[i] as WordDecision
      if (target.length > 1 && (w.span?.first !== i || w.span.last !== i + target.length - 1)) return `split:${w.decision}`
      return w.decision === 'entry' ? `entry:${w.slug}` : w.decision
    }
  }
  throw new Error(`word ${word} not found`)
}

const label = (text: string, view: string, word: string, tags: StoredTokensV1 | null = null, options = {}) =>
  outcome(run(text, view, tags, options).explained.words, word)

describe('the owner example (predicted tags, plan §7.0)', () => {
  test('24/24 words get their label on record-19', () => {
    const { explained, linked } = run(OWNER_EXAMPLE_TEXT, 'record-19', ownerExampleTags())
    assert.equal(explained.usedFallback, false)
    assert.deepEqual(explained.words.map((w) => `${w.surface}:${w.decision}`), OWNER_EXAMPLE_WORDS.map((w) => `${w.word}:${w.label}`))
    assert.equal(linked.segments.map((s) => s.t).join(''), OWNER_EXAMPLE_TEXT)
    const krila = explained.words.find((w) => w.surface === 'крила')
    assert.equal(krila?.rule, 'noun-verb-lookalike')
    assert.equal(explained.words.find((w) => w.surface === 'Бездната')?.rule, 'noun-df') // sentence-initial: not the club
    assert.equal(explained.words.find((w) => w.surface === 'детето')?.rule, 'noun-df') // decision 16
  })
  test('on Л‘Амалах the alias детето is plain (own alias, step 2a)', () => {
    assert.equal(label(OWNER_EXAMPLE_TEXT, 'character-36', 'детето', ownerExampleTags()), 'plain')
  })
})

describe('entity matching (plan §3.3, §3.4 step 2)', () => {
  test('known entries link straight to the entry; inflected distinctive names by key', () => {
    assert.equal(label('Алаби е чувал истории около ЛЕЦ.', 'record-19', 'ЛЕЦ'), 'entry:location-7')
    assert.equal(label('Алаби е чувал истории около 1-ва ЛЕЦ.', 'record-19', '1-ва ЛЕЦ'), 'entry:1') // decision 21
    assert.equal(label('Съобщението, което Ка-Рекаду превежда с помощта на Року 44.1.', 'record-19', 'Ка-Рекаду'), 'entry:character-102')
    assert.equal(label('Съобщението, което Ка-Рекаду превежда с помощта на Року 44.1.', 'record-19', 'Року 44.1'), 'entry:44')
    assert.equal(label('Резервът от коднинг на К‘саро е нисък.', 'record-19', 'коднинг'), 'entry:technology')
    assert.equal(label('Срещат Ласутите в пустинята.', 'record-19', 'Ласутите'), 'entry:faction-37')
  })
  test('apostrophe variants and Latin look-alikes are the same name (decision 9, §4)', () => {
    for (const form of ['К‘саро', 'К’саро', "К'саро", 'К`саро', 'Кʼсаро', 'K’саро', 'Ксаро']) {
      assert.equal(label(`Според ${form} част от планетата.`, 'record-19', form), 'entry:other', form)
    }
    assert.equal(label("The X’aro is equipped.", 'rail-cannon', 'X’aro'), 'entry:other')
    assert.equal(label('Срещат Гин‘Срак и Ипаг‘ Тангол.', 'record-19', 'Гин‘Срак'), 'entry:gin')
    assert.equal(label('Срещат Гин‘Срак и Ипаг‘ Тангол.', 'record-19', 'Ипаг‘ Тангол'), 'entry:ipag')
  })
  test('longest match wins and spans never overlap (селището Грон beats Грон)', () => {
    const { linked } = run('Те стигат до селището Грон и Грон гори.', 'record-19', null)
    const links = linked.segments.filter((s) => s.kind !== 'plain')
    assert.deepEqual(links.map((s) => [s.t, s.kind === 'entry' ? s.entityId : null]), [
      ['селището Грон', idOf('location-22')], ['Грон', idOf('location-22')],
    ])
    assert.equal(label('Намира дамортски ускорител в системата.', 'record-19', 'дамортски ускорител'), 'entry:technology-4')
    assert.equal(label('Той приветства цивилизацията от името на галактическата империя Дамортия', 'record-19', 'галактическата империя Дамортия'), 'entry:location-9')
  })
  test('phrases do not cross punctuation or newlines', () => {
    assert.equal(label('Видяха селището. Грон гори.', 'record-19', 'Грон'), 'entry:location-22')
    assert.equal(label('Видяха селището\nГрон гори.', 'record-19', 'Грон'), 'entry:location-22')
  })
  test('exact surface beats a key match (дамортите → Даморти, not Даморти/Дамортия)', () => {
    assert.equal(label('Той казва, че дамортите са само една от фракциите', 'record-19', 'дамортите'), 'entry:faction-10')
  })
  test('same lemma beats a shared stem when a key match is ambiguous (decision 23: даморт → Даморти)', () => {
    // Real tags: the name Даморти has lemma даморт, Дамортия its own surface; both share the light stem даморт.
    const nameTags = predictedNameTags(TEST_ENTITIES).map((row) => (row.entityId === idOf('faction-10') && row.field === 'name'
      ? { ...row, tokens: encodeTokens(['Даморти'], [{ upos: 'NOUN', lemma: 'даморт', participle: false }], [0]) }
      : row))
    const index = testIndex(LEXICON, {}, nameTags)
    const text = 'Жив даморт, открит в криосън.'
    const tags = tagsFor(text, { даморт: ['NOUN', 'даморт'] })
    assert.equal(label(text, 'record-19', 'даморт', tags, { index }), 'entry:faction-10')
    assert.equal(label('Даморт, който се явява като холограма.', 'record-19', 'Даморт', tagsFor('Даморт, който се явява като холограма.', { Даморт: ['NOUN', 'даморт'] }), { index }), 'entry:faction-10')
    // Without a shared lemma the tie stays a tie: both entities by stem only → search (decision 4).
    assert.equal(label(text, 'record-19', 'даморт', tagsFor(text, { даморт: ['NOUN', 'дамортт'] }), { index }), 'search')
    assert.equal(label(text, 'record-19', 'даморт', tags), 'search') // predicted name tags: Даморти lemma даморти
    // A lemma tie between two entities is still shared → search.
    const both = nameTags.map((row) => (row.entityId === idOf('location-9') && row.field === 'name'
      ? { ...row, tokens: encodeTokens(['Дамортия'], [{ upos: 'PROPN', lemma: 'даморт', participle: false }], [0]) }
      : row))
    assert.equal(label(text, 'record-19', 'даморт', tags, { index: testIndex(LEXICON, {}, both) }), 'search')
    // Exact surfaces still win over lemma matches; a lemma match never beats a longer match.
    assert.equal(label('Дамортия е империя.', 'record-19', 'Дамортия', tagsFor('Дамортия е империя.', { Дамортия: ['PROPN', 'даморт'] }), { index }), 'entry:location-9')
  })
  test('own multi-word names are recognised across quotes and punctuation (decision 24)', () => {
    const text = 'LAS-32 ‘croc’ е оръжие на Ласут с обхват 5-30.'
    assert.equal(label(text, 'las-32-croc', 'LAS-32 ‘croc’'), 'plain')
    assert.equal(label("LAS-32 'croc' е оръжие.", 'las-32-croc', "LAS-32 'croc'"), 'plain')
    assert.equal(label('LAS-32 „croc“ е оръжие.', 'las-32-croc', 'LAS-32 „croc“'), 'plain')
    // Elsewhere the name links when written with the name's own separator (quote variants folded) …
    assert.equal(label(text, 'record-19', 'LAS-32 ‘croc’'), 'entry:las-32-croc')
    assert.equal(label('Взимат LAS-32 ’croc’ с тях.', 'record-19', 'LAS-32 ’croc’'), 'entry:las-32-croc')
    // … but other punctuation still splits names of other entries (own names: plain anyway); line breaks split both.
    assert.notEqual(label('Взимат LAS-32, croc и още.', 'record-19', 'LAS-32'), 'entry:las-32-croc')
    assert.equal(label('Намира дамортски, ускорител.', 'technology-4', 'дамортски ускорител'), 'plain')
    assert.match(label('Намира дамортски, ускорител.', 'record-19', 'дамортски'), /^(search|plain)$/)
    assert.match(label('LAS-32\n‘croc’ е оръжие.', 'las-32-croc', 'LAS-32'), /^(search|plain)$/)
  })
  test('shared names link to search (decision 4)', () => {
    const { explained } = run('Конникът казва, че Ereshkigal е тук.', 'record-19', null)
    const w = explained.words.find((x) => x.surface === 'Ereshkigal')
    assert.equal(w?.decision, 'search')
    assert.equal(w?.rule, 'shared-name')
    assert.equal(w?.href, '/search?q=Ereshkigal')
    assert.equal(label('The main Propulsion system is offline.', 'warp', 'Propulsion'), 'search')
  })
  test('the entry never links to itself, shared names included (decision 10, 17⑦)', () => {
    assert.equal(label('Калдър е един от боговете близнаци.', 'character-27', 'Калдър'), 'plain')
    assert.equal(label('Ereshkigal is the queen of the Other world.', 'ereshkigal', 'Ereshkigal'), 'plain')
    assert.equal(label("X'aro is equipped with 2 rail cannons positioned on each side.", 'rail-cannon', 'rail cannons'), 'plain')
    assert.equal(label('The Inertia wave emitter fires.', 'inertia-wave-emitter', 'Inertia wave emitter'), 'plain')
    // step 2a: own names in any case and position
    assert.equal(label('Thrusters can be active for 12 billion years.', 'thrusters', 'Thrusters'), 'plain')
    assert.equal(label('Propulsion system, Offline.', 'fusion-drive', 'Propulsion'), 'plain')
    assert.equal(label('Тръстерите са активни.', 'thrusters', 'Тръстерите'), 'plain')
    for (const view of TEST_ENTITIES) {
      const { linked } = run(`${view.name} и ${view.aliases.join(' и ')}.`, view.id, null)
      assert.ok(!linked.segments.some((s) => s.kind === 'entry' && s.entityId === view.id), view.slug)
    }
  })
  test('ordinary-word names: entry only when capitalised mid-sentence (decision 13, 17①)', () => {
    assert.equal(label('Всички отиват в Бездната довечера.', 'record-19', 'Бездната'), 'entry:location-51')
    assert.equal(label('Бездната ще трепери.', 'record-19', 'Бездната', tagsFor('Бездната ще трепери.', { Бездната: ['NOUN', 'бездна'] })), 'search')
    assert.equal(label('Те гледат в бездната.', 'record-19', 'бездната', tagsFor('Те гледат в бездната.', { бездната: ['NOUN', 'бездна'] })), 'search')
    assert.equal(label('Създатели на света.', 'record-19', 'света'), 'plain') // fallback, no lexicon row: unknown lower-case
    assert.equal(label('Създатели на Света.', 'record-19', 'Света'), 'entry:faction-7')
    // гласи is a verb: never the alias Гласът
    assert.equal(label('Съобщението гласи: „Сигналът дойде.', 'record-19', 'гласи', ownerTagsPrefix()), 'plain')
  })
  test('lower-case ordinary-word aliases never entry-link (decision 16)', () => {
    const text = 'Като малка се удавя, детето спира.'
    assert.equal(label(text, 'record-19', 'детето', tagsFor(text, { детето: ['NOUN', 'дете'] })), 'search')
    assert.equal(label(text, 'record-19', 'детето', null), 'plain') // fallback: unknown lower-case word
    assert.equal(label('Отиват до централата.', 'record-19', 'централата'), 'plain')
  })
  test('castes Ал Ка Та Ву link; lower-case та never (decisions 6, 14)', () => {
    const text = 'мръсните тайни на някой Ка или Ал. Бездомните Та живеят тук, та Ву спят.'
    const tags = tagsFor(text, { Та: ['CCONJ', 'та'], та: ['CCONJ', 'та'] })
    for (const caste of ['Ка', 'Ал', 'Та', 'Ву']) assert.equal(label(text, 'record-19', caste, tags), 'entry:record-15', caste)
    assert.equal(label(text, 'record-19', 'та', tags), 'plain')
    assert.equal(label('Та са боклуци.', 'record-19', 'Та'), 'entry:record-15')
    assert.equal(label('Жителите на Ог все още не са успели.', 'record-19', 'Ог'), 'entry:location-39')
  })
  test('number aliases: 3+ digits only, 3-те never (decision 17③); numbers inside names fine', () => {
    assert.equal(label('Системата 0172 е далеч.', 'record-19', '0172'), 'entry:0172')
    assert.equal(label('Има 3-те съдби.', 'record-19', '3-те'), 'plain')
    assert.equal(label('Отиват към Система 0172 утре.', 'record-19', 'Система 0172'), 'entry:0172')
  })
  test('pronoun aliases are dropped (decision 5)', () => {
    assert.equal(label('После тя и зоната около нея стават черни', 'record-19', 'нея'), 'plain')
  })
  test('inflected (key) matches are refused for verbs', () => {
    const text = 'Те вари супа.'
    const index = testIndex(LEXICON, {}, [])
    // untagged name forms: Вара would be distinctive; a VERB-tagged token never key-matches
    const t = tagsFor(text, { вари: ['VERB', 'варя'] })
    assert.equal(label(text, 'record-19', 'вари', t, { index }), 'plain')
  })
})

/** Tags of the first sentence of the owner example (Съобщението гласи: „Сигналът дойде.). */
function ownerTagsPrefix(): StoredTokensV1 {
  return tagsFor('Съобщението гласи: „Сигналът дойде.', { Съобщението: ['NOUN', 'съобщение'], гласи: ['VERB', 'глася'], Сигналът: ['NOUN', 'сигнал'], дойде: ['VERB', 'дойда'] })
}

describe('other words (plan §3.4 step 3)', () => {
  test('numbers, single letters, pronouns, time/unit and number words are plain (decision 5, 17④)', () => {
    const text = 'За да прекоси 3100 километра за 2 години и 12 тона, тя носи 0.000000008 грама.'
    const tags = tagsFor(text, { километра: ['NOUN', 'километър'], години: ['NOUN', 'година'], тона: ['NOUN', 'тон'], грама: ['NOUN', 'грам'], тя: ['PRON', 'тя'] })
    const { explained } = run(text, 'record-19', tags)
    for (const w of explained.words) assert.equal(w.decision, 'plain', w.surface)
    const en = 'Thrusters can be active for up to 12 billion years before energy reserves. Effective range is 1 light second (300 000 km). Wave travels at ~C.'
    const enTags = tagsFor(en, { billion: ['NUM', 'billion'], years: ['NOUN', 'year'], light: ['NOUN', 'light'], second: ['NOUN', 'second'], km: ['NOUN', 'km'], C: ['NOUN', 'c'], energy: ['NOUN', 'energy'] })
    for (const word of ['billion', 'years', 'light', 'second', 'km', 'C']) assert.equal(label(en, 'record-19', word, enTags), 'plain', word)
    assert.equal(label(en, 'record-19', 'energy', enTags), 'search')
    // тон (tone) after no number is an ordinary noun
    assert.equal(label('Тонът на гласа.', 'record-19', 'Тонът', tagsFor('Тонът на гласа.', { Тонът: ['NOUN', 'тон'] })), 'search')
  })
  test('common nouns: DF thresholds N_BG = 3, N_EN = 2 (decisions 11, 12)', () => {
    const text = 'Има имплант и мъж и сън.'
    const tags = tagsFor(text, { имплант: ['NOUN', 'имплант'], мъж: ['NOUN', 'мъж'], сън: ['NOUN', 'сън'] })
    assert.equal(label(text, 'record-19', 'имплант', tags), 'search')
    assert.equal(label(text, 'record-19', 'мъж', tags), 'plain') // DF 2
    assert.equal(label(text, 'record-19', 'сън', tags), 'search') // short nouns follow the noun rule
    const en = 'The ship does evasive maneuvers.'
    const enTags = tagsFor(en, { ship: ['NOUN', 'ship'], maneuvers: ['NOUN', 'maneuver'] })
    assert.equal(label(en, 'record-19', 'ship', enTags), 'search')
    assert.equal(label(en, 'record-19', 'maneuvers', enTags), 'plain') // DF 1
  })
  test('verb look-alike rule is Bulgarian only (decision 11, 17⑤)', () => {
    const en = 'They travel back.'
    assert.equal(label(en, 'record-19', 'travel', tagsFor(en, { travel: ['NOUN', 'travel'] })), 'search')
  })
  test('PROPN always search; participles plain (decision 8)', () => {
    const text = 'Може да има оцелели. The cat is strong, said Mari.'
    const tags = tagsFor(text, { оцелели: ['NOUN', 'оцелял', true], Mari: ['PROPN', 'mari'] })
    assert.equal(label(text, 'record-19', 'оцелели', tags), 'plain')
    assert.equal(label(text, 'record-19', 'Mari', tags), 'search')
  })
  test('adjectives: plain unless derived from a name (decisions 7, 15)', () => {
    const text = 'Има ласутски имплант, аматска кожа, дамортски кораб, електрически ток, космически кораб и жълти копчета.'
    const tags = tagsFor(text, Object.fromEntries(['ласутски', 'аматска', 'дамортски', 'електрически', 'космически', 'жълти'].map((w) => [w, ['ADJ', w]])) as Spec)
    for (const w of ['ласутски', 'аматска', 'дамортски']) assert.equal(label(text, 'record-19', w, tags), 'search', w)
    for (const w of ['електрически', 'космически', 'жълти']) assert.equal(label(text, 'record-19', w, tags), 'plain', w)
  })
  test('single words of the own multi-word name follow the noun rule (decision 17⑧)', () => {
    const text = 'Системата е голяма.'
    assert.equal(label(text, '0172', 'Системата', tagsFor(text, { Системата: ['NOUN', 'система'] })), 'search')
  })
  test('Latin words tagged X in Bulgarian text and hybrids follow the English noun rule', () => {
    const text = 'Имат warp-а и dial от 0 до 99/100%.'
    const tags = tagsFor(text, { 'warp-а': ['X', 'warp-а'], dial: ['X', 'dial'] })
    const lexicon = lexiconOf([...OWNER_EXAMPLE_LEXICON_ROWS, lemmaRow('en', 'warp', 5), lemmaRow('en', 'dial', 1)])
    assert.equal(label(text, 'record-19', 'warp-а', tags, { lexicon }), 'search')
    assert.equal(label(text, 'record-19', 'dial', tags, { lexicon }), 'plain')
    assert.equal(label(text, 'record-19', 'warp-а', null, { lexicon: lexiconOf([]) }), 'search') // unknown hybrid
  })
  test('the Addendum marker is plain', () => {
    const text = 'Начало.\n[Addendum · unknown]\nКрай на Бездната.'
    const { linked } = run(text, 'record-19', null)
    assert.ok(linked.segments.some((s) => s.kind === 'plain' && s.t.includes('[Addendum · unknown]')))
    assert.ok(!linked.segments.some((s) => s.kind !== 'plain' && /Addendum|unknown/.test(s.t)))
  })
})

/** Like tagsFor, plus vocabulary ranks (`r`): words in `ranks` get that rank, the others 1. */
function tagsWithRanks(text: string, spec: Spec, ranks: Record<string, number>): StoredTokensV1 {
  const words = tokenizeField(text).words
  const base = tagsFor(text, spec)
  return { ...base, r: words.map((w) => ranks[w.surface] ?? 1) }
}

describe('verification round 1 fixes (decisions 25–29, findings F1–F3)', () => {
  test('F1: a lower-case PROPN is not a name: its usual class decides, else the noun rule', () => {
    const text = 'В енкаунтъра има 10 врага, както и whitelisted firmware update (модифициран).'
    const tags = tagsFor(text, {
      има: ['PROPN', 'има'], както: ['PROPN', 'както'], whitelisted: ['PROPN', 'whitelisted'], firmware: ['PROPN', 'firmware'],
      update: ['PROPN', 'update'], модифициран: ['PROPN', 'модифициран'],
    })
    const lexicon = lexiconOf([
      ...OWNER_EXAMPLE_LEXICON_ROWS,
      formRow('bg', 'има', 'VERB', 'имам'), formRow('bg', 'както', 'ADV', 'както'),
      formRow('bg', 'модифициран', 'ADJ', 'модифициран', { participle: true }),
      formRow('en', 'firmware', 'NOUN', 'firmware'), lemmaRow('en', 'firmware', 3), lemmaRow('en', 'update', 1),
    ])
    for (const w of ['има', 'както', 'модифициран', 'whitelisted', 'update']) assert.equal(label(text, 'record-19', w, tags, { lexicon }), 'plain', w)
    assert.equal(label(text, 'record-19', 'firmware', tags, { lexicon }), 'search') // usual class NOUN, DF 3 ≥ N_EN
    // Capitalised PROPN are names as before.
    assert.equal(label('The cat is strong, said Mari.', 'record-19', 'Mari', tagsFor('The cat is strong, said Mari.', { Mari: ['PROPN', 'mari'] })), 'search')
  })
  test('decision 27: status words, general English nouns and сам are plain whatever the tagger says', () => {
    const en = 'Propulsion system, Offline. FTL system, Online. The core is offline.'
    const enTags = tagsFor(en, { Offline: ['NOUN', 'offline'], Online: ['PROPN', 'online'], offline: ['NOUN', 'offline'] })
    const lexicon = lexiconOf([...OWNER_EXAMPLE_LEXICON_ROWS, lemmaRow('en', 'offline', 9), lemmaRow('bg', 'сам', 9)])
    for (const w of ['Offline', 'Online', 'offline']) assert.equal(label(en, 'record-19', w, enTags, { lexicon }), 'plain', w)
    const effect = 'Wave travels at ~C. Effect radius is 1000 km.'
    const effectTags = tagsFor(effect, { Effect: ['NOUN', 'effect'], radius: ['NOUN', 'radius'] })
    const enLex = lexiconOf([...OWNER_EXAMPLE_LEXICON_ROWS, lemmaRow('en', 'effect', 2), lemmaRow('en', 'radius', 2)])
    assert.equal(label(effect, 'record-19', 'Effect', effectTags, { lexicon: enLex }), 'plain') // general noun
    assert.equal(label(effect, 'record-19', 'radius', effectTags, { lexicon: enLex }), 'search')
    const bg = 'К‘саро ще регенерира сам за около час. Сами го правят.'
    const bgTags = tagsFor(bg, { сам: ['NOUN', 'сам'], Сами: ['NOUN', 'сам'] })
    assert.equal(label(bg, 'record-19', 'сам', bgTags, { lexicon }), 'plain')
    assert.equal(label(bg, 'record-19', 'Сами', bgTags, { lexicon }), 'plain')
  })
  test('decision 29: a rare English noun outside the English vocabulary links to search below N', () => {
    const text = 'She is the leader of the annunaki and the zorblax.'
    const spec: Spec = { leader: ['NOUN', 'leader'], annunaki: ['NOUN', 'annunaki'], zorblax: ['NOUN', 'zorblax'] }
    const tags = tagsWithRanks(text, spec, { annunaki: 0, zorblax: 0, leader: 812 })
    assert.equal(label(text, 'record-19', 'annunaki', tags), 'search')
    assert.equal(label(text, 'record-19', 'leader', tags), 'plain') // in the vocabulary, DF 0
    // Without stored ranks (older rows, fallback) nothing changes.
    assert.equal(label(text, 'record-19', 'annunaki', tagsFor(text, spec)), 'plain')
    assert.equal(explainText({ text, tags, index: INDEX, lexicon: LEXICON, selfId: idOf('record-19') }).words.find((w) => w.surface === 'annunaki')?.rule, 'noun-oov')
  })
  test('decision 28: a real-word name used only as a name links at a sentence start too; Бездната does not', () => {
    const lexicon = lexiconOf([
      ...OWNER_EXAMPLE_LEXICON_ROWS,
      formRow('bg', 'мал', 'PROPN', 'мал', { lowerSeen: false }),
      formRow('bg', 'бездната', 'NOUN', 'бездна', { lowerSeen: true }),
      formRow('bg', 'тор', 'PROPN', 'тор', { lowerSeen: true }),
    ])
    const index = testIndex(lexicon, {}, predictedNameTags(TEST_ENTITIES).map((r) => (
      ['Мал', 'Тор'].some((n) => r.textHash === sha256Hex(n)) ? { ...r, tokens: { ...r.tokens, r: [7] } } : r)))
    const text = 'Мал е направила безопасни места. Бездната ще трепери. Тор е тук.'
    const tags = tagsFor(text, { Мал: ['PROPN', 'мал'], Бездната: ['NOUN', 'бездна'], Тор: ['PROPN', 'тор'] })
    assert.equal(label(text, 'record-19', 'Мал', tags, { index, lexicon }), 'entry:character-36')
    assert.equal(label(text, 'record-19', 'Бездната', tags, { index, lexicon }), 'search') // decision 13 unchanged
    assert.equal(label(text, 'record-19', 'Тор', tags, { index, lexicon }), 'search') // lower-case use seen
    assert.equal(label('Видях Мал вчера.', 'record-19', 'Мал', null, { index, lexicon }), 'entry:character-36')
  })
  test('decision 26: a phrase made only of ordinary words matches its exact spelling only', () => {
    const entities = [
      { id: 1, slug: 'triple-blink', name: 'Три пъти' },
      { id: 2, slug: 'event-4', name: 'Ледените бури' },
      { id: 3, slug: 'item-11', name: 'Дарът на знанието' },
      { id: 4, slug: 'item-32', name: 'Сателитът на Верикатсу' },
      { id: 5, slug: 'record-1', name: 'Запис' },
    ].map((x) => ({ ...x, aliases: [] }))
    const lemmas: Record<string, string> = { пъти: 'път', пътя: 'път', бури: 'буря', буря: 'буря', дарът: 'дар', дара: 'дар', сателитът: 'сателит', сателита: 'сателит' }
    const ranks: Record<string, number> = { верикатсу: 0 }
    const tags = entities.map((x) => {
      const words = tokenizeField(x.name).words
      return {
        entityId: x.id, field: 'name', textHash: sha256Hex(x.name), tagger: 't', lang: 'bg' as const,
        tokens: encodeTokens(words.map((w) => w.surface), words.map((w) => {
          const k = w.surface.toLowerCase()
          return { upos: (k === 'на' ? 'ADP' : 'NOUN') as Upos, lemma: lemmas[k] ?? k, participle: false }
        }), words.map((w) => ranks[w.surface.toLowerCase()] ?? 5)),
      }
    })
    const index = buildNameIndex({ entities, tags, lexicon: LEXICON })
    assert.deepEqual(index.forms.filter((f) => f.ordinaryPhrase).map((f) => f.slug), ['triple-blink', 'event-4', 'item-11'])
    const text = 'Има три пътя. Ледена буря и ледените бури. Дара на знанието и дарът на знанието. Сателита на Верикатсу. Видях Три пъти.'
    const spec: Spec = Object.fromEntries(Object.entries(lemmas).flatMap(([s, l]) => [[s, ['NOUN', l]], [s[0]?.toUpperCase() + s.slice(1), ['NOUN', l]]]))
    const t = tagsFor(text, spec)
    const at = (word: string, view = 5) => outcome(run(text, view, t, { index }).explained.words, word)
    assert.equal(at('пътя'), 'plain') // not „Три пъти“; a noun with DF 0 here
    assert.equal(at('буря'), 'plain')
    assert.equal(at('ледените бури'), 'entry:event-4')
    assert.equal(at('Дара на знанието'), 'entry:item-11') // article-only variant (decision 31)
    assert.equal(at('дарът на знанието'), 'entry:item-11')
    assert.equal(at('Сателита на Верикатсу'), 'entry:item-32') // a distinctive word keeps inflected matching
    assert.equal(at('Три пъти'), 'entry:triple-blink')
    // On its own page an inflected own name is still recognised (and plain).
    const own = run('Дара на знанието.', 3, tagsFor('Дара на знанието.', spec), { index }).explained.words
    assert.deepEqual(own.map((w) => w.rule), ['self', 'self', 'self'])
  })
  test('decision 31: an ordinary-word phrase also matches when its words differ only by the definite article', () => {
    const entities = [
      { id: 1, slug: 'faction-20', name: 'Търговският съюз' },
      { id: 2, slug: 'technology-4', name: 'Разрушеният ускорител' },
      { id: 3, slug: 'location-11', name: 'Бинарната система' },
      { id: 4, slug: 'creature-21', name: 'Черният кон' },
      { id: 5, slug: 'item-19', name: 'Бялото сърце' },
      { id: 6, slug: 'event-4', name: 'Ледените бури' },
      { id: 7, slug: 'triple-blink', name: 'Три пъти' },
      { id: 8, slug: 'creature-14', name: 'Тъмната течност' },
      { id: 9, slug: 'record-1', name: 'Запис' },
    ].map((x) => ({ ...x, aliases: [] }))
    const ADJ = new Set(['търговският', 'търговския', 'разрушеният', 'разрушения', 'бинарната', 'бинарна', 'черният', 'черен', 'бялото', 'бели', 'чисто', 'ледените', 'ледена', 'тъмната', 'тъмните'])
    const tagOf = (k: string): [Upos, string] => [k === 'три' ? 'NUM' : ADJ.has(k) ? 'ADJ' : 'NOUN', k]
    const tags = entities.map((x) => {
      const words = tokenizeField(x.name).words
      return {
        entityId: x.id, field: 'name', textHash: sha256Hex(x.name), tagger: 't', lang: 'bg' as const,
        tokens: encodeTokens(words.map((w) => w.surface), words.map((w) => {
          const [upos, lemma] = tagOf(w.surface.toLowerCase())
          return { upos, lemma, participle: false }
        }), words.map(() => 5)),
      }
    })
    const index = buildNameIndex({ entities, tags, lexicon: LEXICON })
    assert.equal(index.forms.filter((f) => f.ordinaryPhrase).length, 8)
    const text = 'Срещу търговския съюз. Видях разрушения ускорител. Бинарна система. Яздя черен кон. Има три пътя. '
      + 'Чисто бели сърца. Ледена буря. Тъмните течности.'
    const spec: Spec = {}
    for (const w of tokenizeField(text).words) spec[w.surface] = tagOf(w.surface.toLowerCase())
    const t = tagsFor(text, spec)
    const at = (word: string) => outcome(run(text, 9, t, { index }).explained.words, word)
    assert.equal(at('търговския съюз'), 'entry:faction-20')
    assert.equal(at('разрушения ускорител'), 'entry:technology-4')
    assert.equal(at('Бинарна система'), 'entry:location-11')
    assert.equal(at('черен кон'), 'entry:creature-21')
    assert.equal(at('пътя'), 'plain') // not „Три пъти“ (number, not article)
    assert.equal(at('бели'), 'plain') // not „Бялото сърце“
    assert.equal(at('сърца'), 'plain')
    assert.equal(at('Ледена'), 'plain') // not „Ледените бури“
    assert.equal(at('буря'), 'plain')
    assert.equal(at('Тъмните'), 'plain') // not „Тъмната течност“ (plural)
  })
  test('F2: name-derived adjectives need a real derivation from a distinctive single-word name', () => {
    const words = ['дамортски', 'даморски', 'суребска', 'ласутски', 'аматска', 'дисеанските', 'търговски', 'аматьорска', 'кралското', 'химическа']
    const text = `${words.join(' ')}.`
    const tags = tagsFor(text, Object.fromEntries(words.map((w) => [w, ['ADJ', w]])) as Spec)
    const got = Object.fromEntries(words.map((w) => [w, label(text, 'record-19', w, tags)]))
    assert.deepEqual(got, {
      дамортски: 'search', даморски: 'search', суребска: 'search', ласутски: 'search', аматска: 'search', дисеанските: 'search',
      търговски: 'plain', аматьорска: 'plain', кралското: 'plain', химическа: 'plain',
    })
    assert.equal(isNameDerivedAdjective('търговския', INDEX), false)
  })
})

describe('fallback (plan §3.6) and stale tags', () => {
  test('empty lexicon: entity matches and capitalised mid-sentence unknown words only', () => {
    const empty = lexiconOf([])
    const text = 'Съобщението гласи, че Мирела отива при Алаби с детето и оцелели. Утре Бездната.'
    const { explained, linked } = run(text, 'record-19', null, { lexicon: empty, index: testIndex(empty) })
    assert.equal(linked.usedFallback, true)
    const linkedWords = explained.words.filter((w) => w.decision !== 'plain').map((w) => `${w.surface}:${w.decision}`)
    assert.deepEqual(linkedWords, ['Мирела:search', 'Алаби:entry', 'Бездната:entry'])
  })
  test('with a lexicon: majority UPOS/lemma decide (гласи VERB → no key match; nouns by DF)', () => {
    const text = 'Съобщението гласи, че оцелели стане.'
    const lexicon = lexiconOf([...LEXICON_ROWS_FOR_FALLBACK])
    const index = testIndex(lexicon, {}, [])
    const { explained } = run(text, 'record-19', null, { lexicon, index })
    assert.deepEqual(explained.words.map((w) => w.decision), ['search', 'plain', 'plain', 'plain', 'plain'])
  })
  test('tags of another tokenizer version or token count are ignored (fallback)', () => {
    const tags = ownerExampleTags()
    assert.equal(run(OWNER_EXAMPLE_TEXT, 'record-19', { ...tags, k: TOKENIZER_VERSION + 1 }).linked.usedFallback, true)
    assert.equal(run(`${OWNER_EXAMPLE_TEXT} Още.`, 'record-19', tags).linked.usedFallback, true)
    assert.equal(run(OWNER_EXAMPLE_TEXT, 'record-19', tags).linked.usedFallback, false)
    assert.equal(run('  —  ', 'record-19', null).linked.usedFallback, false) // no word tokens: nothing to approximate
  })
})

const LEXICON_ROWS_FOR_FALLBACK: LexiconRow[] = [
  formRow('bg', 'съобщението', 'NOUN', 'съобщение'), lemmaRow('bg', 'съобщение', 19),
  formRow('bg', 'гласи', 'VERB', 'глася'), formRow('bg', 'оцелели', 'VERB', 'оцелея', { participle: true }),
  formRow('bg', 'стане', 'VERB', 'стана'),
]

describe('segments', () => {
  test('join invariant on 1,000 random slices of fixture texts; adjacent plain runs merged', () => {
    const texts = [OWNER_EXAMPLE_TEXT, ...new Set(EVAL_SET.map((i) => i.sentence))].join('\n')
    let seed = 42
    const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    for (let n = 0; n < 1000; n += 1) {
      const a = Math.floor(rand() * texts.length)
      const b = Math.min(texts.length, a + Math.floor(rand() * 300))
      const text = texts.slice(a, b)
      const { linked } = run(text, 'record-19', null)
      assert.equal(linked.segments.map((s) => s.t).join(''), text)
      for (let i = 1; i < linked.segments.length; i += 1) {
        assert.ok(!(linked.segments[i]?.kind === 'plain' && linked.segments[i - 1]?.kind === 'plain'))
      }
    }
    assert.deepEqual(run('', 'record-19', null).linked.segments, [])
  })
  test('entry and search segments carry hrefs', () => {
    const { linked } = run('Срещат Алаби и Мирела.', 'record-19', null)
    assert.deepEqual(linked.segments, [
      { t: 'Срещат ', kind: 'plain' },
      { t: 'Алаби', kind: 'entry', href: '/entry/character-7', entityId: idOf('character-7') },
      { t: ' и ', kind: 'plain' },
      { t: 'Мирела', kind: 'search', href: `/search?q=${encodeURIComponent('Мирела')}` },
      { t: '.', kind: 'plain' },
    ])
  })
})

/** Name index of ad-hoc entities whose name/alias words get `tagOf` tags and vocabulary rank `rankOf` (0 = invented). */
function adHocIndex(
  entities: Array<{ id: number; slug: string; name: string; aliases?: string[] }>,
  tagOf: (key: string) => [Upos, string],
  rankOf: (key: string) => number,
  lexicon: Lexicon = LEXICON,
): NameIndex {
  const full = entities.map((x) => ({ ...x, aliases: x.aliases ?? [] }))
  const tags = full.flatMap((x) => [x.name, ...x.aliases].map((text, i) => {
    const words = tokenizeField(text).words
    return {
      entityId: x.id, field: i === 0 ? 'name' : `alias:${i - 1}`, textHash: sha256Hex(text), tagger: 't', lang: 'bg' as const,
      tokens: encodeTokens(words.map((w) => w.surface), words.map((w) => {
        const [upos, lemma] = tagOf(w.surface.toLowerCase())
        return { upos, lemma, participle: false }
      }), words.map((w) => rankOf(w.surface.toLowerCase()))),
    }
  }))
  return buildNameIndex({ entities: full, tags, lexicon })
}

describe('verification round 2 fixes (decisions 32–40)', () => {
  test('decision 32: a number/unit name („Три пъти“) matches only capitalised mid-sentence', () => {
    const index = adHocIndex(
      [{ id: 1, slug: 'triple-blink', name: 'Triple Blink', aliases: ['Три пъти', 'Три пъти мигни'] }, { id: 2, slug: 'record-1', name: 'Запис' }],
      (k) => (k === 'три' ? ['NUM', 'три'] : k === 'пъти' ? ['NOUN', 'път'] : k === 'мигни' ? ['VERB', 'мигна'] : ['NOUN', k]),
      (k) => (k === 'blink' || k === 'triple' ? 0 : 5),
    )
    assert.equal(index.forms.find((f) => f.text === 'Три пъти')?.numericPhrase, true)
    assert.equal(index.forms.find((f) => f.text === 'Три пъти мигни')?.numericPhrase, undefined)
    const text = 'Пръстите са три пъти по-дълги. Скок до три пъти скоростта. Видях Три пъти вчера. Три пъти дойде. Три пъти мигни дойде.'
    const tags = tagsFor(text, { три: ['NUM', 'три'], Три: ['NUM', 'три'], пъти: ['NOUN', 'път'], мигни: ['VERB', 'мигна'] })
    const words = run(text, 2, tags, { index }).explained.words
    const at = (from: number) => words.slice(from, from + 2).map((w) => (w.decision === 'entry' ? `entry:${w.slug}` : w.decision))
    const idx = (surface: string, nth = 0) => words.filter((w) => w.surface === surface)[nth]?.index ?? -1
    assert.deepEqual(at(idx('три', 0)), ['plain', 'plain'])
    assert.deepEqual(at(idx('три', 1)), ['plain', 'plain'])
    assert.deepEqual(at(idx('Три', 0)), ['entry:triple-blink', 'entry:triple-blink']) // mid-sentence
    assert.deepEqual(at(idx('Три', 1)), ['plain', 'plain']) // sentence start
    assert.equal(words[idx('мигни')]?.decision, 'entry') // „Три пъти мигни“ has a verb: not a number/unit name
    // Own page: still recognised (plain, self).
    assert.equal(run('три пъти', 1, tagsFor('три пъти', { три: ['NUM', 'три'], пъти: ['NOUN', 'път'] }), { index }).explained.words[0]?.rule, 'self')
  })

  test('decision 34: an attribute value that is exactly a name/alias links to the entry', () => {
    const index = adHocIndex(
      [{ id: 1, slug: 'character-63', name: 'Конникът', aliases: ['конника'] }, { id: 2, slug: 'item-22', name: 'Черният нож на Конника' }],
      (k) => (k === 'на' ? ['ADP', 'на'] : k === 'черният' ? ['ADJ', 'черен'] : ['NOUN', k === 'конника' || k === 'конникът' ? 'конник' : k]),
      () => 5,
    )
    const lexicon = lexiconOf([...OWNER_EXAMPLE_LEXICON_ROWS, lemmaRow('bg', 'конник', 5)])
    const explain = (text: string, attribute: boolean) => explainText({
      text, tags: tagsFor(text, { Конникът: ['NOUN', 'конник'] }), index, lexicon, selfId: 2, attribute,
    }).words
    assert.equal(explain('Конникът', true)[0]?.decision, 'entry')
    assert.equal(explain('Конникът', true)[0]?.slug, 'character-63')
    assert.equal(explain('Конникът', false)[0]?.decision, 'search') // prose: sentence start (decision 13)
    assert.equal(explain('Конникът и конят', true)[0]?.decision, 'search') // not the whole value
  })

  test('decision 35: compound prepositions are plain; „с помощта на“ is not one', () => {
    const text = 'Създаден е благодарение на артефакт. По време на срива спира. В рамките на часа. С помощта на Року.'
    const spec: Spec = {
      благодарение: ['NOUN', 'благодарение'], време: ['NOUN', 'време'], рамките: ['NOUN', 'рамка'], помощта: ['NOUN', 'помощ'],
      артефакт: ['NOUN', 'артефакт'], срива: ['NOUN', 'срив'],
    }
    const lexicon = lexiconOf([
      ...OWNER_EXAMPLE_LEXICON_ROWS, ...['благодарение', 'време', 'рамка', 'помощ', 'артефакт', 'срив'].map((l) => lemmaRow('bg', l, 9)),
    ])
    const tags = tagsFor(text, spec)
    for (const w of ['благодарение', 'време', 'рамките']) assert.equal(label(text, 'record-19', w, tags, { lexicon }), 'plain', w)
    const rule = explainText({ text, tags, index: INDEX, lexicon, selfId: idOf('record-19') }).words.find((w) => w.surface === 'време')?.rule
    assert.equal(rule, 'compound-function-word')
    for (const w of ['артефакт', 'срива', 'помощта']) assert.equal(label(text, 'record-19', w, tags, { lexicon }), 'search', w)
  })

  test('decision 36: possessive adjectives of a distinctive name (омедовия) are name-derived', () => {
    const index = adHocIndex([{ id: 1, slug: 'other-1', name: 'Омед' }, { id: 2, slug: 'record-1', name: 'Запис' }], (k) => ['NOUN', k], (k) => (k === 'омед' ? 0 : 5))
    for (const w of ['омедовия', 'омедов', 'омедова', 'омедовите']) assert.equal(isNameDerivedAdjective(w, index), true, w)
    for (const w of ['готовия', 'новия', 'суровия', 'бащиния']) assert.equal(isNameDerivedAdjective(w, index), false, w)
    const text = 'Пише по омедовия под.'
    assert.equal(outcome(run(text, 2, tagsFor(text, { омедовия: ['ADJ', 'омедов'], под: ['NOUN', 'под'] }), { index }).explained.words, 'омедовия'), 'search')
  })

  test('decisions 37, 38: English attributive material/quality words and informal nouns are plain', () => {
    const text = 'A young bronze dragon. The statue is made of bronze. Своя custom софтуер. Once as an alky, never as an annunaki.'
    const spec: Spec = {
      bronze: ['NOUN', 'bronze'], dragon: ['NOUN', 'dragon'], custom: ['NOUN', 'custom'], софтуер: ['NOUN', 'софтуер'],
      alky: ['NOUN', 'alky'], annunaki: ['NOUN', 'annunaki'],
    }
    const tags = tagsWithRanks(text, spec, { alky: 0, annunaki: 0 })
    const lexicon = lexiconOf([...OWNER_EXAMPLE_LEXICON_ROWS, lemmaRow('en', 'bronze', 2), lemmaRow('en', 'custom', 2), lemmaRow('en', 'dragon', 2)])
    const words = run(text, 'record-19', tags, { lexicon }).explained.words.filter((w) => ['bronze', 'custom', 'alky', 'annunaki'].includes(w.surface))
    assert.deepEqual(words.map((w) => `${w.surface}:${w.decision}:${w.rule}`), [
      'bronze:plain:adj-attributive', 'bronze:search:noun-df', 'custom:plain:adj-attributive', 'alky:plain:informal-word', 'annunaki:search:noun-oov',
    ])
  })

  test('decision 39: adjective attribute values tagged as nouns follow their usual class; „ly“ is a unit', () => {
    const lexicon = lexiconOf([
      ...OWNER_EXAMPLE_LEXICON_ROWS, formRow('bg', 'мъртъв', 'ADJ', 'мъртъв'), lemmaRow('bg', 'мъртъв', 9),
      formRow('bg', 'андроид', 'NOUN', 'андроид'), lemmaRow('bg', 'андроид', 9),
      formRow('bg', 'болен', 'ADJ', 'болен'), lemmaRow('bg', 'болен', 9),
    ])
    const explain = (text: string, attribute: boolean, spec: Spec) => explainText({
      text, tags: tagsFor(text, spec), index: INDEX, lexicon, selfId: idOf('record-19'), attribute,
    }).words
    assert.equal(explain('мъртъв', true, { мъртъв: ['NOUN', 'мъртъв'] })[0]?.decision, 'plain')
    assert.equal(explain('андроид', true, { андроид: ['NOUN', 'андроид'] })[0]?.decision, 'search') // a real noun stays
    assert.equal(explain('Излиза само болен.', false, { болен: ['NOUN', 'болен'] })[2]?.decision, 'search') // prose tag kept
    assert.equal(explain('Излиза само мъртъв.', false, { мъртъв: ['NOUN', 'мъртъв'] })[2]?.rule, 'status-word') // decision 45
    assert.equal(explain('1 kg / 100 ly', true, { ly: ['NOUN', 'ly'] }).find((w) => w.surface === 'ly')?.rule, 'unit-or-number-word')
  })

  test('decision 40: a sentence-initial PROPN that the entries write in lower case is decided by its usual class', () => {
    const lexicon = lexiconOf([
      ...OWNER_EXAMPLE_LEXICON_ROWS,
      formRow('bg', 'тернарна', 'ADJ', 'тернарен'), formRow('bg', 'бил', 'AUX', 'съм', { participle: true }),
      formRow('bg', 'бос', 'NOUN', 'бос'), lemmaRow('bg', 'бос', 1),
      formRow('bg', 'коридор', 'NOUN', 'коридор'), lemmaRow('bg', 'коридор', 9),
      formRow('bg', 'крол', 'PROPN', 'крол', { lowerSeen: false }),
    ])
    const text = 'Тернарна звездна система. Бил е активен. Бос от вълната. Коридор води натам. Крол идва. Видях Тернарна.'
    const tags = tagsFor(text, {
      Тернарна: ['PROPN', 'тернарна'], Бил: ['PROPN', 'бил'], Бос: ['PROPN', 'бос'], Коридор: ['PROPN', 'коридор'], Крол: ['PROPN', 'крол'],
    })
    const words = run(text, 'record-19', tags, { lexicon }).explained.words
    const got = (s: string, nth = 0) => words.filter((w) => w.surface === s)[nth]?.decision
    // Коридор: a noun with DF 9 (search); Крол: never written in lower case (a name); mid-sentence Тернарна unchanged.
    assert.deepEqual(
      [got('Тернарна'), got('Бил'), got('Бос'), got('Коридор'), got('Крол'), got('Тернарна', 1)],
      ['plain', 'plain', 'plain', 'search', 'search', 'search'],
    )
  })
})

describe('owner decisions round 8 (42–46)', () => {
  const lexicon8 = lexiconOf([
    ...OWNER_EXAMPLE_LEXICON_ROWS,
    // Lemma = the lower-cased surface in these tags (`nouns` below).
    ...['време', 'близост', 'момента', 'замяна', 'формата', 'края', 'път', 'име', 'син', 'зоната'].map((l) => lemmaRow('bg', l, 9)),
    ...['net', 'worth', 'power', 'emergency', 'grade', 'encryption', 'habitable', 'piercing', 'slashing', 'fire', 'life'].map((l) => lemmaRow('en', l, 5)),
    formRow('bg', 'мъртъв', 'ADJ', 'мъртъв'), formRow('bg', 'син', 'NOUN', 'син'),
    formRow('bg', 'лор', 'PROPN', 'лор', { lowerSeen: false }), formRow('bg', 'бележки', 'NOUN', 'бележка'),
  ])
  /** The listed words, else every letter word of 3+ letters tagged NOUN (lemma = lower case), else ADV. */
  const nouns = (text: string, extra: Spec = {}) => {
    const spec: Spec = { ...extra }
    for (const w of tokenizeField(text).words) if (!(w.surface in spec) && /^\p{L}{3,}$/u.test(w.surface)) spec[w.surface] = ['NOUN', w.surface.toLowerCase()]
    return tagsFor(text, spec)
  }
  const words8 = (text: string, spec: Spec = {}, attribute = false) =>
    explainText({ text, tags: nouns(text, spec), index: INDEX, lexicon: lexicon8, selfId: idOf('record-19'), attribute }).words
  const decisionOf = (words: readonly WordDecision[], surface: string, nth = 0) => {
    const w = words.filter((x) => x.surface === surface)[nth]
    return w ? `${w.decision}:${w.rule}` : 'missing'
  }

  test('decision 42: fixed expressions are plain; the same nouns elsewhere keep the noun rule', () => {
    const text = 'От време на време свети. Има го в близост до звезда. В момента спи. Към момента няма. Дава го в замяна на помощ. ' +
      'Иска нищо в замяна. Идва под формата на газ. Свети във формата на тор. В края на хода спира. Флагшип на път. Животно на име Мадра. ' +
      'Липсва време. Близост има. Краят на края. Пътят е дълъг път.'
    const words = words8(text)
    for (const [w, n] of [['време', 0], ['близост', 0], ['момента', 0], ['момента', 1], ['замяна', 0], ['замяна', 1], ['формата', 0], ['формата', 1], ['края', 0], ['път', 0], ['име', 0]] as const) {
      assert.equal(decisionOf(words, w, n), 'plain:compound-function-word', `${w} #${n}`)
    }
    assert.equal(decisionOf(words, 'време', 2), 'search:noun-df') // „Липсва време“
    assert.equal(decisionOf(words, 'Близост'), 'search:noun-df')
    assert.equal(decisionOf(words, 'края', 1), 'search:noun-df') // „Краят на края“ (no „в“ before it)
    assert.equal(decisionOf(words, 'път', 1), 'search:noun-df') // „дълъг път“
  })

  test('decision 43: a name the tagger calls a noun links at a sentence start when it is never lower case elsewhere', () => {
    const index = adHocIndex([{ id: 1, slug: 'character-60', name: 'Беднякът' }, { id: 2, slug: 'event-18', name: 'Засадата' }], (k) => ['NOUN', k], () => 7)
    const lexicon = (lowerSeen: boolean) => lexiconOf([...OWNER_EXAMPLE_LEXICON_ROWS, formRow('bg', 'беднякът', 'NOUN', 'бедняк', { lowerSeen }), lemmaRow('bg', 'бедняк', 6)])
    const text = 'Беднякът очаква фрегати.'
    const tags = tagsFor(text, { Беднякът: ['NOUN', 'бедняк'] })
    assert.equal(outcome(explainText({ text, tags, index, lexicon: lexicon(false), selfId: 2 }).words, 'Беднякът'), 'entry:character-60')
    assert.equal(outcome(explainText({ text, tags, index, lexicon: lexicon(true), selfId: 2 }).words, 'Беднякът'), 'search') // a common use seen
  })

  test('decisions 44/44a: the owner\'s English modifier nouns are plain in front of a noun; damage types are plain', () => {
    const text = 'Има net worth 800. Има emergency power off. Използва military grade encryption. В habitable зоната е. Нанася 3d4 piercing. ' +
      'Резистентност към slashing и fire. Can deploy a net of drones. Нанася fire damage. Има life support.'
    const words = words8(text, { military: ['ADJ', 'military'] })
    for (const w of ['net', 'emergency', 'grade', 'habitable']) assert.equal(decisionOf(words, w), 'plain:noun-modifier', w)
    assert.equal(decisionOf(words, 'piercing'), 'plain:damage-type')
    assert.equal(decisionOf(words, 'slashing'), 'plain:damage-type')
    assert.equal(decisionOf(words, 'worth'), 'search:noun-df') // the head noun keeps the noun rule
    assert.equal(decisionOf(words, 'fire'), 'search:noun-df') // „slashing и fire“: not in front of a noun
    assert.equal(decisionOf(words, 'net', 1), 'search:noun-df') // „a net of drones“
    // 44a: other nouns in front of a noun keep the noun rules („fire damage“, „life support“).
    assert.equal(decisionOf(words, 'fire', 1), 'search:noun-df')
    assert.equal(decisionOf(words, 'life'), 'search:noun-df')
  })

  test('decision 45: мъртъв is plain everywhere; the colour син is plain, the noun син (son) is not', () => {
    const body = words8('Изведнъж пада мъртъв. Той е син на водача. Лабиринт в син (научен) и лилав (културен) коридор.', { лилав: ['ADJ', 'лилав'] })
    assert.equal(decisionOf(body, 'мъртъв'), 'plain:status-word')
    assert.equal(decisionOf(body, 'син'), 'search:noun-df')
    assert.equal(decisionOf(body, 'син', 1), 'plain:adj')
    assert.equal(decisionOf(words8('син (научен), лилав (културен)', {}, true), 'син'), 'plain:adj')
    assert.equal(decisionOf(words8('син на Дорсиртис', {}, true), 'син'), 'search:noun-df')
  })

  test('decision 46: a capitalised sentence-start word in front of a lower-case noun is decided as a noun', () => {
    const words = words8('Лор бележки за страха. Видях Лор вчера.', { Лор: ['PROPN', 'лор'] })
    assert.equal(decisionOf(words, 'Лор'), 'plain:noun-low-df')
    assert.equal(decisionOf(words, 'Лор', 1), 'search:propn') // mid-sentence: still a proper noun
  })
})
