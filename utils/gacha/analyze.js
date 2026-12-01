import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const UI_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'resources', 'UI')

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

/** 展示顺序：限定角色池 -> 常驻角色池（新手池不展示） */
export const CHARACTER_POOL_ORDER = [1, 9]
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

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value))
}

function extractAccountUid(parsed) {
  const account = parsed?.account && typeof parsed.account === 'object' ? parsed.account : null
  return String(account?.uid ?? '').trim()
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

/** data.json v2：reward_index 从 1 开始（本条内第几发，1=最先抽） */
export function getRecordUniqueKey(record) {
  return `${String(record.record_id)}_${Number(record.reward_index ?? 1)}`
}

/**
 * 接收端统一排序：时间升序 → record_id → reward_index 升序
 * （同十连时间相同，只能靠 reward_index；1 最先 → 10 最后）
 */
export function sortRecordsAsc(records) {
  return [...records].sort((a, b) => {
    const timeDiff = Number(a.gacha_time_raw ?? 0) - Number(b.gacha_time_raw ?? 0)
    if (timeDiff !== 0) return timeDiff
    const idDiff = compareRecordId(a.record_id, b.record_id)
    if (idDiff !== 0) return idDiff
    return Number(a.reward_index ?? 1) - Number(b.reward_index ?? 1)
  })
}

/** 规范化单条观测：record_id 强制字符串；去掉 v1 废弃字段 */
export function normalizeGachaRecord(rec) {
  if (!rec || typeof rec !== 'object') return null
  if (rec.record_id == null) return null
  const rewardIndex = Number(rec.reward_index ?? 1)
  const out = {
    record_id: String(rec.record_id),
    category: Number(rec.category),
    item_id: Number(rec.item_id),
    item_type: Number(rec.item_type),
    reward_index: Number.isFinite(rewardIndex) && rewardIndex > 0 ? rewardIndex : 1,
    gacha_time_raw: Number(rec.gacha_time_raw ?? 0),
    time: rec.time != null ? String(rec.time) : '',
  }
  return out
}

function isMissingItemName(name, itemId) {
  const s = String(name ?? '').trim()
  if (!s) return true
  if (itemId != null && s === String(itemId)) return true
  return /^\d+$/.test(s)
}

function starsFromWikiEntry(entry) {
  if (!entry || typeof entry !== 'object') return null
  if (entry.stars != null && entry.stars !== '') return Number(entry.stars)
  if (entry.rarityStars != null && entry.rarityStars !== '') return Number(entry.rarityStars)
  return null
}

/**
 * 采集端新版本可能只给 item_id、不写名字/星级。
 * 用同包 characters/items 以及 Wiki heroMap/spiritMap 回填，保证抽卡分析可用。
 */
export function enrichGachaRecords(gacha, context = {}) {
  const characters = Array.isArray(context.characters) ? context.characters : []
  const items = Array.isArray(context.items) ? context.items : []
  const heroMap = context.heroMap || null
  const spiritMap = context.spiritMap || null

  const owned = new Map()
  for (const c of characters) {
    if (c?.id == null) continue
    owned.set(String(c.id), {
      name: c.name,
      stars: c.stars != null && c.stars !== '' ? Number(c.stars) : null,
      rarity_raw: c.rarity_raw ?? null,
    })
  }
  for (const it of items) {
    const id = it?.item_id ?? it?.id
    if (id == null) continue
    const key = String(id)
    if (owned.has(key)) continue
    owned.set(key, {
      name: it.name,
      stars: it.stars != null && it.stars !== '' ? Number(it.stars) : null,
      rarity_raw: it.rarity_raw ?? null,
    })
  }

  return (Array.isArray(gacha) ? gacha : []).map((rec) => {
    if (!rec || typeof rec !== 'object') return rec
    const id = String(rec.item_id ?? '')
    const hit = owned.get(id)
    const hero = heroMap?.[id] || heroMap?.[rec.item_id]
    const spirit = spiritMap?.[id] || spiritMap?.[rec.item_id]

    // 采集端可能把 name 也写成 ID；无效名字要继续往 Wiki 找，不能被 characters/items 挡住
    let item_name = rec.item_name
    if (isMissingItemName(item_name, id)) {
      const nameCandidates = [hit?.name, hero?.name, spirit?.name, item_name, id]
      item_name = nameCandidates.find((n) => !isMissingItemName(n, id)) || id
    }

    let stars = rec.stars
    if (stars == null || stars === '') {
      stars = hit?.stars ?? starsFromWikiEntry(hero) ?? starsFromWikiEntry(spirit) ?? null
    } else {
      stars = Number(stars)
    }

    let rarity_raw = rec.rarity_raw
    if (rarity_raw == null || rarity_raw === '') {
      rarity_raw = hit?.rarity_raw ?? hero?.rarityClass ?? spirit?.rarityClass ?? null
    }

    if (
      item_name === rec.item_name
      && stars === rec.stars
      && rarity_raw === rec.rarity_raw
    ) {
      return rec
    }
    return { ...rec, item_name, stars, rarity_raw }
  })
}

/**
 * 校验 yoyo-data；保留原始字段不裁剪。
 * 额外附带 uid / nickname 便于调用方（不写入落盘时由 saveUidData 去掉）。
 */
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

  const uid = extractAccountUid(parsed)
  if (!uid) {
    throw new Error('账号数据缺少 account.uid')
  }
  if (!/^\d{1,20}$/.test(uid)) {
    throw new Error(`无效的 account.uid：${uid}`)
  }

  const account = parsed.account && typeof parsed.account === 'object' ? parsed.account : {}
  // 去掉已废弃的 player_id，避免下游误用
  if ('player_id' in account) delete account.player_id

  const gacha = parsed.gacha
    .map((row) => normalizeGachaRecord(row))
    .filter(Boolean)

  return {
    ...parsed,
    schema_version: Number(parsed.schema_version ?? 2) || 2,
    account,
    characters: Array.isArray(parsed.characters) ? parsed.characters : [],
    items: Array.isArray(parsed.items) ? parsed.items : [],
    equipment: Array.isArray(parsed.equipment) ? parsed.equipment : [],
    gacha,
    uid: String(uid),
    nickname: String(account.nickname ?? ''),
  }
}

/** @deprecated 使用 parseYoyoData */
export function parseGachaPayload(rawInput) {
  return parseYoyoData(rawInput)
}

/**
 * gacha 增量合并（data.json v2）：
 * - 主键 (record_id, reward_index)
 * - 已存在：默认保留旧值；仅当 item_id / category 冲突时覆盖并记入 conflicts
 * - 不依赖上传数组顺序
 */
export function mergeGachaRecords(existingRecords = [], incomingRecords = []) {
  const map = new Map()
  for (const raw of existingRecords) {
    const rec = normalizeGachaRecord(raw) || raw
    if (!rec || rec.record_id == null) continue
    map.set(getRecordUniqueKey(rec), rec)
  }

  let addedCount = 0
  const conflicts = []
  for (const raw of incomingRecords) {
    const rec = normalizeGachaRecord(raw) || raw
    if (!rec || rec.record_id == null) continue
    const key = getRecordUniqueKey(rec)
    if (!map.has(key)) {
      map.set(key, rec)
      addedCount++
      continue
    }
    const prev = map.get(key)
    const itemChanged = Number(prev.item_id) !== Number(rec.item_id)
    const catChanged = Number(prev.category) !== Number(rec.category)
    if (itemChanged || catChanged) {
      conflicts.push({
        key,
        old: { item_id: prev.item_id, category: prev.category },
        new: { item_id: rec.item_id, category: rec.category },
      })
      map.set(key, rec)
    }
  }

  if (conflicts.length) {
    try {
      logger?.warn?.(
        `[yoyo-plugin][gacha] merge conflicts=${conflicts.length} sample=${JSON.stringify(conflicts.slice(0, 3))}`,
      )
    } catch { /* logger 可能不存在 */ }
  }

  const gacha = sortRecordsAsc(Array.from(map.values()))
  return {
    gacha,
    records: gacha,
    addedCount,
    totalCount: gacha.length,
    conflicts,
  }
}

export function loadUidData(uid, yunzaiPath) {
  const safeUid = sanitizeUid(uid)
  const filePath = getUidDataPath(yunzaiPath, safeUid)
  if (!fs.existsSync(filePath)) return null
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const account = parsed.account && typeof parsed.account === 'object' ? parsed.account : {}
    return {
      ...parsed,
      account,
      characters: Array.isArray(parsed.characters) ? parsed.characters : [],
      items: Array.isArray(parsed.items) ? parsed.items : [],
      equipment: Array.isArray(parsed.equipment) ? parsed.equipment : [],
      gacha: Array.isArray(parsed.gacha) ? parsed.gacha : [],
      uid: String(account.uid ?? safeUid),
      nickname: String(account.nickname ?? ''),
    }
  } catch {
    return null
  }
}

/** @deprecated 使用 loadUidData */
export function loadUidGacha(uid, yunzaiPath) {
  return loadUidData(uid, yunzaiPath)
}

/**
 * 落盘合并（data.json v2）：
 * - gacha：按 (record_id, reward_index) 增量追加，已有键保留旧值
 * - account / characters / items / equipment：以本次快照整包替换
 * - 落盘只存原始观测字段；名字/星级在分析时用 Wiki 回填
 */
export function saveUidData(uid, rawPayload, yunzaiPath) {
  const safeUid = sanitizeUid(uid)
  const parsed = parseYoyoData(rawPayload)
  if (String(parsed.uid) !== safeUid) {
    throw new Error(`UID 不一致：路径 ${safeUid} / 数据 ${parsed.uid}`)
  }

  const existing = loadUidData(safeUid, yunzaiPath)
  const merged = mergeGachaRecords(existing?.gacha || [], parsed.gacha)

  const data = cloneJson(parsed)
  delete data.uid
  delete data.nickname
  data.schema_version = Number(data.schema_version ?? 2) || 2
  data.equipment = Array.isArray(data.equipment) ? data.equipment : []
  // 只存规范化后的原始观测行，不写回填字段
  data.gacha = merged.gacha
  data.updated_at = new Date().toISOString()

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
      nickname: String(data.account?.nickname ?? ''),
    },
    addedCount: merged.addedCount,
    totalCount: merged.totalCount,
    conflicts: merged.conflicts,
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
          rewardIndex: Number(rec.reward_index ?? 1),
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
  const uid = String(gachaData?.uid ?? account?.uid ?? '').trim()
  const nickname = String(gachaData?.nickname ?? account?.nickname ?? '').trim()
  const updatedAt = formatDateTimeShort(gachaData?.updated_at || '')

  const rawList = enrichGachaRecords(
    Array.isArray(gachaData?.gacha) ? gachaData.gacha : [],
    {
      characters: gachaData?.characters,
      items: gachaData?.items,
      heroMap,
      spiritMap,
    },
  )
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
  const spiritLimitedPool = spiritPools.find(p => p.category === 2)
  const spiritStandardPool = spiritPools.find(p => p.category === 10)

  const limitedFiveCount = characterFiveStars.filter(x => x.category === 1).length
  const standardFiveCount = characterFiveStars.filter(x => x.category === 9).length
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
  // 轨迹展示：限定角色 → 限定灵子 → 常驻角色 → 常驻灵子
  const visibleTrackPools = [
    ...visiblePools.filter(p => p.isLimited),
    ...visibleSpiritPools.filter(p => p.isLimited),
    ...visiblePools.filter(p => !p.isLimited),
    ...visibleSpiritPools.filter(p => !p.isLimited),
  ]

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
    visibleTrackPools,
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
      '你尚未有账号数据哦~',
      `1. 发送「${rulePrefix}导入数据」获取采集工具`,
      ...linkLines,
      `2. 采集完成后发送「${rulePrefix}抽卡记录」`,
    ].join('\n')
  }
  return [
    `当前 UID：${uid}，但还没有检测到对应的抽卡记录哦~`,
    `1. 发送「${rulePrefix}导入数据」获取采集工具并重新采集`,
    ...linkLines,
    `2. 采集完成后发送「${rulePrefix}抽卡记录」`,
  ].join('\n')
}
