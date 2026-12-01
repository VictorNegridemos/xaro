// Labelled evaluation set (docs/word-linking/03-plan.md §7, verbatim, plus the items of owner decisions 21–30). Used by `npm run linking:eval` (read-only)
// and by unit tests. `sentence` is an exact substring of a field of the entry `view` (decorative quotes and
// ellipses of the plan's tables are not part of the strings). `word` is located case-sensitively on word-token
// boundaries: the first word-token sequence of the sentence whose surfaces equal the tokens of `word`.
// A multi-word `word` must be one linked span.

export type EvalLabel = 'plain' | 'search' | `entry:${string}`

export interface EvalItem {
  id: string
  lang: 'bg' | 'en'
  /** Slug of the entry being viewed. */
  view: string
  sentence: string
  word: string
  /** null = reported, not scored (`маглев`, decision 17⑥: follows the tagger). */
  label: EvalLabel | null
}

type Row = [view: string, sentence: string, words: ReadonlyArray<[word: string, label: EvalLabel | null]>]

const BG: ReadonlyArray<Row> = [
  ['record-19', 'Съобщението, което Ка-Рекаду превежда с помощта на Року 44.1.', [
    ['Ка-Рекаду', 'entry:character-102'], ['което', 'plain'], ['превежда', 'plain'], ['помощта', 'search'],
    ['Року 44.1', 'entry:44'],
  ]],
  ['character-82', 'Има ласутски имплант, който подсилва ефекта на стероидите.', [
    ['ласутски', 'search'], ['имплант', 'search'], ['подсилва', 'plain'], ['ефекта', 'search'], ['стероидите', 'plain'],
  ]],
  ['character-82', 'Кожата му е аматска и регенерира.', [
    ['Кожата', 'search'], ['аматска', 'search'], ['регенерира', 'plain'],
  ]],
  ['character-82', 'Носи бели очила и яке на секции с ярко жълти копчета.', [
    ['бели', 'plain'], ['очила', 'search'], ['яке', 'plain'], ['жълти', 'plain'], ['копчета', 'plain'],
  ]],
  ['creature-5', 'Алаби е чувал истории за растения в гората около 1-ва ЛЕЦ, които се движат и се хранят с едри бозайници.', [
    ['Алаби', 'entry:character-7'], ['чувал', 'plain'], ['истории', 'search'], ['гората', 'search'],
    ['1-ва ЛЕЦ', 'entry:1'], ['бозайници', 'search'], // the exact entry name wins (owner decision 21)
  ]],
  ['creature-5', 'Може да има оцелели, прикрити в подземни структури.', [
    ['оцелели', 'plain'], ['прикрити', 'plain'], ['подземни', 'plain'], ['структури', 'search'],
  ]],
  ['creature-5', 'Според К‘саро част от планетата има завишена маса', [
    ['К‘саро', 'entry:other'], ['планетата', 'search'], ['завишена', 'plain'], ['маса', 'search'],
  ]],
  ['0172', 'Има две жълти звезди, 12 скалисти планети и 3 газови гиганта.', [
    ['две', 'plain'], ['звезди', 'search'], ['скалисти', 'plain'], ['гиганта', 'search'],
  ]],
  ['location-42', 'На 7 светлинни години екипажът намира дамортски ускорител в ненаселена система с червен свръхгигант с диаметър 2 милиарда километра', [
    ['години', 'plain'], ['екипажът', 'search'], ['намира', 'plain'], ['дамортски ускорител', 'entry:technology-4'],
    ['свръхгигант', 'search'], ['диаметър', 'plain'], ['километра', 'plain'],
  ]],
  ['location-42', 'и изпечени планети около него', [
    ['изпечени', 'plain'],
  ]],
  ['location-42', 'Олкор дава координатите му.', [
    ['Олкор', 'entry:olkor'], ['координатите', 'search'],
  ]],
  ['character-18', 'Той приветства цивилизацията от името на галактическата империя Дамортия', [
    ['приветства', 'plain'], ['цивилизацията', 'search'], ['името', 'search'],
    ['галактическата империя Дамортия', 'entry:location-9'],
  ]],
  ['character-18', 'Той казва, че дамортите са само една от фракциите в галактиката', [
    ['дамортите', 'entry:faction-10'], ['фракциите', 'search'], ['галактиката', 'search'],
  ]],
  ['character-30', 'Вандър я излъгва, че под земята има съкровища, хваща я в капан', [
    ['Вандър', 'entry:character-29'], ['излъгва', 'plain'], ['съкровища', 'plain'], ['капан', 'search'],
  ]],
  ['technology-14', 'Жителите на Ог все още не са успели да създадат пилона.', [
    ['Ог', 'entry:location-39'], ['успели', 'plain'],
  ]],
  ['location-49', 'мръсните тайни на някой Ка или Ал могат да те издигнат много.', [
    ['тайни', 'search'], ['Ка', 'entry:record-15'], ['Ал', 'entry:record-15'],
  ]],
  ['location-49', 'Бездомните Та живеят около изпускащите топлина тръби.', [
    ['Та', 'entry:record-15'], ['Бездомните', 'plain'], ['топлина', 'search'], ['тръби', 'search'],
  ]],
  ['character-80', 'За да прекоси 3100 километра, се е крила по маглев станциите под ледниците в продължение на дни.', [
    ['крила', 'plain'], ['станциите', 'search'], ['ледниците', 'plain'], ['дни', 'plain'], ['маглев', null],
  ]],
  ['core', 'Резервът от коднинг на К‘саро е нисък.', [
    ['Резервът', 'search'], ['коднинг', 'entry:technology'], ['нисък', 'plain'],
  ]],
  ['yaraslav', 'Гласът на К‘саро съобщава', [
    ['Гласът', 'search'], ['съобщава', 'plain'],
  ]],
  ['character-27', 'Калдър е един от боговете близнаци, създатели на света, и носи студа.', [
    ['Калдър', 'plain'], ['боговете', 'search'], ['близнаци', 'search'], ['света', 'search'],
    ['студа', 'plain'], // verb look-alike: one verb use anywhere is enough (owner decision 22)
  ]],
  ['character-33', 'Като малка се удавя, сърцето й спира и не диша.', [
    ['сърцето', 'search'], ['удавя', 'plain'],
  ]],
  ['faction-23', 'После тя и зоната около нея стават перфектно черни', [
    ['тя', 'plain'], ['зоната', 'search'], ['нея', 'plain'],
  ]],
  ['olkor', 'Пита ги какво мислят за дамортите и дисеанците', [
    ['дисеанците', 'entry:faction-23'],
  ]],
  ['thrusters', 'Тръстерите са активни след зареждане на коднинг и имат dial от 0 до 99/100%.', [
    ['Тръстерите', 'plain'], ['активни', 'plain'],
  ]],
  // Owner decisions round 5 (after verification round 1).
  ['core', 'ще регенерира сам за около час', [['сам', 'plain']]], // decision 27
  ['location-26', 'Мал е направила безопасни места', [['Мал', 'entry:character-36']]], // decision 28 (sentence start)
  ['1', 'Има три пътя за влизане', [['три', 'plain'], ['пътя', 'search']]], // decision 26: not „Три пъти“
  ['faction-25', 'чисто бели сърца', [['бели', 'plain'], ['сърца', 'search']]], // decision 26: not „Бялото сърце“
  ['faction-13', 'По времето преди търговския съюз суребците са били изследователи.', [['търговския съюз', 'entry:faction-20']]], // decision 31
  ['item-12', 'край разрушения ускорител', [['разрушения ускорител', 'entry:technology-4']]], // decision 31
  ['1', 'излъчва 1 частица димезий', [['частица', 'search']]], // decision 30
  ['faction-31', 'Самоубиец от Мидга извършва атентат.', [['Самоубиец', 'plain']]], // decision 30
  ['item-6', 'търговски кораб от съюза Суребу', [['търговски', 'plain']]], // F2: ordinary adjective
  ['character-83', 'аматьорска еротична', [['аматьорска', 'plain']]], // F2: not derived from Амат
  ['rug-of-smothering', 'В енкаунтъра има 10 Rug of smothering.', [['има', 'plain']]], // F1: lower-case PROPN
  ['rug-of-smothering', 'както и резистентност към', [['както', 'plain']]], // F1
  ['creature-4', 'pecora cervidae (модифициран)', [['модифициран', 'plain']]], // F1
  // Round 7 (owner decisions 32–40).
  ['character-38', 'пръстите му са поне три пъти по-дълги', [['три', 'plain'], ['пъти', 'plain']]], // 32
  ['creature-24', 'скок до три пъти скоростта', [['три', 'plain'], ['пъти', 'plain']]], // 32
  ['faction-21', 'дали може да направи статуя на Три пъти мигни', [['Три пъти мигни', 'entry:triple-blink']]], // 32 (mid-sentence)
  ['item-16', 'Храбрия се оплаква, че не са евтини.', [['Храбрия', 'entry:character-43']]], // 33
  ['event-12', 'Храбрия възлага на героите', [['Храбрия', 'entry:character-43']]], // 33
  ['creature-21', 'Конникът', [['Конникът', 'entry:character-63']]], // 34 (attribute rider)
  ['character-10', 'Бунтовниците', [['Бунтовниците', 'entry:faction-8']]], // 34 (attribute affiliation)
  ['technology-9', 'Прототипът е създаден благодарение на странен артефакт', [['благодарение', 'plain'], ['артефакт', 'search']]], // 35
  ['item-22', 'Ерешкигал пише с него по омедовия под', [['омедовия', 'search']]], // 36
  ['character-38', 'мъртъв', [['мъртъв', 'plain']]], // 39 (attribute status)
  ['location-46', 'Тернарна звездна система', [['Тернарна', 'plain']]], // 40
  ['character-84', 'Бил е много активен в политически форуми', [['Бил', 'plain']]], // 40
  ['item-4', 'Докинг точките са затворени', [['Докинг', 'plain']]], // 40
  ['demon-lord-of-rats', 'Бос от последната вълна', [['Бос', 'plain']]], // 40
  // Round 8 (owner decisions 42–46).
  ['olkor', 'като от време на време едно от тях светва', [['време', 'plain']]], // 42
  ['location-46', 'и в близост до скалиста планета', [['близост', 'plain']]], // 42
  ['other', 'В момента е на 0.2% от капацитета си', [['момента', 'plain']]], // 42
  ['character-36', 'Помага на героите в замяна на това', [['замяна', 'plain']]], // 42
  ['other-3', 'димезият идва под формата на случайни елементи', [['формата', 'plain']]], // 42
  ['record-12', 'разбират едва в края на науката', [['края', 'plain']]], // 42
  ['event-18', 'с флагшип на път', [['път', 'plain']]], // 42
  ['character-52', 'животно на име Мадра', [['име', 'plain']]], // 42
  ['event-18', 'Беднякът очаква 11 фрегати', [['Беднякът', 'entry:character-60']]], // 43
  ['technology-12', 'Беднякът иска да я контролира', [['Беднякът', 'entry:character-60']]], // 43
  ['character-89', 'Изведнъж пада мъртъв', [['мъртъв', 'plain']]], // 45 (body)
  ['location-33', 'излиза само мъртъв', [['мъртъв', 'plain']]], // 45 (body)
  ['location-13', 'син (научен), лилав (културен)', [['син', 'plain']]], // 45 (attribute corridors)
  ['character-97', 'Ка-Фрино е син на Ка-Еспи', [['син', 'search']]], // 45 (the noun "son" keeps the noun rule)
  ['record-10', 'Лор бележки за страха', [['Лор', 'plain']]], // 46
]

const EN: ReadonlyArray<Row> = [
  ['thrusters', 'Thrusters can be active for up to 12 billion years (0.000000008% energy per year) before energy reserves are depleted.', [
    ['Thrusters', 'plain'], ['active', 'plain'], ['billion', 'plain'], ['years', 'plain'], ['energy', 'search'],
    ['reserves', 'search'], ['depleted', 'plain'],
  ]],
  ['thrusters', 'Activation of the system takes 1 ns.', [
    ['Activation', 'search'], ['system', 'search'], ['takes', 'plain'], ['ns', 'plain'],
  ]],
  ['thrusters', 'Evasive and tactical maneuvers are done automatically unless specifically ordered not to.', [
    ['Evasive', 'plain'], ['tactical', 'plain'], ['maneuvers', 'plain'], ['automatically', 'plain'], ['ordered', 'plain'],
  ]],
  ['thrusters', 'Automation reaction time is 12 ps.', [
    ['Automation', 'plain'], ['reaction', 'plain'], ['time', 'plain'],
  ]],
  ['rail-cannon', "X'aro is equipped with 2 rail cannons positioned on each side of the ship.", [
    ["X'aro", 'entry:other'], ['equipped', 'plain'], ['rail cannons', 'plain'], ['side', 'plain'], ['ship', 'search'],
  ]],
  ['inertia-wave-emitter', 'Effective range is 1 light second (300 000 km).', [
    ['Effective', 'plain'], ['range', 'search'], ['light', 'plain'], ['second', 'plain'], ['km', 'plain'],
  ]],
  ['inertia-wave-emitter', 'Wave travels at ~C. Effect radius is 1000 km.', [
    ['Wave', 'search'], ['travels', 'plain'], ['C', 'plain'], ['Effect', 'plain'], ['radius', 'search'], // Effect: decision 27
  ]],
  ['fusion-drive', 'Propulsion system, Offline.', [
    ['Propulsion', 'plain'], ['Offline', 'plain'],
  ]],
  ['warp-drone-matrix', 'The drones can detect waves and matter at light speed and then travel back to the ship at ftl speeds alerting it to incoming objects allowing FTL evasion.', [
    ['drones', 'plain'], ['matter', 'plain'], ['speed', 'search'], ['travel', 'plain'], ['FTL', 'entry:warp'],
    ['objects', 'plain'],
  ]],
  ['ereshkigal', 'Ereshkigal is the queen of the Other world and leader of the annunaki.', [
    ['Ereshkigal', 'plain'], ['queen', 'plain'], ['leader', 'plain'], ['annunaki', 'search'], // annunaki: decision 29
  ]],
  ['strong-cat', 'The cat is strong. Mari thinks so', [
    ['cat', 'plain'], ['strong', 'plain'], ['Mari', 'search'],
  ]],
  ['ir-htelekmari', 'Privileged crew.', [
    ['crew', 'search'], ['Privileged', 'plain'],
  ]],
  ['ir-htelekmari', 'Expertise: Infiltration and Intelligence Gathering.', [
    ['Expertise', 'search'],
  ]],
  ['thrusters', 'и имат dial от 0 до 99/100%.', [
    ['dial', 'plain'], // decision 27
  ]],
  // Decision 25: English words inside Bulgarian text follow the English rules (adjectives, prepositions plain).
  ['character-80', 'със sleight of hand', [['of', 'plain']]],
  ['event-27', 'young bronze dragon', [['young', 'plain']]],
  ['faction', 'red dragon wyrmling', [['red', 'plain']]],
  ['creature-13', 'force (interdimensional) демидж', [['interdimensional', 'plain']]],
  ['warp', 'FTL system, Online.', [['Online', 'plain']]], // decision 27
  ['character-80', 'своя custom софтуер', [['custom', 'plain']]], // 37
  ['event-27', 'young bronze dragon', [['bronze', 'plain']]], // 37
  ['olkor', 'once as an alky', [['alky', 'plain']]], // 38
  ['technology-8', '1 kg / 100 ly', [['ly', 'plain']]], // 39 (unit)
  // Decision 44: English nouns in front of another noun are modifiers; damage types are plain.
  ['character-102', 'Ка-Рекаду има net worth 800 милиона', [['net', 'plain']]],
  ['technology-7', 'достатъчна за emergency power за life support', [['emergency', 'plain']]],
  ['character-80', 'с military grade encryption', [['grade', 'plain']]],
  ['9012', 'Третата е в habitable зоната', [['habitable', 'plain']]],
  ['pulse-rifle', 'Нанася 3d4 piercing', [['piercing', 'plain']]],
  ['rug-of-smothering', 'резистентност към slashing, bludgeoning', [['slashing', 'plain']]],
  ['warp-drone-matrix', 'The ship can deploy a net of 100', [['net', 'search']]], // not in front of a noun
  ['item-23', 'Един ден life support системата спира', [['life', 'search']]], // 44a: not one of the owner's words
  ['item-28', 'въпреки че разполага с warp система', [['warp', 'search']]], // 44a
]

function expand(lang: 'bg' | 'en', rows: ReadonlyArray<Row>): EvalItem[] {
  const items: EvalItem[] = []
  for (const [view, sentence, words] of rows) {
    for (const [word, label] of words) {
      items.push({ id: `${lang}-${items.length + 1}`, lang, view, sentence, word, label })
    }
  }
  return items
}

export const EVAL_SET: readonly EvalItem[] = [...expand('bg', BG), ...expand('en', EN)]
