import { stripHtml, parseRarityStars, rarityClass } from '../parser.js'

const QUALITY_NAMES = ['新手', '进阶', '精良', '史诗', '传奇']
const QUALITY_BONUSES = [6000, 7000, 8000, 9000, 10000]

/**
 * 复刻 biligame Module:AccessoryCN3.qualityValue：
 * value = floor(raw * (10000 + qualityBonus) * (adapted ? 11000 : 10000) / 1e8)
 * ratio=true 时 floor(value / 10) / 10 → "X.X%"
 */
export function computeAccessoryQualityValue(raw, qualityIndex, adapted = false, isPercent = false) {
  const r = Number(raw)
  if (!Number.isFinite(r) || r <= 0) return ''
  const qBonus = QUALITY_BONUSES[Math.min(QUALITY_BONUSES.length - 1, Math.max(0, qualityIndex))] ?? 10000
  const profBonus = adapted ? 11000 : 10000
  const val = Math.floor((r * (10000 + qBonus) * profBonus) / 100000000)
  if (isPercent) {
    return `${(Math.floor(val / 10) / 10).toFixed(1)}%`
  }
  return String(val)
}

/**
 * 按强化等级插值计算主属性当前值（+0 → raw0, +maxEnhance → rawMax）
 */
export function computeAccessoryLevelValue(attr, level = 0, qualityIndex = null, maxEnhance = 15, adapted = false) {
  if (!attr) return ''
  const raw0 = Number(attr.raw0)
  const rawMax = Number(attr.rawMax)
  const maxLv = Math.max(1, Number(maxEnhance) || 15)
  const lv = Math.min(maxLv, Math.max(0, Number(level) || 0))
  if (Number.isFinite(raw0) && raw0 > 0 && Number.isFinite(rawMax) && rawMax >= raw0) {
    const rawAtLv = raw0 + ((rawMax - raw0) * lv) / maxLv
    const qIdx = qualityIndex == null ? QUALITY_BONUSES.length - 1 : qualityIndex
    return computeAccessoryQualityValue(rawAtLv, qIdx, adapted, !!attr.isPercent)
  }
  if (lv <= 0 && attr.base) return String(attr.base)
  if (lv >= maxLv && attr.max) return String(attr.max)
  return String(attr.base || attr.value || '')
}

function parseAttrRange(raw) {
  const parts = String(raw || '').split(',').map(s => s.trim()).filter(Boolean)
  if (parts.length >= 2) {
    const max = parts[parts.length - 1]
    return { base: parts[0], max, text: `${parts[0]}/${max}` }
  }
  if (parts.length === 1) {
    return { base: parts[0], max: parts[0], text: parts[0] }
  }
  return { base: '', max: '', text: '' }
}

function cleanAttrName(name = '') {
  return String(name || '').trim().replace(/%$/, '')
}

function parseMainAttrs(params, stars, adapted) {
  const qualityCount = stars >= 5 ? 5 : 4
  const topQualityIdx = qualityCount - 1
  const attrs = []
  for (let i = 1; i <= 2; i++) {
    const rawName = params[`主属性${i}`]
    if (!rawName) continue
    const raw0 = Number(params[`主属性${i}原值0`])
    const rawMax = Number(params[`主属性${i}原值满级`])
    const isPercent = String(params[`主属性${i}百分比`] || '0').trim() === '1'
      || String(rawName).endsWith('%')
      || String(params[`主属性${i}初始`] || '').includes('%')

    let base = String(params[`主属性${i}初始`] || '').trim()
    let max = String(params[`主属性${i}满级`] || '').trim()
    if (!base && !max && params[`主属性${i}值`]) {
      const legacy = parseAttrRange(params[`主属性${i}值`])
      base = legacy.base
      max = legacy.max
    }
    if (!base && Number.isFinite(raw0) && raw0 > 0) {
      base = computeAccessoryQualityValue(raw0, topQualityIdx, adapted, isPercent)
    }
    if (!max && Number.isFinite(rawMax) && rawMax > 0) {
      max = computeAccessoryQualityValue(rawMax, topQualityIdx, adapted, isPercent)
    }

    const qualities = (Number.isFinite(raw0) && raw0 > 0 && Number.isFinite(rawMax) && rawMax > 0)
      ? Array.from({ length: qualityCount }, (_, q) => ({
          quality: q + 1,
          label: QUALITY_NAMES[q],
          base: computeAccessoryQualityValue(raw0, q, adapted, isPercent),
          max: computeAccessoryQualityValue(rawMax, q, adapted, isPercent),
        }))
      : []

    const text = base && max && base !== max ? `+${base} / +${max}` : (base ? `+${base}` : '')
    attrs.push({
      name: cleanAttrName(rawName),
      rawName: String(rawName).trim(),
      value: text,
      base,
      max,
      raw0: Number.isFinite(raw0) && raw0 > 0 ? raw0 : 0,
      rawMax: Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 0,
      isPercent,
      qualities,
    })
  }
  return attrs
}

function parseFixedSubAttrs(params, rarityClassId = 0) {
  const attrs = []
  for (let i = 1; i <= 4; i++) {
    const name = params[`固定副属性${i}名`]
    const val = params[`固定副属性${i}数值`]
    if (name && val) {
      attrs.push({ name: String(name).trim(), value: stripHtml(val), enhanceLevel: 0, enhanceLabel: '' })
    }
  }
  if (attrs.length) return attrs

  const slotCount = Math.max(0, Number(rarityClassId) + 1)
  for (let i = 1; i <= slotCount; i++) {
    const name = params[`副属性${i}`]
    if (!name) continue
    attrs.push({
      name,
      value: params[`副属性${i}值`] || '',
      enhanceLevel: i > 1 ? (i - 1) * 3 : 0,
      enhanceLabel: i > 1 ? `(+${(i - 1) * 3})` : '',
    })
  }
  return attrs
}

function parseStarEntries(params) {
  const entries = []
  for (let star = 0; star <= 6; star++) {
    const name = params[`词条${star}名`]
    const desc = params[`词条${star}数值`]
    if (!name && !desc) continue
    entries.push({
      star,
      name: String(name || '').trim(),
      level: Number(params[`词条${star}等级`]) || 1,
      desc: stripHtml(desc || ''),
    })
  }
  return entries
}

const TYPE_MAP = {
  武器: 1,
  上装: 2,
  下装: 3,
  耳环: 4,
  戒指: 5,
}

export function normalizeAccessory(params, smwMeta = {}) {
  const id = params.id || smwMeta.id
  const stars = parseRarityStars(params['稀有度'] || smwMeta.meta?.['稀有度'])
  const classId = rarityClass(stars)
  const typeName = params['类型'] || smwMeta.meta?.['类型'] || ''
  const adaptedProfId = Number(params['适配职业id'] || 0) || 0
  const adapted = adaptedProfId !== 0
  const maxEnhance = Number(params['最高强化'] || 15) || 15

  return {
    id: id != null ? String(id) : '',
    page: smwMeta.page,
    name: params['名称'] || smwMeta.name,
    typeName,
    type: TYPE_MAP[typeName] || 0,
    rarity: stars,
    rarityClass: classId,
    rarityText: params['稀有度'] || '',
    image: params['图片'] || smwMeta.meta?.['图片'] || '',
    desc: stripHtml(params['描述'] || smwMeta.meta?.['描述'] || ''),
    source: params['获取方式'] || '',
    version: params['实装版本'] || '',
    maxEnhance,
    adaptedProfession: String(params['适配职业'] || '').trim(),
    adaptedProfId,
    suitId: Number(params['套装id'] || 0) || 0,
    suitName: params['套装'] || smwMeta.meta?.['套装'] || '',
    suitEffect2: stripHtml(params['套装2件'] || ''),
    suitEffect4: stripHtml(params['套装4件'] || ''),
    mainAttrs: parseMainAttrs(params, stars, adapted),
    subAttrs: parseFixedSubAttrs(params, classId),
    starEntries: parseStarEntries(params),
  }
}
