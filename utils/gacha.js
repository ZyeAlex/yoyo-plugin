import fs from 'node:fs'
import path from 'node:path'

/**
 * 角色卡池定义（仅统计角色池，暂不统计武器/灵子池）
 * category 映射来源：yoyo-gate mappings.json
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
  },
}

/** 展示顺序：限定角色池 -> 常驻角色池 -> 新手池 */
export const CHARACTER_POOL_ORDER = [1, 9, 8]

export function getGachaDataDir(yunzaiPath) {
  return path.join(yunzaiPath, 'data/yoyo-plugin/data/gacha')
}

function sanitizeUid(uid) {
  const cleaned = String(uid ?? '').trim()
  if (!/^\d{1,20}$/.test(cleaned)) {
    throw new Error(`无效的 UID：${cleaned || '(空)'}`)
  }
  return cleaned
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

export function parseGachaPayload(rawInput) {
  let parsed = rawInput
  if (typeof rawInput === 'string') {
    const cleaned = rawInput.replace(/^\uFEFF/, '').trim()
    try {
      parsed = JSON.parse(cleaned)
    } catch {
      throw new Error('JSON 文件格式错误，无法解析抽卡数据')
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('抽卡数据格式无效：顶层必须为对象')
  }

  if (parsed.format && parsed.format !== 'yoyo-gacha') {
    throw new Error(`不支持的抽卡数据格式：${parsed.format}（仅支持 yoyo-gacha）`)
  }

  if (!Array.isArray(parsed.records)) {
    throw new Error('抽卡数据缺少 records 数组')
  }

  const uidRaw = parsed.player_id ?? parsed.uid ?? ''
  const uid = String(uidRaw).trim()
  const nickname = String(parsed.nickname ?? '').trim()

  const records = parsed.records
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

  return {
    format: 'yoyo-gacha',
    schema_version: Number(parsed.schema_version ?? 1),
    uid,
    nickname,
    records,
  }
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

  const records = sortRecordsAsc(Array.from(map.values()))
  return {
    records,
    addedCount,
    totalCount: records.length,
  }
}

export function loadUidGacha(uid, dataDir) {
  const safeUid = sanitizeUid(uid)
  const filePath = path.join(dataDir, `${safeUid}.json`)
  if (!fs.existsSync(filePath)) return null
  try {
    const raw = fs.readFileSync(filePath, 'utf8')
    const parsed = JSON.parse(raw)
    return {
      format: parsed.format || 'yoyo-gacha',
      schema_version: Number(parsed.schema_version ?? 1),
      uid: String(parsed.uid ?? parsed.player_id ?? safeUid),
      nickname: String(parsed.nickname ?? ''),
      updated_at: String(parsed.updated_at ?? ''),
      records: Array.isArray(parsed.records) ? parsed.records : [],
    }
  } catch {
    return null
  }
}

export function saveUidGacha(uid, rawPayload, dataDir) {
  const safeUid = sanitizeUid(uid)
  const parsed = parseGachaPayload(rawPayload)
  const existing = loadUidGacha(safeUid, dataDir)
  const merged = mergeGachaRecords(existing?.records || [], parsed.records)

  const data = {
    format: 'yoyo-gacha',
    schema_version: parsed.schema_version || 1,
    uid: safeUid,
    player_id: Number.isSafeInteger(Number(safeUid)) ? Number(safeUid) : safeUid,
    nickname: parsed.nickname || existing?.nickname || '',
    updated_at: new Date().toISOString(),
    records: merged.records,
  }

  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true })
  }
  const filePath = path.join(dataDir, `${safeUid}.json`)
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8')

  return {
    data,
    addedCount: merged.addedCount,
    totalCount: merged.totalCount,
    filePath,
  }
}

function getPityTier(pity, poolMeta) {
  if (pity <= poolMeta.goodMax) return 'good'
  if (pity <= poolMeta.midMax) return 'mid'
  return 'bad'
}

function resolveHeroHeadIcon(itemId, heroMap) {
  const idStr = String(itemId)
  if (heroMap && heroMap[idStr]?.headIcon) {
    return heroMap[idStr].headIcon
  }
  return `tex_hero_head_big_${idStr}.png`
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
  const uid = String(gachaData?.uid ?? gachaData?.player_id ?? '').trim()
  const nickname = String(gachaData?.nickname ?? '').trim()
  const updatedAt = formatDateTimeShort(gachaData?.updated_at || '')

  const allRecords = sortRecordsAsc(Array.isArray(gachaData?.records) ? gachaData.records : [])
  // 仅保留角色池记录（category 1 / 9 / 8）
  const charRecords = allRecords.filter(r => Boolean(CHARACTER_POOLS[Number(r.category)]))

  // 按卡池分组
  const byCategory = new Map()
  for (const cat of CHARACTER_POOL_ORDER) {
    byCategory.set(cat, [])
  }
  for (const rec of charRecords) {
    const cat = Number(rec.category)
    if (byCategory.has(cat)) {
      byCategory.get(cat).push(rec)
    }
  }

  const pools = []
  const allFiveStars = []
  const fiveByRecordId = new Map()

  for (const cat of CHARACTER_POOL_ORDER) {
    const meta = CHARACTER_POOLS[cat]
    const list = byCategory.get(cat) || []
    let pity = 0
    let fourStarCount = 0
    const fiveStarsAsc = []

    for (const rec of list) {
      pity += 1
      const stars = Number(rec.stars ?? 0)
      if (stars === 4) {
        fourStarCount += 1
      } else if (stars >= 5) {
        const tier = getPityTier(pity, meta)
        const entry = {
          recordId: rec.record_id,
          itemId: Number(rec.item_id ?? 0),
          name: rec.item_name || `角色${rec.item_id}`,
          pity,
          maxPity: meta.maxPity,
          tier,
          isLucky: pity <= meta.luckyMax,
          barPercent: Math.max(10, Math.min(100, Math.round((pity / meta.maxPity) * 100))),
          poolName: meta.name,
          category: cat,
          isLimited: meta.isLimited,
          time: formatDateTimeShort(rec.time),
          gachaTimeRaw: Number(rec.gacha_time_raw ?? 0),
          rewardIndex: Number(rec.reward_index ?? 0),
          headIcon: resolveHeroHeadIcon(rec.item_id, heroMap),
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
      totalPulls,
      fiveStarCount,
      fourStarCount,
      avgPity,
      avgPityText: avgPity != null ? String(avgPity) : '—',
      currentPity,
      currentPityTier,
      currentPityPercent,
      // 展示顺序：最新出金在最上面
      fiveStars: [...fiveStarsAsc].reverse(),
    })
  }

  const totalPulls = charRecords.length
  const fiveStarCount = allFiveStars.length
  const totalPitySum = allFiveStars.reduce((acc, x) => acc + x.pity, 0)
  const avgPity = fiveStarCount > 0 ? Number((totalPitySum / fiveStarCount).toFixed(1)) : null
  const avgPityText = avgPity != null ? String(avgPity) : '—'

  const limitedPool = pools.find(p => p.category === 1)
  const standardPool = pools.find(p => p.category === 9)
  const beginnerPool = pools.find(p => p.category === 8)

  const limitedFiveCount = limitedPool ? limitedPool.fiveStarCount : 0
  const standardFiveCount = (standardPool ? standardPool.fiveStarCount : 0) + (beginnerPool ? beginnerPool.fiveStarCount : 0)

  // 按时间排序获取最新五星
  const fiveStarsByTimeDesc = [...allFiveStars].sort((a, b) => {
    if (b.gachaTimeRaw !== a.gachaTimeRaw) return b.gachaTimeRaw - a.gachaTimeRaw
    const idDiff = compareRecordId(b.recordId, a.recordId)
    if (idDiff !== 0) return idDiff
    return b.rewardIndex - a.rewardIndex
  })
  const latestFiveStar = fiveStarsByTimeDesc[0] || null

  // 最欧五星高亮文案
  let highlightText = ''
  if (allFiveStars.length > 0) {
    const luckiest = [...allFiveStars].sort((a, b) => a.pity - b.pity)[0]
    highlightText = `${luckiest.name} 第 ${luckiest.pity} 抽就来了`
  } else if (totalPulls > 0) {
    const maxPityPool = [...pools].sort((a, b) => b.currentPity - a.currentPity)[0]
    highlightText = `已累计抽卡 ${totalPulls} 抽 · ${maxPityPool.name}已垫 ${maxPityPool.currentPity} 抽`
  } else {
    highlightText = '当前暂无角色卡池抽卡记录'
  }

  // 欧非评价
  const luck = getLuckRank(avgPity, fiveStarCount)

  // 五星角色汇总（按 itemId 聚合）
  const summaryMap = new Map()
  for (const item of allFiveStars) {
    const key = String(item.itemId)
    if (!summaryMap.has(key)) {
      summaryMap.set(key, {
        itemId: item.itemId,
        name: item.name,
        count: 0,
        isLimited: item.isLimited,
        headIcon: item.headIcon,
        latestTime: item.gachaTimeRaw,
      })
    }
    const row = summaryMap.get(key)
    row.count += 1
    if (item.isLimited) row.isLimited = true
    if (item.gachaTimeRaw > row.latestTime) row.latestTime = item.gachaTimeRaw
  }
  const fiveStarSummary = Array.from(summaryMap.values()).sort((a, b) => {
    if (a.isLimited !== b.isLimited) return a.isLimited ? -1 : 1
    if (b.count !== a.count) return b.count - a.count
    return b.latestTime - a.latestTime
  })

  // 成就标签
  const badges = []
  let maxMultiGold = 0
  for (const count of fiveByRecordId.values()) {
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
  if (allFiveStars.some(x => x.pity <= 15) && badges.length < 4) {
    badges.push({ label: '欧气爆棚', style: 'gold' })
  }
  if (limitedFiveCount >= 5 && badges.length < 4) {
    badges.push({ label: '限定满载', style: 'purple' })
  }
  if (fiveStarCount === 0 && totalPulls > 0) {
    badges.push({ label: '首金蓄力中', style: 'cyan' })
  }

  const visiblePools = pools.filter(p => p.totalPulls > 0)

  return {
    uid,
    nickname,
    updatedAt,
    hasCharacterRecords: totalPulls > 0,
    totalPulls,
    fiveStarCount,
    avgPity,
    avgPityText,
    limitedFiveCount,
    standardFiveCount,
    beginnerAvgText: beginnerPool?.avgPityText ?? '—',
    limitedAvgText: limitedPool?.avgPityText ?? '—',
    standardAvgText: standardPool?.avgPityText ?? '—',
    luckTitle: luck.title,
    luckSubtitle: luck.subtitle,
    highlightText,
    latestFiveStar,
    badges: badges.slice(0, 4),
    fiveStarSummary,
    pools,
    visiblePools,
  }
}

export function buildUnboundTip({ hasUid, uid = '', downloadUrl = '', rulePrefix = '~' } = {}) {
  const linkText = String(downloadUrl || '').trim() || '（待补充）'
  if (!hasUid) {
    return [
      '你尚未绑定 UID 或抽卡记录哦~',
      `1. 请先使用抽卡记录导出工具导出 gacha.json`,
      `工具下载地址：${linkText}`,
      `2. 将 gacha.json 发送到群里/私聊，再回复该文件发送「${rulePrefix}导入抽卡」（导入后会自动绑定 UID）`,
      `也可以先发送「${rulePrefix}绑定UID 你的UID」手动绑定账号。`,
    ].join('\n')
  }
  return [
    `当前已绑定 UID：${uid}，但还没有检测到对应的抽卡记录哦~`,
    `1. 请使用抽卡记录导出工具导出该账号的 gacha.json`,
    `工具下载地址：${linkText}`,
    `2. 将 gacha.json 发送到群里/私聊，再回复该文件发送「${rulePrefix}导入抽卡」即可查看角色抽卡分析！`,
  ].join('\n')
}
