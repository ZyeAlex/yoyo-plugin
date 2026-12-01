import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  parseYoyoData,
  mergeGachaRecords,
  enrichGachaRecords,
  loadUidData,
  saveUidData,
  analyzeCharacterGacha,
  buildUnboundTip,
} from '../analyze.js'

/** data.json v2：精简观测行，reward_index 从 1 开始 */
const GACHA_SAMPLE = [
  {
    record_id: '123377587750174998',
    category: 9,
    item_id: 102001,
    item_type: 1,
    reward_index: 1,
    gacha_time_raw: 1795951683,
    time: '2026-11-29T19:28:03+08:00',
  },
  ...Array.from({ length: 10 }, (_, idx) => ({
    record_id: '123377871218016376',
    category: 1,
    item_id: idx === 0 ? 10200 : 10050,
    item_type: 9,
    reward_index: idx + 1,
    gacha_time_raw: 1795951749,
    time: '2026-11-29T19:29:09+08:00',
  })),
]

const REAL_SAMPLE = {
  format: 'yoyo-data',
  schema_version: 2,
  resource_version: null,
  account: {
    uid: 1481802317,
    nickname: '子叶',
    level: 5,
    created_ts: 1795974319,
    last_login_ts: 1795974444,
  },
  characters: [{ instance_id: 1, id: 101010, name: '101010', stars: null }],
  items: [{ index: 1, item_id: 10050, name: '10050', stars: null, count: 12 }],
  equipment: [],
  gacha: GACHA_SAMPLE,
}

test('parseYoyoData parses yoyo-data v2 and rejects invalid input', () => {
  const sample = {
    ...REAL_SAMPLE,
    account: { ...REAL_SAMPLE.account, extra_flag: true },
    gacha: [
      {
        ...GACHA_SAMPLE[0],
        // v1 废弃字段应被规范化丢掉
        pool_id: 9001,
        item_name: '102001',
        stars: null,
        verified: true,
      },
      ...GACHA_SAMPLE.slice(1),
    ],
  }
  const parsed = parseYoyoData(JSON.stringify(sample))
  assert.equal(parsed.uid, '1481802317')
  assert.equal(parsed.account.uid, 1481802317)
  assert.equal(parsed.account.extra_flag, true)
  assert.equal(parsed.schema_version, 2)
  assert.equal(parsed.nickname, '子叶')
  assert.equal(parsed.gacha.length, 11)
  assert.equal(parsed.gacha[0].record_id, '123377587750174998')
  assert.equal(parsed.gacha[0].reward_index, 1)
  assert.equal(Object.hasOwn(parsed.gacha[0], 'pool_id'), false)
  assert.equal(Object.hasOwn(parsed.gacha[0], 'item_name'), false)
  assert.equal(parsed.characters.length, 1)
  assert.equal(parsed.items.length, 1)
  assert.equal(parsed.equipment.length, 0)
  assert.equal(parsed.resource_version, null)

  assert.throws(() => parseYoyoData('not-json'), /JSON/)
  assert.throws(() => parseYoyoData({ format: 'yoyo-gacha', gacha: [] }), /yoyo-data/)
  assert.throws(() => parseYoyoData({ format: 'yoyo-data', account: { uid: 1 } }), /gacha/)
  assert.throws(
    () => parseYoyoData({ format: 'yoyo-data', account: { player_id: 1 }, gacha: [] }),
    /account\.uid/,
  )
  assert.throws(
    () => parseYoyoData({ format: 'yoyo-data', account: {}, gacha: [] }),
    /account\.uid/,
  )
})

test('mergeGachaRecords deduplicates by record_id + reward_index and keeps old on conflict-free dupes', () => {
  const first = GACHA_SAMPLE.slice(0, 6)
  const second = GACHA_SAMPLE.slice(3)
  const merged = mergeGachaRecords(first, second)
  assert.equal(merged.gacha.length, 11)
  assert.equal(merged.addedCount, 5)
  assert.equal(merged.gacha[0].record_id, '123377587750174998')
  assert.equal(merged.gacha[1].reward_index, 1)
  assert.equal(merged.gacha[10].reward_index, 10)

  // 同键冲突：item_id 不同则覆盖
  const conflict = mergeGachaRecords(
    [GACHA_SAMPLE[0]],
    [{ ...GACHA_SAMPLE[0], item_id: 199999 }],
  )
  assert.equal(conflict.addedCount, 0)
  assert.equal(conflict.gacha[0].item_id, 199999)
  assert.equal(conflict.conflicts.length, 1)
})

test('enrichGachaRecords resolves name/stars from item_id via wiki only', () => {
  const enriched = enrichGachaRecords(
    [{
      record_id: '1',
      category: 1,
      item_id: 101010,
      item_type: 1,
      reward_index: 1,
      gacha_time_raw: 1,
      time: '2026-11-01T00:00:00+08:00',
    }],
    {
      // 采集 characters.name 即使有真名也不用
      characters: [{ id: 101010, name: '错误名字', stars: 5 }],
      heroMap: { 101010: { name: '涂山小玉', rarityStars: 5, rarityClass: 4 } },
    },
  )
  assert.equal(enriched[0].item_name, '涂山小玉')
  assert.equal(enriched[0].stars, 5)
})

test('enrichGachaRecords fills name/stars from wiki maps by item_id', () => {
  const heroMap = { 109002: { name: '夏儿', rarityStars: 5, rarityClass: 4 } }
  const spiritMap = { 10069: { name: '狼魂图腾', rarityStars: 3, rarityClass: 2 } }
  const idOnly = [
    {
      record_id: '1',
      category: 9,
      item_id: 109002,
      item_type: 1,
      reward_index: 1,
      gacha_time_raw: 100,
      time: '2026-11-01T00:00:00+08:00',
    },
    {
      record_id: '2',
      category: 9,
      item_id: 10069,
      item_type: 9,
      reward_index: 1,
      gacha_time_raw: 101,
      time: '2026-11-01T00:01:00+08:00',
    },
  ]
  const enriched = enrichGachaRecords(idOnly, { heroMap, spiritMap })
  assert.equal(enriched[0].item_name, '夏儿')
  assert.equal(enriched[0].stars, 5)
  assert.equal(enriched[1].item_name, '狼魂图腾')
  assert.equal(enriched[1].stars, 3)

  const analysis = analyzeCharacterGacha({
    format: 'yoyo-data',
    account: { uid: 1, nickname: '测' },
    gacha: [
      ...Array.from({ length: 40 }, (_, i) => ({
        record_id: `filler-${i}`,
        category: 9,
        item_id: 10069,
        item_type: 9,
        reward_index: 1,
        gacha_time_raw: i,
        time: '2026-11-01T00:00:00+08:00',
      })),
      {
        record_id: 'gold-1',
        category: 9,
        item_id: 109002,
        item_type: 1,
        reward_index: 1,
        gacha_time_raw: 1000,
        time: '2026-11-02T00:00:00+08:00',
      },
    ],
  }, { heroMap, spiritMap })
  assert.equal(analysis.fiveStarCount, 1)
  assert.equal(analysis.fiveStarSummary[0]?.name, '夏儿')
})

test('analyzeCharacterGacha with inline stars still works without wiki for unit fixtures', () => {
  // 单测夹具可直接带 stars；生产路径靠 Wiki
  const analysis = analyzeCharacterGacha({
    format: 'yoyo-data',
    account: { uid: 1, nickname: '测' },
    gacha: [{
      record_id: 'gold-1',
      category: 9,
      item_id: 109002,
      item_type: 1,
      item_name: '夏儿',
      stars: 5,
      reward_index: 1,
      gacha_time_raw: 1000,
      time: '2026-11-02T00:00:00+08:00',
    }],
  }, {
    heroMap: { 109002: { name: '夏儿', rarityStars: 5 } },
  })
  assert.equal(analysis.fiveStarCount, 1)
})

test('saveUidData and loadUidData persist under data/uid/<uid>/data.json', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yoyo-uid-data-'))
  try {
    assert.equal(loadUidData('1481802317', tmpRoot), null)

    const sample = {
      ...REAL_SAMPLE,
      account: { ...REAL_SAMPLE.account, region: 'cn' },
      gacha: GACHA_SAMPLE,
    }
    const res1 = saveUidData('1481802317', sample, tmpRoot)
    assert.equal(res1.addedCount, 11)
    assert.equal(res1.totalCount, 11)
    assert.ok(res1.filePath.endsWith(path.join('uid', '1481802317', 'data.json')))
    assert.equal(res1.data.account.region, 'cn')
    assert.equal(res1.data.gacha[0].reward_index, 1)
    assert.equal(Object.hasOwn(res1.data.gacha[0], 'item_name'), false)
    assert.equal(res1.data.uid, '1481802317')
    assert.equal('player_id' in (res1.data.account || {}), false)

    const onDisk = JSON.parse(fs.readFileSync(res1.filePath, 'utf8'))
    assert.equal(onDisk.account.region, 'cn')
    assert.equal(onDisk.schema_version, 2)
    assert.equal(onDisk.gacha[0].reward_index, 1)
    assert.equal(Object.hasOwn(onDisk, 'uid'), false)
    assert.equal(Object.hasOwn(onDisk, 'nickname'), false)
    assert.equal(Object.hasOwn(onDisk.account, 'player_id'), false)

    const res2 = saveUidData('1481802317', sample, tmpRoot)
    assert.equal(res2.addedCount, 0)
    assert.equal(res2.totalCount, 11)

    const loaded = loadUidData('1481802317', tmpRoot)
    assert.equal(loaded.uid, '1481802317')
    assert.equal(loaded.nickname, '子叶')
    assert.equal(loaded.account.region, 'cn')
    assert.equal(loaded.gacha[0].reward_index, 1)
    assert.equal(loaded.gacha.length, 11)
    assert.equal(loaded.characters.length, 1)
    assert.equal(loaded.items.length, 1)
    assert.equal(loaded.account.level, 5)

    // 非 gacha：整包替换；gacha：增量合并
    const newer = {
      ...REAL_SAMPLE,
      account: { uid: 1481802317, nickname: '新昵称', level: 9 },
      characters: [{ id: 1, name: '仅此一个' }],
      items: [],
      equipment: [{ index: 1, item_id: 2, set_id: 2, equipped_on: null, affix: null }],
      gacha: [GACHA_SAMPLE[0], {
        ...GACHA_SAMPLE[0],
        record_id: '999000000000000001',
        reward_index: 1,
      }],
    }
    const res3 = saveUidData('1481802317', newer, tmpRoot)
    assert.equal(res3.addedCount, 1)
    assert.equal(res3.totalCount, 12)
    assert.equal(res3.data.account.nickname, '新昵称')
    assert.equal(res3.data.account.level, 9)
    assert.equal(Object.hasOwn(res3.data.account, 'region'), false)
    assert.equal(res3.data.characters.length, 1)
    assert.equal(res3.data.characters[0].name, '仅此一个')
    assert.equal(res3.data.items.length, 0)
    assert.equal(res3.data.equipment.length, 1)
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  }
})

test('analyzeCharacterGacha handles 0 five-stars cleanly using real 11-pull sample', () => {
  const result = analyzeCharacterGacha(REAL_SAMPLE)
  assert.equal(result.hasCharacterRecords, true)
  assert.equal(result.totalPulls, 11)
  assert.equal(result.fiveStarCount, 0)
  assert.equal(result.avgPityText, '—')
  assert.equal(result.latestFiveStar, null)
  assert.equal(result.visiblePools.length, 2)

  const limitedPool = result.visiblePools.find(p => p.category === 1)
  assert.equal(limitedPool.totalPulls, 10)
  assert.equal(limitedPool.currentPity, 10)
  assert.equal(limitedPool.fiveStars.length, 0)

  const standardPool = result.visiblePools.find(p => p.category === 9)
  assert.equal(standardPool.totalPulls, 1)
  assert.equal(standardPool.currentPity, 1)
})

test('analyzeCharacterGacha excludes weapon/spirit pools and calculates pity, tiers, double-gold badge and summary', () => {
  const gacha = []
  let t = 1795950000

  for (let i = 0; i < 20; i++) {
    gacha.push({
      record_id: `w_${i}`,
      pool_id: 2001,
      pool_name: '绯影入怀',
      category: 2,
      category_name: '羁点观测',
      item_id: 10122,
      item_type: 9,
      item_name: '花之舞',
      stars: i === 19 ? 5 : 3,
      reward_index: 1,
      gacha_time_raw: t++,
      time: '2026-11-29T19:00:00+08:00',
    })
  }

  for (let i = 0; i < 12; i++) {
    gacha.push({
      record_id: `c1_${i}`,
      pool_id: 1001,
      pool_name: '桃笺为契',
      category: 1,
      category_name: '弦定观测',
      item_id: 10050,
      item_type: 9,
      item_name: '魂引',
      stars: 3,
      reward_index: 1,
      gacha_time_raw: t++,
      time: '2026-11-29T19:10:00+08:00',
    })
  }
  gacha.push({
    record_id: 'c1_12',
    pool_id: 1001,
    pool_name: '桃笺为契',
    category: 1,
    category_name: '弦定观测',
    item_id: 101010,
    item_type: 1,
    item_name: '涂山小玉',
    stars: 5,
    reward_index: 1,
    gacha_time_raw: t++,
    time: '2026-11-29T19:11:00+08:00',
  })

  const tenTime = t++
  for (let idx = 0; idx < 10; idx++) {
    const isGold = idx === 2 || idx === 7
    gacha.push({
      record_id: 'c1_ten',
      pool_id: 1001,
      pool_name: '桃笺为契',
      category: 1,
      category_name: '弦定观测',
      item_id: isGold ? 101010 : 10050,
      item_type: isGold ? 1 : 9,
      item_name: isGold ? '涂山小玉' : '魂引',
      stars: isGold ? 5 : 3,
      reward_index: idx + 1,
      gacha_time_raw: tenTime,
      time: '2026-11-29T19:12:00+08:00',
    })
  }

  for (let i = 0; i < 7; i++) {
    const isGold = i === 6
    gacha.push({
      record_id: `b_${i}`,
      pool_id: 8001,
      pool_name: '始源观测',
      category: 8,
      category_name: '新手观测',
      item_id: isGold ? 101008 : 10050,
      item_type: isGold ? 1 : 9,
      item_name: isGold ? '佩佩' : '魂引',
      stars: isGold ? 5 : 3,
      reward_index: 1,
      gacha_time_raw: t++,
      time: '2026-11-29T19:15:00+08:00',
    })
  }

  const res = analyzeCharacterGacha({
    format: 'yoyo-data',
    account: { uid: 1481802317, nickname: '子叶' },
    gacha,
  }, {
    heroMap: {
      101010: { name: '涂山小玉', rarityStars: 5 },
      101008: { name: '佩佩', rarityStars: 5 },
    },
    spiritMap: {
      10122: { name: '花之舞', rarityStars: 5 },
      10050: { name: '魂引', rarityStars: 3 },
    },
  })
  // 总抽含角色+灵子+新手；五星角色汇总含新手；分池轨迹仍不展示新手池
  // 限定23 + 新手7 + 灵子20 = 50
  assert.equal(res.totalPulls, 50)
  assert.equal(res.fiveStarCount, 4)
  assert.equal(res.limitedFiveCount, 3)
  assert.equal(res.standardFiveCount, 1)
  assert.equal(res.visiblePools.some(p => p.category === 8), false)
  assert.equal(res.visibleTrackPools.some(p => p.category === 8), false)

  const limited = res.visiblePools.find(p => p.category === 1)
  assert.equal(limited.totalPulls, 23)
  assert.equal(limited.currentPity, 2)
  assert.deepEqual(limited.fiveStars.map(x => x.pity), [5, 3, 13])
  assert.equal(limited.fiveStars[0].tier, 'good')
  assert.equal(limited.fiveStars[0].isLucky, true)

  assert.equal(res.fiveStarSummary.find(x => x.name === '涂山小玉')?.count, 3)
  assert.equal(res.fiveStarSummary.find(x => x.name === '佩佩')?.count, 1)
  assert.equal(res.fiveStarSummary.length, 2)

  const badgeLabels = res.badges.map(b => b.label)
  assert.ok(badgeLabels.includes('十连2金'))
  assert.ok(badgeLabels.includes('一往情深'))
  assert.equal(badgeLabels.includes('新手福星'), false)
})

test('analyzeCharacterGacha puts spirit five-stars under a separate summary below characters', () => {
  const gacha = [
    {
      record_id: 'c1',
      category: 1,
      item_id: 101010,
      item_type: 1,
      reward_index: 1,
      gacha_time_raw: 100,
      time: '2026-11-29T19:00:00+08:00',
    },
    {
      record_id: 's1',
      category: 2,
      item_id: 10122,
      item_type: 9,
      reward_index: 1,
      gacha_time_raw: 200,
      time: '2026-11-29T20:00:00+08:00',
    },
    {
      record_id: 's2',
      category: 2,
      item_id: 10122,
      item_type: 9,
      reward_index: 1,
      gacha_time_raw: 300,
      time: '2026-11-29T21:00:00+08:00',
    },
  ]
  const res = analyzeCharacterGacha({
    format: 'yoyo-data',
    account: { uid: 1, nickname: 't' },
    gacha,
  }, {
    heroMap: { 101010: { name: '涂山小玉', rarityStars: 5 } },
    spiritMap: { 10122: { name: '花之舞', rarityStars: 5 } },
  })
  assert.equal(res.fiveStarSummary.length, 1)
  assert.equal(res.fiveStarSummary[0].name, '涂山小玉')
  assert.equal(res.fiveStarSpiritSummary.length, 1)
  assert.equal(res.fiveStarSpiritSummary[0].name, '花之舞')
  assert.equal(res.fiveStarSpiritSummary[0].count, 2)
  assert.equal(res.spiritFiveCount, 2)
  assert.equal(res.visibleSpiritPools.length, 1)
  assert.equal(res.visibleSpiritPools[0].category, 2)
  assert.equal(res.visibleSpiritPools[0].fiveStarCount, 2)
  // 轨迹顺序：限定角色 → 限定灵子（常驻角色插在限定灵子之后）
  assert.deepEqual(res.visibleTrackPools.map(p => p.key), ['limited', 'spirit_limited'])
})

test('visibleTrackPools places limited spirit above standard character', () => {
  const gacha = [
    {
      record_id: 'c-std',
      category: 9,
      item_id: 107003,
      item_type: 1,
      item_name: '阿比',
      stars: 5,
      reward_index: 1,
      gacha_time_raw: 1,
      time: '2026-11-01T00:00:00+08:00',
    },
    {
      record_id: 'c-lim',
      category: 1,
      item_id: 101010,
      item_type: 1,
      item_name: '涂山小玉',
      stars: 5,
      reward_index: 1,
      gacha_time_raw: 2,
      time: '2026-11-02T00:00:00+08:00',
    },
    {
      record_id: 's-lim',
      category: 2,
      item_id: 10122,
      item_type: 9,
      item_name: '花之舞',
      stars: 5,
      reward_index: 1,
      gacha_time_raw: 3,
      time: '2026-11-03T00:00:00+08:00',
    },
    {
      record_id: 's-std',
      category: 10,
      item_id: 10050,
      item_type: 9,
      item_name: '魂引',
      stars: 3,
      reward_index: 1,
      gacha_time_raw: 4,
      time: '2026-11-04T00:00:00+08:00',
    },
  ]
  const res = analyzeCharacterGacha({
    format: 'yoyo-data',
    account: { uid: 1, nickname: 't' },
    gacha,
  })
  assert.deepEqual(
    res.visibleTrackPools.map(p => p.key),
    ['limited', 'spirit_limited', 'standard', 'spirit_standard'],
  )
  assert.equal(res.visibleTrackPools.find(p => p.key === 'standard').currentPity, 0)
})

test('buildUnboundTip includes binding instructions and tool download hints', () => {
  const noUid = buildUnboundTip({ hasUid: false, downloadUrls: [], rulePrefix: '~' })
  assert.match(noUid, /账号数据/)
  assert.match(noUid, /~导入数据/)
  assert.doesNotMatch(noUid, /绑定UID/)

  const withUrl = buildUnboundTip({
    hasUid: true,
    uid: '1481802317',
    downloadUrls: ['http://127.0.0.1:2536/yoyo/download/yoyo-gate.exe'],
    rulePrefix: '~',
  })
  assert.match(withUrl, /1481802317/)
  assert.match(withUrl, /yoyo-gate\.exe/)
  assert.match(withUrl, /~抽卡记录/)
})
