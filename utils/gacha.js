import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const UI_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'resources', 'UI')

function uiFileExists(name) {
  if (!name) return false
  try {
    return fs.existsSync(path.join(UI_DIR, name))
  } catch {
    return false
  }
}

/**
 * 角色 / 灵子卡池定义
 * category 映射来源：yoyo-gate mappings.json
 * item_type: 1=角色，9=灵子
 */
export const CHARACTER_POOLS = {
  1: {
    category: 1,
    key: 'limited',
    name: '限定角色池',
    alias: '弦定观测',
    maxPity: 90,
    luckyMax: 30,
    goodMax: 45,
    midMax: 69,
    isLimited: true,
    kind: 'character',
  },
  9: {
    category: 9,
    key: 'standard',
    name: '常驻角色池',
    alias: '角色常驻',
    maxPity: 90,
    luckyMax: 30,
    goodMax: 45,
    midMax: 69,
    isLimited: false,
    kind: 'character',
  },
  8: {
    category: 8,
    key: 'beginner',
    name: '新手池',
    alias: '新手观测',
    maxPity: 30,
    luckyMax: 15,
    goodMax: 15,
    midMax: 24,
    isLimited: false,
    kind: 'character',
  },
}

export const SPIRIT_POOLS = {
  2: {
    category: 2,
    key: 'spirit_limited',
    name: '限定灵子池',
    alias: '羁点观测',
    maxPity: 80,
    luckyMax: 25,
    goodMax: 40,
    midMax: 60,
    isLimited: true,
    kind: 'spirit',
  },
  10: {
    category: 10,
    key: 'spirit_standard',
    name: '常驻灵子池',
    alias: '灵子常驻',
    maxPity: 80,
    luckyMax: 25,
    goodMax: 40,
    midMax: 60,
    isLimited: false,
    kind: 'spirit',
  },
}

/** 展示顺序：限定角色池 -> 常驻角色池 -> 新手池 */
export const CHARACTER_POOL_ORDER = [1, 9, 8]
/** 展示顺序：限定灵子池 -> 常驻灵子池（放在角色池下方） */
export const SPIRIT_POOL_ORDER = [2, 10]

const ITEM_TYPE_CHARACTER = 1
const ITEM_TYPE_SPIRIT = 9

/** UID 整包数据：data/yoyo-plugin/data/uid/<uid>/data.json */
export function getUidDataDir(yunzaiPath, uid) {
  return path.join(yunzaiPath, 'data/yoyo-plugin/data/uid', sanitizeUid(uid))
}

export function getUidDataPath(yunzaiPath, uid) {
  return path.join(getUidDataDir(yunzaiPath, uid), 'data.json')
}

function sanitizeUid(uid) {
  const cleaned = String(uid ?? '').trim()
  if (!/^\d{1,20}$/.test(cleaned)) {
    throw new Error(`无效的 UID：${cleaned || '(空)'}`)
  }
  return cleaned
}

function normalizeGachaList(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter(item => item && typeof item === 'object' && item.record_id != null)
    .map(item => ({
      record_id: String(item.record_id),
      pool_id: Number(item.pool_id ?? 0),
      pool_name: String(item.pool_name ?? ''),
      category: Number(item.category ?? 0),
      category_name: String(item.category_name ?? ''),
      item_id: Number(item.item_id ?? 0),
      item_type: Number(item.item_type ?? 0),
      item_name: String(item.item_name ?? '未知'),
      rarity_raw: Number(item.rarity_raw ?? 0),
      stars: Number(item.stars ?? 0),
      reward_index: Number(item.reward_index ?? 0),
      gacha_time_raw: Number(item.gacha_time_raw ?? 0),
      time: String(item.time ?? ''),
      verified: Boolean(item.verified),
    }))
}

function normalizeAccount(account, fallbackUid = '') {
  const src = account && typeof account === 'object' ? account : {}
  const playerId = String(src.player_id ?? fallbackUid ?? '').trim()
  return {
    player_id: /^\d+$/.test(playerId) ? Number(playerId) : playerId,
    nickname: String(src.nickname ?? '').trim(),
    level: Number(src.level ?? 0),
    created_ts: Number(src.created_ts ?? 0),
    last_login_ts: Number(src.last_login_ts ?? 0),
  }
}

function compareRecordId(a, b) {
  const sa = String(a ?? '')
  const sb = String(b ?? '')
  const bothDigits = /^\d+$/.test(sa) && /^\d+$/.test(sb)
  if (bothDigits && sa.length !== sb.length) {
    return sa.length - sb.length
  }
  if (sa < sb) return -1
  if (sa > sb) return 1
  return 0
}

export function getRecordUniqueKey(record) {
  return `${String(record.record_id)}_${Number(record.reward_index ?? 0)}`
}

export function sortRecordsAsc(records) {
  return [...records].sort((a, b) => {
    const timeDiff = Number(a.gacha_time_raw ?? 0) - Number(b.gacha_time_raw ?? 0)
    if (timeDiff !== 0) return timeDiff
    const idDiff = compareRecordId(a.record_id, b.record_id)
    if (idDiff !== 0) return idDiff
    return Number(a.reward_index ?? 0) - Number(b.reward_index ?? 0)
  })
}

/** 解析导出工具的 yoyo-data 整包（account + characters + items + gacha） */
export function parseYoyoData(rawInput) {
  let parsed = rawInput
  if (typeof rawInput === 'string') {
    const cleaned = rawInput.replace(/^\uFEFF/, '').trim()
    try {
      parsed = JSON.parse(cleaned)
    } catch {
      throw new Error('JSON 文件格式错误，无法解析账号数据')
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('账号数据格式无效：顶层必须为对象')
  }

  if (parsed.format !== 'yoyo-data') {
    throw new Error(`不支持的数据格式：${parsed.format || '(空)'}（仅支持 yoyo-data）`)
  }

  if (!Array.isArray(parsed.gacha)) {
    throw new Error('账号数据缺少 gacha 数组')
  }

  const account = normalizeAccount(parsed.account)
  const uid = String(account.player_id ?? '').trim()
  if (!uid) {
    throw new Error('账号数据缺少 account.player_id')
  }

  return {
    format: 'yoyo-data',
    schema_version: Number(parsed.schema_version ?? 1),
    resource_version: String(parsed.resource_version ?? ''),
    account,
    characters: Array.isArray(parsed.characters) ? parsed.characters : [],
    items: Array.isArray(parsed.items) ? parsed.items : [],
    gacha: normalizeGachaList(parsed.gacha),
    uid,
    nickname: account.nickname,
  }
}

/** @deprecated 使用 parseYoyoData */
export function parseGachaPayload(rawInput) {
  return parseYoyoData(rawInput)
}

export function mergeGachaRecords(existingRecords = [], incomingRecords = []) {
  const map = new Map()
  for (const rec of existingRecords) {
    if (!rec || rec.record_id == null) continue
    map.set(getRecordUniqueKey(rec), rec)
  }

  let addedCount = 0
  for (const rec of incomingRecords) {
    if (!rec || rec.record_id == null) continue
    const key = getRecordUniqueKey(rec)
    if (!map.has(key)) {
      map.set(key, rec)
      addedCount++
    } else {
      const prev = map.get(key)
      if (!prev.verified && rec.verified) {
        map.set(key, rec)
      }
    }
  }

  const gacha = sortRecordsAsc(Array.from(map.values()))
  return {
    gacha,
    records: gacha,
    addedCount,
    totalCount: gacha.length,
  }
}

export function loadUidData(uid, yunzaiPath) {
  const safeUid = sanitizeUid(uid)
  const filePath = getUidDataPath(yunzaiPath, safeUid)
  if (!fs.existsSync(filePath)) return null
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    const account = normalizeAccount(parsed.account, safeUid)
    return {
      format: 'yoyo-data',
      schema_version: Number(parsed.schema_version ?? 1),
      resource_version: String(parsed.resource_version ?? ''),
      account,
      characters: Array.isArray(parsed.characters) ? parsed.characters : [],
      items: Array.isArray(parsed.items) ? parsed.items : [],
      gacha: normalizeGachaList(parsed.gacha),
      updated_at: String(parsed.updated_at ?? ''),
      uid: safeUid,
      nickname: account.nickname,
    }
  } catch {
    return null
  }
}

/** @deprecated 使用 loadUidData */
export function loadUidGacha(uid, yunzaiPath) {
  return loadUidData(uid, yunzaiPath)
}

export function saveUidData(uid, rawPayload, yunzaiPath) {
  const safeUid = sanitizeUid(uid)
  const parsed = typeof rawPayload === 'object' && rawPayload?.format === 'yoyo-data' && Array.isArray(rawPayload.gacha)
    ? {
        ...rawPayload,
        account: normalizeAccount(rawPayload.account, safeUid),
        characters: Array.isArray(rawPayload.characters) ? rawPayload.characters : [],
        items: Array.isArray(rawPayload.items) ? rawPayload.items : [],
        gacha: normalizeGachaList(rawPayload.gacha),
        uid: String(rawPayload.uid || safeUid),
        nickname: String(rawPayload.nickname || rawPayload.account?.nickname || ''),
      }
    : parseYoyoData(rawPayload)

  const existing = loadUidData(safeUid, yunzaiPath)
  const merged = mergeGachaRecords(existing?.gacha || [], parsed.gacha)
  const account = normalizeAccount(parsed.account || existing?.account, safeUid)

  const data = {
    format: 'yoyo-data',
    schema_version: Number(parsed.schema_version || existing?.schema_version || 1),
    resource_version: String(parsed.resource_version || existing?.resource_version || ''),
    account,
    characters: Array.isArray(parsed.characters) ? parsed.characters : (existing?.characters || []),
    items: Array.isArray(parsed.items) ? parsed.items : (existing?.items || []),
    gacha: merged.gacha,
    updated_at: new Date().toISOString(),
  }

  const dir = getUidDataDir(yunzaiPath, safeUid)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  const filePath = getUidDataPath(yunzaiPath, safeUid)
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8')

  return {
    data: {
      ...data,
      uid: safeUid,
      nickname: account.nickname,
    },
    addedCount: merged.addedCount,
    totalCount: merged.totalCount,
    filePath,
  }
}

/** @deprecated 使用 saveUidData */
export function saveUidGacha(uid, rawPayload, yunzaiPath) {
  return saveUidData(uid, rawPayload, yunzaiPath)
}

function getPityTier(pity, poolMeta) {
  if (pity <= poolMeta.goodMax) return 'good'
  if (pity <= poolMeta.midMax) return 'mid'
  return 'bad'
}

/**
 * 列表/抽卡缩略图：与 Wiki 首页一致，优先 tex_icon_hero_l_*。
 * 回退 m / get；旧的 tex_hero_head_big_* 在 BWIKI 上基本不可用。
 */
export function resolveHeroHeadIcon(itemId, heroMap) {
  const idStr = String(itemId)
  const hero = heroMap?.[idStr]
  const candidates = [
    hero?.headIcon,
    `tex_icon_hero_l_${idStr}.png`,
    hero?.avatarIcon,
    `tex_icon_hero_m_${idStr}.png`,
    hero?.portraitIcon,
    `tex_icon_hero_get_${idStr}.png`,
    `tex_hero_head_big_${idStr}.png`,
  ]
  for (const name of candidates) {
    if (uiFileExists(name)) return name
  }
  return hero?.headIcon || `tex_icon_hero_l_${idStr}.png`
}

function resolveSpiritHeadIcon(itemId, spiritMap) {
  const idStr = String(itemId)
  const spirit = spiritMap?.[idStr]
  if (spirit?.portraitIcon) return spirit.portraitIcon
  if (spirit?.image2) return spirit.image2
  if (spirit?.image) return spirit.image
  return `tex_icon_soulessences_${idStr}.png`
}

function buildPoolStats(categoryOrder, poolDefs, recordsByCategory, options = {}) {
  const heroMap = options.heroMap || null
  const spiritMap = options.spiritMap || null
  const pools = []
  const allFiveStars = []
  const fiveByRecordId = new Map()

  for (const cat of categoryOrder) {
    const meta = poolDefs[cat]
    if (!meta) continue
    const list = recordsByCategory.get(cat) || []
    let pity = 0
    let fourStarCount = 0
    const fiveStarsAsc = []

    for (const rec of list) {
      pity += 1
      const stars = Number(rec.stars ?? 0)
      const itemType = Number(rec.item_type ?? 0)
      if (stars === 4) {
        fourStarCount += 1
      } else if (stars >= 5) {
        const tier = getPityTier(pity, meta)
        const isSpirit = itemType === ITEM_TYPE_SPIRIT || meta.kind === 'spirit'
        const entry = {
          recordId: rec.record_id,
          itemId: Number(rec.item_id ?? 0),
          itemType,
          name: rec.item_name || (isSpirit ? `灵子${rec.item_id}` : `角色${rec.item_id}`),
          pity,
          maxPity: meta.maxPity,
          tier,
          isLucky: pity <= meta.luckyMax,
          barPercent: Math.max(10, Math.min(100, Math.round((pity / meta.maxPity) * 100))),
          poolName: meta.name,
          category: cat,
          isLimited: meta.isLimited,
          kind: meta.kind,
          isSpirit,
          time: formatDateTimeShort(rec.time),
          gachaTimeRaw: Number(rec.gacha_time_raw ?? 0),
          rewardIndex: Number(rec.reward_index ?? 0),
          headIcon: isSpirit
            ? resolveSpiritHeadIcon(rec.item_id, spiritMap)
            : resolveHeroHeadIcon(rec.item_id, heroMap),
        }
        fiveStarsAsc.push(entry)
        allFiveStars.push(entry)
        fiveByRecordId.set(rec.record_id, (fiveByRecordId.get(rec.record_id) || 0) + 1)
        pity = 0
      }
    }

    const totalPulls = list.length
    const fiveStarCount = fiveStarsAsc.length
    const sumPity = fiveStarsAsc.reduce((acc, x) => acc + x.pity, 0)
    const avgPity = fiveStarCount > 0 ? Number((sumPity / fiveStarCount).toFixed(1)) : null
    const currentPity = pity
    const currentPityTier = getPityTier(currentPity, meta)
    const currentPityPercent = currentPity > 0
      ? Math.max(4, Math.min(100, Math.round((currentPity / meta.maxPity) * 100)))
      : 0

    pools.push({
      category: cat,
      key: meta.key,
      name: meta.name,
      alias: meta.alias,
      maxPity: meta.maxPity,
      isLimited: meta.isLimited,
      kind: meta.kind,
      totalPulls,
      fiveStarCount,
      fourStarCount,
      avgPity,
      avgPityText: avgPity != null ? String(avgPity) : '—',
      currentPity,
      currentPityTier,
      currentPityPercent,
      fiveStars: [...fiveStarsAsc].reverse(),
    })
  }

  return { pools, allFiveStars, fiveByRecordId }
}

function aggregateFiveStarSummary(fiveStars) {
  const summaryMap = new Map()
  for (const item of fiveStars) {
    const key = String(item.itemId)
    if (!summaryMap.has(key)) {
      summaryMap.set(key, {
        itemId: item.itemId,
        name: item.name,
        count: 0,
        isLimited: item.isLimited,
        isSpirit: Boolean(item.isSpirit),
        headIcon: item.headIcon,
        latestTime: item.gachaTimeRaw,
      })
    }
    const row = summaryMap.get(key)
    row.count += 1
    if (item.isLimited) row.isLimited = true
    if (item.gachaTimeRaw > row.latestTime) {
      row.latestTime = item.gachaTimeRaw
      row.headIcon = item.headIcon
    }
  }
  return Array.from(summaryMap.values()).sort((a, b) => {
    if (a.isLimited !== b.isLimited) return a.isLimited ? -1 : 1
    if (b.count !== a.count) return b.count - a.count
    return b.latestTime - a.latestTime
  })
}

function getLuckRank(avgPity, fiveStarCount) {
  if (fiveStarCount === 0 || avgPity == null) {
    return {
      title: '蓄力待发星旅人',
      subtitle: '还没有出金，下一抽必闪金光！',
    }
  }
  if (avgPity <= 35) {
    return {
      title: '终极无敌至尊欧皇',
      subtitle: '你就是星原唯一指定欧皇！',
    }
  }
  if (avgPity <= 45) {
    return {
      title: '天选星原大欧皇',
      subtitle: '金光追着你跑，保底是什么？',
    }
  }
  if (avgPity <= 55) {
    return {
      title: '星光眷顾小欧皇',
      subtitle: '运气稳稳在线，出金节奏很舒服！',
    }
  }
  if (avgPity <= 65) {
    return {
      title: '稳健前行旅谣人',
      subtitle: '不偏不倚，属于标准星原水平~',
    }
  }
  if (avgPity <= 75) {
    return {
      title: '保底常客非酋苗',
      subtitle: '虽迟但到，下一次一定提前出金！',
    }
  }
  return {
    title: '星原苦行大非酋',
    subtitle: '把非气都用完了，欧气正在路上！',
  }
}

function formatDateTimeShort(isoStr) {
  if (!isoStr) return ''
  const match = String(isoStr).match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/)
  if (match) return `${match[1]} ${match[2]}`
  return String(isoStr).slice(0, 16)
}

export function analyzeCharacterGacha(gachaData, options = {}) {
  const heroMap = options.heroMap || null
  const spiritMap = options.spiritMap || null
  const account = gachaData?.account && typeof gachaData.account === 'object' ? gachaData.account : null
  const uid = String(gachaData?.uid ?? account?.player_id ?? gachaData?.player_id ?? '').trim()
  const nickname = String(gachaData?.nickname ?? account?.nickname ?? '').trim()
  const updatedAt = formatDateTimeShort(gachaData?.updated_at || '')

  const rawList = Array.isArray(gachaData?.gacha) ? gachaData.gacha : []
  const allRecords = sortRecordsAsc(rawList)

  const byCategory = new Map()
  for (const cat of [...CHARACTER_POOL_ORDER, ...SPIRIT_POOL_ORDER]) {
    byCategory.set(cat, [])
  }
  for (const rec of allRecords) {
    const cat = Number(rec.category)
    if (byCategory.has(cat)) byCategory.get(cat).push(rec)
  }

  const charBuilt = buildPoolStats(CHARACTER_POOL_ORDER, CHARACTER_POOLS, byCategory, {
    heroMap,
    spiritMap,
  })
  const spiritBuilt = buildPoolStats(SPIRIT_POOL_ORDER, SPIRIT_POOLS, byCategory, {
    heroMap,
    spiritMap,
  })

  const pools = charBuilt.pools
  const spiritPools = spiritBuilt.pools
  const allFiveStars = charBuilt.allFiveStars
  const allSpiritFiveStars = spiritBuilt.allFiveStars.filter(
    x => x.isSpirit || x.itemType === ITEM_TYPE_SPIRIT,
  )
  // 角色池里偶发五星灵子也归入灵子汇总
  const spiritFiveFromCharPools = allFiveStars.filter(
    x => x.isSpirit || x.itemType === ITEM_TYPE_SPIRIT,
  )
  const characterFiveStars = allFiveStars.filter(
    x => !(x.isSpirit || x.itemType === ITEM_TYPE_SPIRIT),
  )
  const spiritFiveStars = [...allSpiritFiveStars, ...spiritFiveFromCharPools]

  const totalPulls = pools.reduce((acc, p) => acc + p.totalPulls, 0)
  const fiveStarCount = characterFiveStars.length
  const totalPitySum = characterFiveStars.reduce((acc, x) => acc + x.pity, 0)
  const avgPity = fiveStarCount > 0 ? Number((totalPitySum / fiveStarCount).toFixed(1)) : null
  const avgPityText = avgPity != null ? String(avgPity) : '—'

  const limitedPool = pools.find(p => p.category === 1)
  const standardPool = pools.find(p => p.category === 9)
  const beginnerPool = pools.find(p => p.category === 8)
  const spiritLimitedPool = spiritPools.find(p => p.category === 2)
  const spiritStandardPool = spiritPools.find(p => p.category === 10)

  const limitedFiveCount = characterFiveStars.filter(x => x.category === 1).length
  const standardFiveCount = characterFiveStars.filter(x => x.category === 9 || x.category === 8).length
  const spiritFiveCount = spiritFiveStars.length
  const limitedSpiritFiveCount = spiritFiveStars.filter(x => x.isLimited).length
  const standardSpiritFiveCount = spiritFiveCount - limitedSpiritFiveCount

  const fiveStarsByTimeDesc = [...characterFiveStars].sort((a, b) => {
    if (b.gachaTimeRaw !== a.gachaTimeRaw) return b.gachaTimeRaw - a.gachaTimeRaw
    const idDiff = compareRecordId(b.recordId, a.recordId)
    if (idDiff !== 0) return idDiff
    return b.rewardIndex - a.rewardIndex
  })
  const latestFiveStar = fiveStarsByTimeDesc[0] || null

  let highlightText = ''
  if (characterFiveStars.length > 0) {
    const luckiest = [...characterFiveStars].sort((a, b) => a.pity - b.pity)[0]
    highlightText = `${luckiest.name} 第 ${luckiest.pity} 抽就来了`
  } else if (totalPulls > 0) {
    const maxPityPool = [...pools].sort((a, b) => b.currentPity - a.currentPity)[0]
    highlightText = `已累计抽卡 ${totalPulls} 抽 · ${maxPityPool.name}已垫 ${maxPityPool.currentPity} 抽`
  } else {
    highlightText = '当前暂无角色卡池抽卡记录'
  }

  const luck = getLuckRank(avgPity, fiveStarCount)
  const fiveStarSummary = aggregateFiveStarSummary(characterFiveStars)
  const fiveStarSpiritSummary = aggregateFiveStarSummary(spiritFiveStars)

  const badges = []
  let maxMultiGold = 0
  for (const count of charBuilt.fiveByRecordId.values()) {
    if (count > maxMultiGold) maxMultiGold = count
  }
  if (maxMultiGold >= 2) {
    badges.push({ label: `十连${maxMultiGold}金`, style: 'gold' })
  }
  const maxSameChar = fiveStarSummary[0]?.count || 0
  if (maxSameChar >= 3) {
    badges.push({ label: '一往情深', style: 'pink' })
  }
  if (beginnerPool && beginnerPool.fiveStars.some(x => x.pity <= 15)) {
    badges.push({ label: '新手福星', style: 'cyan' })
  }
  if (characterFiveStars.some(x => x.pity <= 15) && badges.length < 4) {
    badges.push({ label: '欧气爆棚', style: 'gold' })
  }
  if (limitedFiveCount >= 5 && badges.length < 4) {
    badges.push({ label: '限定满载', style: 'purple' })
  }
  if (spiritFiveCount > 0 && badges.length < 4) {
    badges.push({ label: '灵子到手', style: 'cyan' })
  }
  if (fiveStarCount === 0 && totalPulls > 0) {
    badges.push({ label: '首金蓄力中', style: 'cyan' })
  }

  const visiblePools = pools.filter(p => p.totalPulls > 0)
  const visibleSpiritPools = spiritPools.filter(p => p.totalPulls > 0)

  return {
    uid,
    nickname,
    updatedAt,
    hasCharacterRecords: totalPulls > 0 || visibleSpiritPools.length > 0,
    totalPulls,
    fiveStarCount,
    avgPity,
    avgPityText,
    limitedFiveCount,
    standardFiveCount,
    spiritFiveCount,
    limitedSpiritFiveCount,
    standardSpiritFiveCount,
    beginnerAvgText: beginnerPool?.avgPityText ?? '—',
    limitedAvgText: limitedPool?.avgPityText ?? '—',
    standardAvgText: standardPool?.avgPityText ?? '—',
    spiritLimitedAvgText: spiritLimitedPool?.avgPityText ?? '—',
    spiritStandardAvgText: spiritStandardPool?.avgPityText ?? '—',
    luckTitle: luck.title,
    luckSubtitle: luck.subtitle,
    highlightText,
    latestFiveStar,
    badges: badges.slice(0, 4),
    fiveStarSummary,
    fiveStarSpiritSummary,
    pools,
    spiritPools,
    visiblePools,
    visibleSpiritPools,
  }
}

export function buildUnboundTip({
  hasUid,
  uid = '',
  downloadUrls = [],
  rulePrefix = '~',
} = {}) {
  const urls = (Array.isArray(downloadUrls) ? downloadUrls : []).filter(Boolean)
  const linkLines = urls.length
    ? ['直链（需能访问机器人 HTTP 端口）：', ...urls.slice(0, 3)]
    : ['直链暂不可用（服务器上未找到 yoyo-gate.exe，或端口不可达）']
  if (!hasUid) {
    return [
      '你尚未绑定 UID 或账号数据哦~',
      `1. 发送「${rulePrefix}导入数据帮助」获取采集工具（推荐）`,
      ...linkLines,
      `2. 或导出 yoyo-data JSON 后回复「${rulePrefix}导入数据」`,
      `也可以先「${rulePrefix}绑定UID 你的UID」再导入。`,
    ].join('\n')
  }
  return [
    `当前已绑定 UID：${uid}，但还没有检测到对应的抽卡记录哦~`,
    `1. 发送「${rulePrefix}导入数据帮助」获取采集工具`,
    ...linkLines,
    `2. 或导出 JSON 后回复「${rulePrefix}导入数据」，再发「${rulePrefix}抽卡记录」`,
  ].join('\n')
}
