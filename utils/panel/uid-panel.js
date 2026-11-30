import { resolveHeroHeadIcon } from '../gacha/analyze.js'

const RARITY_MIN = 0
const RARITY_MAX = 4

function toDate(input) {
  if (input == null || input === '') return null
  if (typeof input === 'number' || /^\d+$/.test(String(input).trim())) {
    const n = Number(input)
    if (!Number.isFinite(n) || n <= 0) return null
    const ms = n < 1e12 ? n * 1000 : n
    const date = new Date(ms)
    return Number.isNaN(date.getTime()) ? null : date
  }
  const date = new Date(input)
  return Number.isNaN(date.getTime()) ? null : date
}

/** 采集时间戳 / ISO 时间 → 上海时区 `YYYY-MM-DD HH:mm` */
export function formatPanelTime(input) {
  const date = toDate(input)
  if (!date) return ''
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const pick = (type) => parts.find((part) => part.type === type)?.value || ''
  const hour = pick('hour') === '24' ? '00' : pick('hour')
  return `${pick('year')}-${pick('month')}-${pick('day')} ${hour}:${pick('minute')}`
}

function heroOf(id, heroMap) {
  if (!heroMap || id == null) return null
  return heroMap[String(id)] || heroMap[id] || null
}

function rarityIndex(stars) {
  const n = Number(stars)
  if (!Number.isFinite(n)) return 0
  return Math.min(RARITY_MAX, Math.max(RARITY_MIN, Math.round(n) - 1))
}

function resolveWeapon(character, itemsByIndex) {
  const equipped = Array.isArray(character?.equipped) ? character.equipped : []
  const named = equipped.find((item) => item && String(item.name || '').trim())
  if (named) {
    return {
      name: String(named.name).trim(),
      stars: Number(named.stars) || 0,
    }
  }
  const slots = Array.isArray(character?.equip_slots) ? character.equip_slots : []
  for (const slot of slots) {
    const index = Number(slot)
    if (!index) continue
    const item = itemsByIndex.get(index)
    if (item?.name) {
      return { name: String(item.name).trim(), stars: Number(item.stars) || 0 }
    }
  }
  return null
}

function buildCharacter(character, heroMap, itemsByIndex) {
  const hero = heroOf(character?.id, heroMap)
  const stars = Number(character?.stars ?? hero?.rarityStars ?? 0) || 0
  const elementData = hero?.elementData && typeof hero.elementData === 'object' ? hero.elementData : null
  const weapon = resolveWeapon(character, itemsByIndex)
  const element = String(elementData?.name || hero?.element || '').trim()
  const profession = String(hero?.profession || '').trim()
  const level = Number(character?.level) || 0
  const name = String(character?.name || hero?.name || character?.id || '未知角色')
  return {
    id: character?.id,
    name,
    level,
    stars,
    isFive: stars >= 5,
    rarityIndex: rarityIndex(stars),
    hp: Number(character?.hp) || 0,
    element,
    elementColor: elementData?.elementColor || '',
    elementIcon: elementData?.petElem || '',
    profession,
    weapon: weapon?.name || '',
    weaponStars: weapon?.stars || 0,
    headIcon: resolveHeroHeadIcon(character?.id, heroMap),
    avatarIcon: hero?.avatarIcon || `tex_icon_hero_m_${character?.id}.png`,
  }
}

function pickFeatured(characters) {
  if (!characters.length) return null
  return [...characters].sort((a, b) =>
    b.level - a.level || b.stars - a.stars || String(a.name).localeCompare(String(b.name), 'zh'),
  )[0]
}

function joinParts(parts) {
  return parts.filter(Boolean).join(' · ')
}

/**
 * 把 UID 整包整理成角色面板模板数据。
 * @param {object} uidData loadUidData 的返回值
 * @param {{ heroMap?: object }} [options]
 */
export function buildUidPanel(uidData, options = {}) {
  const heroMap = options.heroMap || null
  const account = uidData?.account && typeof uidData.account === 'object' ? uidData.account : {}
  const items = Array.isArray(uidData?.items) ? uidData.items : []
  const itemsByIndex = new Map()
  for (const item of items) {
    if (item?.index == null) continue
    itemsByIndex.set(Number(item.index), item)
  }

  const characters = (Array.isArray(uidData?.characters) ? uidData.characters : [])
    .map((character) => buildCharacter(character, heroMap, itemsByIndex))
    .sort((a, b) => b.stars - a.stars || b.level - a.level || String(a.name).localeCompare(String(b.name), 'zh'))

  const featured = pickFeatured(characters)
  const fiveStarCount = characters.filter((character) => character.isFive).length
  const fourStarCount = characters.filter((character) => character.stars === 4).length
  const avgLevel = characters.length
    ? Math.round(characters.reduce((sum, character) => sum + character.level, 0) / characters.length)
    : 0
  const maxLevel = characters.reduce((max, character) => Math.max(max, character.level), 0)
  const nickname = String(account.nickname || uidData?.nickname || '').trim()
  const uid = String(account.uid || uidData?.uid || '').trim()
  const level = Number(account.level) || 0

  let pageTitle = nickname || '星临者'
  let pageSubtitle = '尚未收录角色'
  let highlightText = '发送「导入数据」采集后再看面板'
  if (featured) {
    pageTitle = featured.name
    pageSubtitle = joinParts([`Lv.${featured.level}`, featured.element, featured.profession])
    highlightText = featured.hp ? `生命 ${featured.hp}` : '已收录'
  }

  return {
    nickname,
    uid,
    level,
    updatedAt: formatPanelTime(uidData?.updated_at),
    lastLoginAt: formatPanelTime(account.last_login_ts),
    createdAt: formatPanelTime(account.created_ts),
    pageTitle,
    pageSubtitle,
    highlightText,
    featured,
    characters,
    hasCharacters: characters.length > 0,
    characterCount: characters.length,
    fiveStarCount,
    fourStarCount,
    avgLevel,
    maxLevel,
  }
}

/**
 * QQ 上绑定的 UID 列表。summaries 以 UID 为键，缺数据的号显示为尚未采集。
 * @param {{ qq?: string, uids?: string[], active?: number, readonly?: boolean, rulePrefix?: string }} info
 * @param {Record<string, object>} [summaries]
 */
export function buildUidList(info = {}, summaries = {}) {
  const uids = Array.isArray(info.uids) ? info.uids.map((uid) => String(uid).trim()).filter(Boolean) : []
  let active = Number.isInteger(info.active) ? info.active : 0
  if (!uids.length) active = -1
  else if (active < 0 || active >= uids.length) active = 0

  const accounts = uids.map((uid, index) => {
    const summary = summaries[uid] && typeof summaries[uid] === 'object' ? summaries[uid] : {}
    const hasData = !!summary.hasData
    const nickname = String(summary.nickname || '').trim()
    return {
      index: index + 1,
      uid,
      active: index === active,
      hasData,
      nickname: hasData ? (nickname || `UID ${uid}`) : '尚未采集',
      level: hasData ? (Number(summary.level) || 0) : 0,
      characterCount: hasData ? (Number(summary.characterCount) || 0) : 0,
      fiveStarCount: hasData ? (Number(summary.fiveStarCount) || 0) : 0,
      updatedAt: hasData ? (summary.updatedAt || '') : '',
      headIcon: hasData ? (summary.headIcon || '') : '',
      featuredName: hasData ? (summary.featuredName || '') : '',
    }
  })

  const current = accounts.find((account) => account.active) || null
  const rulePrefix = info.rulePrefix || '~'
  const readonly = !!info.readonly

  return {
    qq: String(info.qq || ''),
    count: accounts.length,
    readonly,
    current,
    accounts,
    pageTitle: current ? current.nickname : '还没有绑定',
    pageSubtitle: current
      ? `序号 ${current.index} · UID ${current.uid}`
      : '采集后会自动出现在这里',
    highlightText: current?.hasData
      ? `冒险等级 Lv.${current.level} · ${current.characterCount} 位角色`
      : '这个 UID 还没有游戏数据',
    hint: readonly
      ? '正在查看对方的绑定账号'
      : `发送「${rulePrefix}uid 序号」切换当前账号`,
    commands: [
      { cmd: `${rulePrefix}面板`, label: '角色面板' },
      { cmd: `${rulePrefix}抽卡记录`, label: '抽卡分析' },
    ],
  }
}
