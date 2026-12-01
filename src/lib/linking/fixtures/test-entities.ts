// Test fixture: a subset of the public entries' names and aliases (as on the live site), for linker tests.
// Ids are fixture ids. Used only by tests.
import { toLexicon } from '../codec'
import { buildNameIndex, type NameIndexOptions } from '../name-index'
import type { EntityTextTagRow, Lexicon, LexiconRow, NameIndex, NameSourceEntity } from '../types'
import { predictedNameTags } from './predicted'

let nextId = 1
const e = (slug: string, name: string, aliases: string[] = []): NameSourceEntity => ({ id: nextId++, slug, name, aliases })

export const TEST_ENTITIES: readonly NameSourceEntity[] = [
  e('record-19', 'Посланието на машините'),
  e('character-36', 'Л‘Амалах', ['Мал', 'тзел момичето', 'детето', 'момиченцето', 'Машините под планетата']),
  e('location-51', 'Бездната'),
  e('other', 'К‘саро', ["X'aro", 'Гласът', 'Ксаро', 'X’aro', 'K’саро', 'кубът']),
  e('faction-7', 'Сонмри', ['Света']),
  e('record-15', 'Класовите префикси на Венор', ['Ал', 'Ка', 'Ву', 'Та']),
  e('character-102', 'Ка-Рекаду'),
  e('44', 'Року 44', ['Року 43', 'Року 44.1', 'Року']),
  e('technology-4', 'Дамортски ускорител', ['ускорителите на дамортите', 'ускорителя']),
  e('faction-10', 'Даморти', ['дамортите', 'боговете на знанието']),
  e('location-9', 'Дамортия', ['галактическата империя Дамортия']),
  e('faction-37', 'Ласут'),
  e('faction-34', 'Амат корпорацията', ['Амат']),
  e('location-7', 'Лантанелна Електрическа Централа', ['ЛЕЦ', 'ЛЕЦ-овете', 'централата']),
  e('location-22', 'Грон', ['селището Грон']),
  e('item', 'Тор', ['торове', 'пръстени']),
  e('thrusters', 'Thrusters', ['Propulsion', 'тръстери']),
  e('fusion-drive', 'Fusion drive', ['Propulsion']),
  e('rail-cannon', 'Rail cannon', ['Weapons']),
  e('inertia-wave-emitter', 'Inertia wave emitter', ['Weapons']),
  e('warp', 'Warp', ['FTL', 'Третично задвижване', 'warp системата']),
  e('ereshkigal', 'Ereshkigal'),
  e('character-63', 'Конникът', ['Ereshkigal']),
  e('0172', 'Система 0172', ['0172']),
  e('fates', 'Трите съдби', ['3-те']),
  e('location-39', 'Ог'),
  e('technology', 'Коднинг', ['kodning', 'коднинга', 'коднингът']),
  e('faction-23', 'Дисеанците', ['дисеанци', 'нея']),
  e('character-7', 'Алаби'),
  e('character-29', 'Вандър'),
  e('character-27', 'Калдър'),
  e('olkor', 'Olkor', ['Олкор']),
  e('gin', 'Гин‘Срак'),
  e('ipag', 'Ипаг‘ Тангол'),
  e('las-32-croc', 'LAS-32 ‘croc’', ['croc']),
  e('1', '1-ва ЛЕЦ'),
  // Verification round 1 (F2): an ordinary adjective that begins a multi-word name, a distinctive -ец/-ци name.
  e('faction-20', 'Търговският съюз'),
  e('creature-27', 'Кралицата'),
  e('faction-13', 'Суребу'),
]

export const idOf = (slug: string): number => {
  const found = TEST_ENTITIES.find((x) => x.slug === slug)
  if (!found) throw new Error(`no fixture entity ${slug}`)
  return found.id
}

export const lexiconOf = (rows: readonly LexiconRow[]): Lexicon => toLexicon(rows)

/** Index with predicted name tags (sanity lists), membership method unless options say otherwise. */
export function testIndex(lexicon: Lexicon, options: NameIndexOptions = {}, tags?: EntityTextTagRow[]): NameIndex {
  return buildNameIndex({ entities: TEST_ENTITIES, tags: tags ?? predictedNameTags(TEST_ENTITIES), lexicon }, {
    method: { bg: 'membership', en: 'membership' }, ...options,
  })
}
