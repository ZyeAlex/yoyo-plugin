// utils/panel/character-gear.js
const EQUIP_SLOT_COUNT = 5

function emptySlot(extra = {}) {
  return {
    empty: true,
    itemId: '',
    name: '',
    stars: 0,
    level: 0,
    icon: '',
    typeName: '',
    ...extra,
  }
}

function asId(value) {
  if (value == null || value === '') return ''
  return String(value)
}

function pickStars(inline, wikiStars) {
  const n = Number(inline)
  if (Number.isFinite(n) && n > 0) return n
  const w = Number(wikiStars)
  return Number.isFinite(w) && w > 0 ? w : 0
}

export function enrichSpirit(raw, spiritMap = {}) {
  if (!raw || typeof raw !== 'object') return emptySlot({ typeName: '灵子' })
  const itemId = asId(raw.item_id ?? raw.id)
  const wiki = spiritMap?.[itemId] || spiritMap?.[Number(itemId)] || null
  const name = String(raw.name || wiki?.name || itemId || '').trim()
  const icon = String(wiki?.portraitIcon || wiki?.image2 || wiki?.image || '').trim()
  return {
    empty: false,
    itemId,
    name: name || itemId,
    stars: pickStars(raw.stars, wiki?.rarityStars ?? wiki?.rarity),
    level: Number(raw.level) || 0,
    icon,
    typeName: '灵子',
  }
}

export function enrichEquipment(raw, accessoryList = []) {
  if (!raw || typeof raw !== 'object') return emptySlot()
  const itemId = asId(raw.item_id ?? raw.id)
  const list = Array.isArray(accessoryList) ? accessoryList : Object.values(accessoryList || {})
  const wiki = list.find((row) => asId(row?.id) === itemId) || null
  const name = String(raw.name || wiki?.name || itemId || '').trim()
  const icon = String(wiki?.image || '').trim()
  return {
    empty: false,
    itemId,
    name: name || itemId,
    stars: pickStars(raw.stars, wiki?.rarity),
    level: Number(raw.level) || 0,
    icon,
    typeName: String(wiki?.typeName || '').trim(),
    setId: asId(raw.set_id ?? wiki?.suitId ?? ''),
  }
}

/**
 * @param {object} character
 * @param {{ spirits?: object, accessories?: array|object }} [maps]
 */
export function buildCharacterGear(character, maps = {}) {
  const spirit = enrichSpirit(character?.item ?? null, maps.spirits || {})
  const rawEquip = Array.isArray(character?.equipment) ? character.equipment : []
  const equipment = []
  for (let i = 0; i < EQUIP_SLOT_COUNT; i++) {
    const row = rawEquip[i]
    equipment.push(row ? enrichEquipment(row, maps.accessories || []) : emptySlot())
  }
  return { spirit, equipment }
}