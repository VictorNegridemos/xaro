// Closed word lists of the linker (plan §3.5): word classes, not one-off exceptions. Keys are normalizeKey forms
// (lower-case, NFC, apostrophes unified). Pure.

const words = (s: string): ReadonlySet<string> => new Set(s.split(/\s+/u).filter(Boolean))

/**
 * Pronouns (bg/en personal, clitic, possessive, demonstrative, interrogative/relative, indefinite, and the
 * emphatic/definitive `сам` "alone, oneself", decision 27). Plain (decision 5).
 */
export const PRONOUNS: ReadonlySet<string> = words(`
  аз ти той тя то ние вие те мен мене теб тебе него нея нас вас тях ме го я ни ви ги ми му ѝ й им си се себе
  този тази това тези онзи онази онова онези кой коя кое кои който която което които чий чия чие чии чийто чиято
  чието чиито какъв каква какво какви какъвто каквато каквото каквито такъв такава такова такива
  мой моя моят мое моето мои моите твой твоя твоят твое твоето твои твоите негов неговия неговият негова неговата
  негово неговото негови неговите неин нейн нейния нейният нейна нейната нейно нейното нейни нейните наш нашия нашият
  наша нашата наше нашето наши нашите ваш вашия вашият ваша вашата ваше вашето ваши вашите техен техния техният
  тяхна тяхната тяхно тяхното техни техните свой своя своят свое своето свои своите
  някой някоя някое някои нещо никой никоя никое никои нищо всеки всяка всяко всички всичко всеки
  сам сама само сами самия самият самата самото самите
  i me my mine myself you your yours yourself yourselves he him his himself she her hers herself it its itself
  we us our ours ourselves they them their theirs themselves this that these those who whom whose which what
  someone something anyone anything everyone everything nothing nobody somebody anybody everybody
`)

/** Time and unit words: lemmas, inflected forms and abbreviations (decision 5; `time`, `light` decision 17④). */
export const TIME_UNITS: ReadonlySet<string> = words(`
  година години годината годините ден дни дена деня денят дните час часа часове часът часовете минута минути
  минутата минутите секунда секунди секундата секундите седмица седмици седмицата седмиците месец месеца месеци
  месецът месеците век века векове векът десетилетие десетилетия десетилетието метър метра метри метъра метрите
  километър километра километри километрите сантиметър сантиметра сантиметри милиметър милиметра милиметри фут
  фута фийт фийта миля мили милята килограм килограма килограми грам грама грамове литър литра литри процент
  процента проценти процентите градус градуса градуси км м кг см мм ч мин сек
  year years day days hour hours minute minutes second seconds sec week weeks month months decade decades century
  centuries ns ps ms s km m cm mm kg g t kt ton tons gton meter meters metre metres mile miles au percent times sv msv
  ly lyr
  time light
`)

/** Surfaces that are unit words only (their lemma also has an ordinary-noun sense): `пъти` (lemma `път` = road). */
export const UNIT_SURFACES: ReadonlySet<string> = words('пъти')

/** Unit words only directly after a number (`тон` also means "tone"). */
export const UNITS_AFTER_NUMBER: ReadonlySet<string> = words('тона тон тонове т')

/** Number words (decision 17④). */
export const NUMBER_WORDS: ReadonlySet<string> = words(`
  хиляда хиляди хилядите милион милиона милиони милионите милиард милиарда милиарди милиардите трилион трилиона
  трилиони thousand thousands hundred hundreds million millions billion billions trillion trillions
`)

/**
 * Status words (decision 27): on/off states of a system ("Propulsion system, Offline."), and the dead/alive states of
 * a being (decision 45: „пада мъртъв“, Status „мъртъв“). Adjectives by meaning that the taggers often call nouns or
 * proper nouns (a predicative adjective has no noun to agree with); plain like other adjectives (decision 15).
 */
export const STATUS_WORDS: ReadonlySet<string> = words(`
  online offline standby онлайн офлайн
  мъртъв мъртва мъртво мъртви жив жива живо живи dead alive deceased
`)

/**
 * General English nouns with no story reference of their own (decision 27: `Effect`; like `time`/`light` in
 * decision 17④). Matched on the key or the lemma; plain.
 */
export const GENERIC_NOUNS: ReadonlySet<string> = words(`
  effect effects thing things way ways kind kinds sort sorts lot lots
`)

/**
 * Cardinal number words (decision 32): with digits, NUMBER_WORDS and the unit words they make a "number/unit" name
 * such as „Три пъти“, which matches only when capitalised mid-sentence. In running text they are already plain
 * (tagged NUM).
 */
export const CARDINAL_WORDS: ReadonlySet<string> = words(`
  нула един една едно два две двама три трима четири четирима пет петима шест шестима седем осем девет десет
  единадесет дванадесет двадесет тридесет сто двеста триста
  zero one two three four five six seven eight nine ten eleven twelve twenty thirty hundred
`)

/**
 * Compound prepositions, conjunctions and fixed adverbial expressions (decisions 35, 42): fixed phrases whose noun
 * lost its own meaning („благодарение на“ = "thanks to", „по време на“ = "during", „от време на време“ = "from time to
 * time", „в момента“ = "currently", „на име“ = "named"). Every word of such a phrase is plain. Keys of consecutive
 * words; the longest phrase starting at a word wins. Not listed: „с помощта на“ — the owner's example keeps `помощта`
 * a search link (record-19 summary).
 */
export const COMPOUND_FUNCTION_PHRASES: ReadonlyArray<readonly string[]> = `
  благодарение на|вследствие на|в резултат на|в продължение на|по време на|по отношение на|в зависимост от|
  независимо от|с изключение на|в сравнение с|за сметка на|в случай на|по повод на|с оглед на|в рамките на|
  в качеството на|в името на|въпреки че|в случай че|
  от време на време|в близост до|в момента|към момента|в замяна на|в замяна|под формата на|във формата на|в края на|
  на път|на име|
  because of|instead of|in spite of|on behalf of|in front of|in terms of|by means of|in case of|thanks to
`.split('|').map((p) => p.trim().split(/\s+/u)).filter((p) => p.length > 1).sort((a, b) => b.length - a.length)

/**
 * D&D damage types that only name a kind of damage (decision 44: "3d4 piercing", "резистентност към slashing"): the
 * noun "damage" is left out, so they are modifiers by meaning. Plain. `fire`, `force`, `acid`, `cold`, `poison`,
 * `lightning` and `thunder` are ordinary nouns too and keep the noun rules.
 */
export const EN_DAMAGE_TYPES: ReadonlySet<string> = words(`
  bludgeoning piercing slashing necrotic radiant psychic
`)

/**
 * English nouns the owner named as modifiers (decision 44a, narrowing 44): plain only directly in front of another
 * noun („net worth“, „emergency power“, „military grade encryption“, „habitable зоната“); elsewhere the noun rules.
 */
export const EN_MODIFIER_NOUNS: ReadonlySet<string> = words(`
  net emergency military grade habitable
`)

/**
 * Bulgarian colour adjectives (decision 45). `син` is also the noun "son" („син на Ка-Еспи“), so the tagger calls the
 * colour a noun in a value such as Corridors „син (научен), лилав (културен)“. A colour word is decided as an
 * adjective in an attribute value unless the preposition `на` follows („син на Дорсиртис“ = son of), and in any field
 * when it is coordinated with another colour word („в син (научен) и лилав (културен) коридор“).
 */
export const BG_COLOUR_WORDS: ReadonlySet<string> = words(`
  син синя синьо сини бял бяла бяло бели черен черна черно черни червен червена червено червени зелен зелена зелено
  зелени жълт жълта жълто жълти сив сива сиво сиви лилав лилава лилаво лилави розов розова розово розови оранжев
  оранжева оранжево оранжеви кафяв кафява кафяво кафяви виолетов виолетова виолетово виолетови
`)

/**
 * English words that are adjectives in front of a noun although the English model, seeing them without their
 * sentence, calls them nouns (decision 37: „custom софтуер“, „young bronze dragon“): materials, colours and
 * quality words. Plain when a word follows on the same line; otherwise the noun rules apply („made of bronze“).
 */
export const EN_ATTRIBUTIVE_WORDS: ReadonlySet<string> = words(`
  custom standard basic premium prime deluxe mini micro
  bronze brass copper iron steel gold silver platinum titanium tin lead leather silk cotton wool plastic rubber
  wooden golden silken
  red blue green yellow black white grey gray brown orange purple pink violet crimson scarlet azure
`)

/**
 * Informal English nouns (decision 38: „once as an alky“): slang that the English model does not know, so the
 * out-of-vocabulary rule of decision 29 would take it for an invented name. Plain.
 */
export const EN_INFORMAL_WORDS: ReadonlySet<string> = words(`
  alky alkie alkies alkys druggie druggies junkie junkies wino winos boozer boozers stoner stoners
`)

/** Function words inside multi-word names: matched exactly only (plan §3.3 class 8). */
export const FUNCTION_WORDS: ReadonlySet<string> = words(`
  на в във от за с със и или до по при към под над през без между около
  the of and a an in on at to for de von van
`)

/** True when the key or the lemma is a time/unit word or a number word. */
export function isUnitOrNumberWord(key: string, lemma: string | null, afterNumber: boolean): boolean {
  if (TIME_UNITS.has(key) || NUMBER_WORDS.has(key) || UNIT_SURFACES.has(key)) return true
  if (lemma !== null && lemma !== '' && (TIME_UNITS.has(lemma) || NUMBER_WORDS.has(lemma))) return true
  return afterNumber && UNITS_AFTER_NUMBER.has(key)
}

/**
 * Cyrillic adjective derived from a name (plan §3.4 step 4): returns the base (`дамортски` → `даморт`), or null
 * when the key does not have the adjective suffix shape.
 */
const NAME_ADJECTIVE = /^(\p{Script=Cyrillic}{4,}?)[сшц]к(?:и|а|о|ия|ият|ата|ото|ите)$/u

/** Possessive adjective from a name (decision 36): `омедов`, `омедовия`, `омедова` → `омед` (suffix -ов/-ев). */
const NAME_POSSESSIVE = /^(\p{Script=Cyrillic}{4,}?)[ое]в(?:|а|о|и|ия|ият|ата|ото|ите)$/u

export function nameAdjectiveBase(key: string): string | null {
  return NAME_ADJECTIVE.exec(key)?.[1] ?? NAME_POSSESSIVE.exec(key)?.[1] ?? null
}

/** Decision 32: a number, number word, cardinal or unit word (the words of a "number/unit" name such as „Три пъти“). */
export function isNumericNameWord(key: string, lemma: string | null): boolean {
  return /^\p{N}+$/u.test(key) || CARDINAL_WORDS.has(key) || isUnitOrNumberWord(key, lemma, false)
}

/** Endings a Cyrillic name drops before an adjective suffix: `Даморти` → `даморт`, `Дисеанците` → `дисеан`. */
const NAME_ENDINGS = /(?:ците|ецът|ци|ец|ията|ия|ите|ът|ят|та|те|и|у|а|я|о|е|ъ|ю)$/u

/**
 * Stems from which a Cyrillic name forms adjectives (`Даморти` → `даморт` + `ски`; `Суребу` → `суреб`; `Ласут` →
 * `ласут`; `Дисеанците` → `дисеан`): the key and the lemma, each also without its final vowel / article / plural /
 * `-ец` ending. Stems shorter than 4 letters are left out.
 */
export function nameAdjectiveStems(key: string, lemma: string | null): string[] {
  const out = new Set<string>()
  for (const k of [key, lemma]) {
    if (!k || !/^\p{Script=Cyrillic}+$/u.test(k)) continue
    out.add(k)
    out.add(k.replace(NAME_ENDINGS, ''))
    out.add(k.replace(/[аеиоуъюя]+$/u, ''))
  }
  return [...out].filter((s) => s.length >= 4)
}

/** Equal, or one letter added, dropped or changed (`даморски` for `дамортски`); both at least 5 letters. */
export function nearlyEqual(a: string, b: string): boolean {
  if (a === b) return true
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false
  const [s, t] = a.length <= b.length ? [a, b] : [b, a]
  let i = 0
  while (i < s.length && s[i] === t[i]) i += 1
  if (s.length === t.length) return s.slice(i + 1) === t.slice(i + 1)
  return s.slice(i) === t.slice(i + 1)
}

/**
 * Word class for the Bulgarian definite article (decision 31): nouns take `-ът/-а`, `-ят/-я` (after a consonant or
 * `-й`), `-та` (feminine/plural in `-а/-я`, feminine in a consonant), `-то` (neuter), `-те` (plural in `-и/-е`);
 * adjectives and participles take `-ия/-ият` (masculine, a fleeting `е/ъ` dropped: `черен` → `черния`), `-я/-ят` after
 * `-и` (`търговски` → `търговския`), `-та`, `-то`, `-те`. `any` = both (the word class is unknown).
 */
export type BgArticleKind = 'noun' | 'adj' | 'any'

const BG_WORD = /^[а-яѝ]{3,}$/u
const BG_VOWEL = 'аеиоуъюяѝ'
const isBgConsonant = (c: string | undefined) => c !== undefined && /[а-я]/u.test(c) && !BG_VOWEL.includes(c)

/** The definite forms of an indefinite Bulgarian word `base` (lower-case key). */
export function bgArticleForms(base: string, kind: BgArticleKind): string[] {
  if (!BG_WORD.test(base)) return []
  const out: string[] = []
  const last = base.slice(-1)
  const noun = kind !== 'adj'
  const adj = kind !== 'noun'
  if (last === 'й') {
    if (noun) out.push(`${base.slice(0, -1)}я`, `${base.slice(0, -1)}ят`) // герой → героя, героят
  } else if (isBgConsonant(last)) {
    if (noun) out.push(`${base}ът`, `${base}а`, `${base}ят`, `${base}я`, `${base}та`) // съюзът, съюза, денят, нощта
    if (adj) {
      out.push(`${base}ия`, `${base}ият`) // разрушения, разрушеният
      const fleeting = /^(.*)[ъе]([^аеиоуъюяѝй])$/u.exec(base) // черен → черния, добър → добрия
      if (fleeting && isBgConsonant(fleeting[1]?.slice(-1))) out.push(`${fleeting[1]}${fleeting[2]}ия`, `${fleeting[1]}${fleeting[2]}ият`)
    }
  } else if (last === 'а' || last === 'я') {
    out.push(`${base}та`) // системата, бурята, сърцата, двата
  } else if (last === 'о' || last === 'у' || last === 'ю') {
    out.push(`${base}то`) // бялото, бюрото
  } else if (last === 'е') {
    out.push(`${base}то`, `${base}те`) // полето, мъжете
  } else if (last === 'и') {
    out.push(`${base}те`) // бурите, белите, станциите
    if (noun) out.push(`${base}то`) // таксито
    if (adj) out.push(`${base}я`, `${base}ят`) // търговския, търговският
  }
  return out
}

/** Candidate indefinite bases of a word: itself and the word minus each article ending (undoing `й` and `е/ъ` drops). */
function bgArticleBases(word: string): string[] {
  const out = new Set<string>([word])
  for (const ending of ['ът', 'ят', 'ия', 'ият', 'та', 'то', 'те', 'а', 'я']) {
    if (!word.endsWith(ending)) continue
    const stem = word.slice(0, -ending.length)
    out.add(stem)
    if (ending === 'я' || ending === 'ят') out.add(`${stem}й`)
    const fleeting = /^(.*[^аеиоуъюяѝ])([^аеиоуъюяѝй])$/u.exec(stem)
    if ((ending === 'ия' || ending === 'ият') && fleeting) out.add(`${fleeting[1]}е${fleeting[2]}`).add(`${fleeting[1]}ъ${fleeting[2]}`)
  }
  return [...out]
}

/**
 * Decision 31: two different Bulgarian word keys that are the same word with and without the definite article, or
 * with two article forms (`дара`/`дарът`). Only the article: `пътя` ≠ `пъти`, `бели` ≠ `бялото`, `ледена` ≠
 * `ледените`, `буря` ≠ `бури` (number, gender and stem changes never match).
 */
export function sameUpToBgArticle(a: string, b: string, kind: BgArticleKind): boolean {
  if (a === b || !BG_WORD.test(a) || !BG_WORD.test(b)) return false
  for (const base of new Set([...bgArticleBases(a), ...bgArticleBases(b)])) {
    if (!BG_WORD.test(base)) continue
    const forms = new Set([base, ...bgArticleForms(base, kind)])
    if (forms.has(a) && forms.has(b)) return true
  }
  return false
}
