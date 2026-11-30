import { stripHtml, parseRarityStars, rarityClass } from '../parser.js'
import { lookupProfession } from '../lookup.js'

const BASE_KEYS = [
  { key: '基础攻击', label: '基础攻击' },
  { key: '基础生命', label: '基础生命' },
  { key: '基础防御', label: '基础防御' },
  { key: '基础物理防御', label: '物理防御' },
  { key: '基础魔法防御', label: '魔法防御' },
]

function buildSpiritAttrs(params = {}) {
  const list = []
  const seen = new Set()

  for (const { key, label } of BASE_KEYS) {
    const lv1 = String(params[key] || '').trim()
    const lvMax = String(params[`100${key}`] || params[`80${key}`] || '').trim()
    if (!lv1 && !lvMax) continue
    seen.add(label)
    list.push({
      name: label,
      lv1,
      lv100: String(params[`100${key}`] || '').trim(),
      lv80: String(params[`80${key}`] || '').trim(),
      max: lvMax,
    })
  }

  const subName = String(params['属性'] || '').trim()
  if (subName && !seen.has(subName)) {
    const lv1 = String(params['属性值'] || params[subName] || '').trim()
    const lvMax = String(params['100属性值'] || params[`100${subName}`] || params[`80${subName}`] || '').trim()
    if (lv1 || lvMax) {
      list.push({
        name: subName,
        lv1,
        lv100: String(params['100属性值'] || params[`100${subName}`] || '').trim(),
        lv80: String(params[`80${subName}`] || '').trim(),
        max: lvMax,
      })
    }
  }

  return list
}

export function normalizeSpirit(params, smwMeta = {}) {
  const id = params.id || smwMeta.id
  const stars = parseRarityStars(params['稀有度'] || smwMeta.meta?.['稀有度'])
  const professionName = params['职业'] || smwMeta.meta?.['职业'] || ''

  return {
    id: id != null ? String(id) : '',
    page: smwMeta.page,
    name: params['名称'] || smwMeta.name,
    rarity: params['稀有度'] || '',
    rarityStars: stars,
    rarityClass: rarityClass(stars),
    profession: professionName,
    professionData: lookupProfession(professionName),
    attribute: params['属性'] || smwMeta.meta?.['属性'] || '',
    image: params['图片'] || smwMeta.meta?.['图片'] || '',
    image2: params['图片2'] || '',
    version: params['实装版本'] || '',
    attrs: buildSpiritAttrs(params),
    desc: stripHtml(params['描述'] || ''),
    skillName: String(params['技能'] || '').trim(),
    skillDesc: stripHtml(params['技能描述'] || ''),
    maxSkillDesc: stripHtml(params['满星技能描述'] || ''),
    relatedHero: params['相关角色'] || '',
    portraitIcon: params['图片2'] || params['图片'] || smwMeta.meta?.['图片2'] || smwMeta.meta?.['图片'] || '',
  }
}

export { buildSpiritAttrs }
