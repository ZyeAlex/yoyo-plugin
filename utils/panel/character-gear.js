import {
  computeAccessoryLevelValue,
  computeAccessoryQualityValue,
} from '../../api/wiki/normalize/accessory.js'
import { isMissingDisplayName } from './display-name.js'

/**
 * 蓝色星原角色 5 装备槽位规范（配合首格灵子构成 3 列 × 2 行六宫格）：
 * 1=武器, 2=上装, 3=下装, 4=耳环, 5=戒指
 */
export const EQUIP_SLOTS_SPEC = [
  { slotIndex: 1, type: 1, slotLabel: '武器', slotEn: 'WEAPON' },
  { slotIndex: 2, type: 2, slotLabel: '上装', slotEn: 'TOP' },
  { slotIndex: 3, type: 3, slotLabel: '下装', slotEn: 'BOTTOM' },
  { slotIndex: 4, type: 4, slotLabel: '耳环', slotEn: 'EARRING' },
  { slotIndex: 5, type: 5, slotLabel: '戒指', slotEn: 'RING' },
]

export const EQUIP_SLOT_COUNT = EQUIP_SLOTS_SPEC.length

const QUALITY_NAME_BY_STARS = {
  1: '新手',
  2: '进阶',
  3: '精良',
  4: '史诗',
  5: '传奇',
}

function asId(val) {
  if (val == null || val === '') return ''
  return String(val)
}

function starsToRarityClass(stars) {
  const n = Number(stars) || 0
  if (n <= 0) return 0
  return Math.min(4, Math.max(0, n - 1))
}

function findAccessory(itemId, accessoryList) {
  if (!itemId) return null
  if (Array.isArray(accessoryList)) {
    return accessoryList.find((row) => String(row?.id) === itemId) || null
  }
  if (accessoryList && typeof accessoryList === 'object') {
    return accessoryList[itemId] || null
  }
  return null
}

function formatNumberOrPercent(num, isPercent) {
  if (!Number.isFinite(num)) return ''
  if (isPercent) return `${num.toFixed(1)}%`
  return String(Math.round(num))
}

function interpolateLinear(minStr, maxStr, curLv, maxLv) {
  const sMin = String(minStr ?? '').trim()
  const sMax = String(maxStr ?? '').trim()
  if (!sMin && !sMax) return ''
  if (!sMax || sMin === sMax) return sMin || sMax

  const isPercent = sMin.endsWith('%') || sMax.endsWith('%')
  const nMin = Number(sMin.replace(/%/g, ''))
  const nMax = Number(sMax.replace(/%/g, ''))
  if (!Number.isFinite(nMin) || !Number.isFinite(nMax) || maxLv <= 1) {
    return `${sMin} ~ ${sMax}`
  }
  const clamped = Math.min(maxLv, Math.max(1, curLv))
  const val = nMin + ((nMax - nMin) * (clamped - 1)) / (maxLv - 1)
  return formatNumberOrPercent(val, isPercent)
}

function formatSignedValue(v) {
  const s = String(v ?? '').trim()
  if (!s) return ''
  if (s.startsWith('+') || s.startsWith('-')) return s
  return `+${s}`
}

function shortStatLabel(name) {
  return String(name || '')
    .replace(/^基础/, '')
    .replace(/属性伤害增幅$/, '伤加成')
    .replace(/属性伤害$/, '伤')
    .replace(/能量回复增幅$/, '充能效率')
}

function computeSpiritAttrs(spirit, raw) {
  if (Array.isArray(raw?.main_attrs)) return observedAttributes(raw.main_attrs)
  const attrs = Array.isArray(spirit?.attrs) ? spirit.attrs : []
  const rawLv = Number(raw?.level ?? raw?.lv)
  const hasLevel = Number.isFinite(rawLv) && rawLv > 0

  return attrs
    .filter((a) => a?.name)
    .slice(0, 4)
    .map((a, idx) => {
      const lv1 = String(a.lv1 || '').trim()
      const max = String(a.max || a.lv100 || a.lv80 || '').trim()
      let value = ''
      if (hasLevel) {
        const cap = a.lv100 ? 100 : 80
        value = formatSignedValue(interpolateLinear(lv1, max, rawLv, cap))
      } else if (lv1 && max && lv1 !== max) {
        value = `+${lv1} ~ ${max}`
      } else {
        value = formatSignedValue(lv1 || max)
      }
      return {
        name: shortStatLabel(a.name),
        fullName: a.name,
        value,
        isSpecial: idx === 3,
      }
    })
    .filter((a) => a.value)
}

function computeAccessoryMainAttrs(accessory, raw, stars) {
  if (Array.isArray(raw?.main_attrs)) return observedAttributes(raw.main_attrs)
  const mainAttrs = Array.isArray(accessory?.mainAttrs) ? accessory.mainAttrs : []
  if (!mainAttrs.length) return []

  const maxEnhance = Number(accessory?.maxEnhance) || 15
  const rawLv = raw?.level ?? raw?.enhance_level ?? raw?.strengthen_level
  const hasLevel = rawLv !== undefined && rawLv !== null && rawLv !== '' && Number.isFinite(Number(rawLv))
  const curLv = hasLevel ? Math.max(0, Math.min(maxEnhance, Number(rawLv))) : null
  const qIndex = Number.isFinite(Number(raw?.quality))
    ? Math.max(0, Math.min(4, Number(raw.quality)))
    : stars > 0
      ? Math.max(0, Math.min(4, stars - 1))
      : Number.isFinite(Number(accessory?.rarityClass))
        ? Math.max(0, Math.min(4, Number(accessory.rarityClass)))
        : 4
  const adapted = Boolean(raw?.adapted)

  return mainAttrs.slice(0, 2).map((m) => {
    const raw0 = Number(m.raw0)
    const rawMax = Number(m.rawMax)
    const isPercent = Boolean(m.isPercent)
    let value = ''

    if (Number.isFinite(raw0) && raw0 > 0 && Number.isFinite(rawMax) && rawMax > 0) {
      if (curLv !== null) {
        const v = computeAccessoryLevelValue(m, curLv, qIndex, maxEnhance, adapted)
        value = formatSignedValue(v)
      } else {
        const v0 = computeAccessoryQualityValue(raw0, qIndex, adapted, isPercent)
        const vMax = computeAccessoryQualityValue(rawMax, qIndex, adapted, isPercent)
        value = v0 === vMax ? formatSignedValue(v0) : `+${v0} ~ ${vMax}`
      }
    } else {
      const b = String(m.base || '').trim()
      const mx = String(m.max || '').trim()
      if (curLv !== null && b && mx) {
        value = formatSignedValue(interpolateLinear(b, mx, curLv + 1, maxEnhance + 1))
      } else if (b && mx && b !== mx) {
        value = `+${b} ~ ${mx}`
      } else {
        value = formatSignedValue(b || mx)
      }
    }

    return {
      name: shortStatLabel(m.name),
      fullName: m.name,
      value,
    }
  }).filter((m) => m.name && m.value)
}

function observedAttributes(rows) {
  return rows.filter((row) => row?.name && row?.value != null).map((row) => ({
    name: shortStatLabel(row.name),
    fullName: row.name,
    value: formatSignedValue(row.display ?? (row.is_percent ? `${Number(row.value).toFixed(1)}%` : String(row.value))),
    source: row.source,
  }))
}

function normalizeRawSubAttrs(raw, accessory) {
  if (Array.isArray(raw?.sub_attrs) && raw.sub_attrs.every((row) => row?.attr_id != null)) {
    return observedAttributes(raw.sub_attrs)
  }
  const fromRaw = raw?.sub_attrs || raw?.subAttrs || raw?.affixes || raw?.props
  if (Array.isArray(fromRaw) && fromRaw.length) {
    return fromRaw
      .map((row) => {
        if (!row || typeof row !== 'object') return null
        const name = String(row.name || row.attr || row.label || '').trim()
        const val = String(row.value ?? row.val ?? '').trim()
        if (!name) return null
        return { name: shortStatLabel(name), value: formatSignedValue(val) }
      })
      .filter(Boolean)
      .slice(0, 4)
  }

  const fixed = Array.isArray(accessory?.fixedSubAttrs)
    ? accessory.fixedSubAttrs
    : Array.isArray(accessory?.subAttrs)
      ? accessory.subAttrs
      : []
  if (fixed.length) {
    return fixed
      .filter((f) => f && f.name && f.name !== '-' && f.value != null && f.value !== '' && f.value !== '-')
      .slice(0, 4)
      .map((f) => ({
        name: shortStatLabel(f.name),
        value: formatSignedValue(f.value),
      }))
  }

  return []
}

function emptySlot(extra = {}) {
  return {
    empty: true,
    id: '',
    name: '',
    stars: 0,
    rarityClass: 0,
    level: null,
    hasLevel: false,
    maxLevel: 15,
    affix: null,
    icon: '',
    cardImage: '',
    typeName: '',
    slotLabel: '',
    slotEn: '',
    setId: '',
    suitName: '',
    suitEffect2: '',
    suitEffect4: '',
    profession: '',
    professionIcon: '',
    mainAttrs: [],
    subAttrs: [],
    skillName: '',
    skillDesc: '',
    ...extra,
  }
}

export function enrichSpirit(raw, spiritMap = {}) {
  const base = emptySlot({ kind: 'spirit', slotLabel: '灵子', slotEn: 'SPIRIT', maxLevel: 100 })
  if (!raw || typeof raw !== 'object') return base
  const id = asId(raw.item_id ?? raw.id)
  if (!id) return base
  const spirit = spiritMap[id] || null
  const stars = Number(raw.stars) || Number(spirit?.rarityStars) || 0
  const rawLv = Number(raw.level ?? raw.lv)
  const hasLevel = Number.isFinite(rawLv) && rawLv > 0
  const rawAffix = Number(raw.affix ?? raw.refine ?? raw.rank)
  const affix = Number.isFinite(rawAffix) && rawAffix > 0 ? rawAffix : 1

  return {
    ...base,
    empty: false,
    id,
    // data.json v2：不读采集 name，只用 item_id 查本地图鉴
    name: !isMissingDisplayName(spirit?.name, id) ? String(spirit.name).trim() : `灵子#${id}`,
    stars,
    rarityClass: Number.isFinite(Number(spirit?.rarityClass))
      ? Number(spirit.rarityClass)
      : starsToRarityClass(stars),
    level: hasLevel ? rawLv : null,
    hasLevel,
    affix,
    icon: spirit?.image2 || spirit?.image || spirit?.portraitIcon || '',
    cardImage: spirit?.image || spirit?.image2 || '',
    typeName: spirit?.profession || '灵子',
    profession: spirit?.profession || '',
    professionIcon: spirit?.professionData?.icon?.[0] || '',
    mainAttrs: Array.isArray(raw.main_attrs) ? observedAttributes(raw.main_attrs) : spirit ? computeSpiritAttrs(spirit, raw) : [],
    skillName: String(spirit?.skillName || '').trim(),
    skillDesc: String(spirit?.skillDesc || '').replace(/\s+/g, ' ').trim(),
  }
}

export function enrichEquipment(raw, accessoryList = [], spiritMap = {}, slotSpec = null) {
  const fallbackLabel = slotSpec?.slotLabel || '装备'
  const fallbackEn = slotSpec?.slotEn || 'GEAR'
  const base = emptySlot({
    kind: 'equip',
    slotLabel: fallbackLabel,
    slotEn: fallbackEn,
    typeName: fallbackLabel,
    maxLevel: 15,
  })
  if (!raw || typeof raw !== 'object') return base
  const id = asId(raw.item_id ?? raw.id)
  if (!id) return base

  const accessory = findAccessory(id, accessoryList)
  const spirit = !accessory ? spiritMap[id] || null : null
  const wiki = accessory || spirit
  const stars =
    Number(raw.stars) ||
    Number(wiki?.rarityStars) ||
    (Number.isFinite(Number(wiki?.rarity)) ? Number(wiki.rarity) : 0)
  const rawLv = raw?.level ?? raw?.enhance_level ?? raw?.strengthen_level
  const hasLevel = rawLv !== undefined && rawLv !== null && rawLv !== '' && Number.isFinite(Number(rawLv))
  const level = hasLevel ? Number(rawLv) : null
  const maxLevel = Number(accessory?.maxEnhance) || 15

  const icon = accessory?.image || spirit?.image2 || spirit?.image || ''
  const typeName = accessory?.typeName || (spirit ? '灵子' : fallbackLabel)
  const mainAttrs = Array.isArray(raw.main_attrs) ? observedAttributes(raw.main_attrs) : accessory
    ? computeAccessoryMainAttrs(accessory, raw, stars)
    : spirit
      ? computeSpiritAttrs(spirit, raw).slice(0, 2)
      : []
  const subAttrs = Array.isArray(raw.sub_attrs) && raw.sub_attrs.every((row) => row?.attr_id != null)
    ? observedAttributes(raw.sub_attrs) : accessory
    ? normalizeRawSubAttrs(raw, accessory)
    : spirit
      ? computeSpiritAttrs(spirit, raw).slice(2, 4)
      : []

  return {
    ...base,
    empty: false,
    id,
    // data.json v2：不读采集 name，只用 item_id 查本地图鉴
    name: !isMissingDisplayName(wiki?.name, id) ? String(wiki.name).trim() : `装备#${id}`,
    stars,
    rarityClass: Number.isFinite(Number(wiki?.rarityClass))
      ? Number(wiki.rarityClass)
      : starsToRarityClass(stars),
    level,
    hasLevel,
    maxLevel,
    icon,
    typeName,
    slotLabel: slotSpec?.slotLabel || accessory?.typeName || typeName || '装备',
    slotEn: slotSpec?.slotEn || 'GEAR',
    setId: asId(raw.set_id ?? (accessory?.suitId || '')),
    suitName: String(accessory?.suitName || '').trim(),
    suitEffect2: String(accessory?.suitEffect2 || '').trim(),
    suitEffect4: String(accessory?.suitEffect4 || '').trim(),
    adaptedProfessions: String(accessory?.professions || '').trim(),
    mainAttrs,
    subAttrs,
  }
}

/** 灵子：新 item → 旧 equipped[0] */
export function resolveSpiritRaw(character) {
  if (character?.item != null && typeof character.item === 'object') return character.item
  const equipped = Array.isArray(character?.equipped) ? character.equipped : []
  const first = equipped.find((row) => row && typeof row === 'object')
  return first || null
}

/**
 * 装备槽原始列表：
 * 1) characters[].equipment
 * 2) 顶层 equipment 按 equipped_on === instance_id
 * 3) 旧 equip_slots → items[index]
 */
export function resolveEquipmentRaws(character, maps = {}) {
  const direct = Array.isArray(character?.equipment)
    ? character.equipment.filter((row) => row && typeof row === 'object')
    : []
  if (direct.length) return direct

  const allEquipment = Array.isArray(maps.allEquipment) ? maps.allEquipment : []
  const instanceId = character?.instance_id
  if (instanceId != null && allEquipment.length) {
    const want = String(instanceId)
    const worn = allEquipment.filter((row) => row && String(row.equipped_on) === want)
    if (worn.length) return worn
  }

  const slots = Array.isArray(character?.equip_slots) ? character.equip_slots : []
  if (!slots.length) return []
  const itemsByIndex = maps.itemsByIndex instanceof Map ? maps.itemsByIndex : new Map()
  const spiritMap = maps.spirits || {}
  const accessoryList = maps.accessories || []
  return slots.map((slot) => {
    const index = Number(slot)
    if (!index) return null
    const candidate = itemsByIndex.get(index) || null
    if (!candidate) return null
    const cid = asId(candidate.item_id ?? candidate.id)
    // 旧版采集器 equip_slots 的 index 属于装备包，不能把 5 位灵子 ID 误塞进装备槽
    if (findAccessory(cid, accessoryList)) return candidate
    if (spiritMap[cid] || (Number(cid) > 0 && Number(cid) < 100000)) return null
    return candidate
  })
}

/**
 * 将装备按 5 槽（武器 / 上装 / 下装 / 耳环 / 戒指）对号入座：
 * - type 1..5 对应槽 0..4
 * - 其余未知类型按原槽位或剩余空位补齐
 */
function placeEquipmentIntoFiveSlots(rawList, accessoryList, spiritMap) {
  const placed = new Array(EQUIP_SLOT_COUNT).fill(null)
  const leftovers = []

  for (let i = 0; i < rawList.length; i++) {
    const raw = rawList[i]
    if (!raw || typeof raw !== 'object') continue
    const acc = findAccessory(asId(raw.item_id ?? raw.id), accessoryList)
    const typeNum = Number(acc?.type) || 0

    if (typeNum >= 1 && typeNum <= 5) {
      // 已知类型只能进入对应槽，重复戒指等旧数据不能占用其他类型的空槽。
      if (!placed[typeNum - 1]) placed[typeNum - 1] = raw
      continue
    }
    leftovers.push({ raw, origIdx: i })
  }

  for (const item of leftovers) {
    if (item.origIdx < EQUIP_SLOT_COUNT && !placed[item.origIdx]) {
      placed[item.origIdx] = item.raw
      continue
    }
    const freeIdx = placed.findIndex((x) => x === null)
    if (freeIdx !== -1) placed[freeIdx] = item.raw
  }

  return EQUIP_SLOTS_SPEC.map((spec, idx) =>
    placed[idx]
      ? enrichEquipment(placed[idx], accessoryList, spiritMap, spec)
      : emptySlot({
          kind: 'equip',
          slotLabel: spec.slotLabel,
          slotEn: spec.slotEn,
          typeName: spec.slotLabel,
        }),
  )
}

export function summarizeActiveSuits(equipment = []) {
  const map = new Map()
  for (const eq of equipment) {
    if (!eq || eq.empty || !eq.suitName) continue
    const prev = map.get(eq.suitName) || {
      name: eq.suitName,
      count: 0,
      effect2: eq.suitEffect2 || '',
      effect4: eq.suitEffect4 || '',
    }
    prev.count += 1
    if (!prev.effect2 && eq.suitEffect2) prev.effect2 = eq.suitEffect2
    if (!prev.effect4 && eq.suitEffect4) prev.effect4 = eq.suitEffect4
    map.set(eq.suitName, prev)
  }
  return [...map.values()]
    .filter((s) => s.count >= 2)
    .sort((a, b) => b.count - a.count)
    .map((s) => ({
      ...s,
      active2: s.count >= 2,
      active4: s.count >= 4,
    }))
}

/**
 * @param {object} character
 * @param {{ spirits?: object, accessories?: array|object, itemsByIndex?: Map, allEquipment?: array }} [maps]
 */
export function buildCharacterGear(character, maps = {}) {
  const spiritMap = maps.spirits || {}
  const accessoryList = maps.accessories || []
  const spirit = enrichSpirit(resolveSpiritRaw(character), spiritMap)
  const rawEquip = resolveEquipmentRaws(character, maps)
  const equipment = placeEquipmentIntoFiveSlots(rawEquip, accessoryList, spiritMap)
  const suits = summarizeActiveSuits(equipment)
  return { spirit, equipment, suits }
}
