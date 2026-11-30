import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  parseYoyoData,
  mergeGachaRecords,
  loadUidData,
  saveUidData,
  analyzeCharacterGacha,
  buildUnboundTip,
} from '../analyze.js'

const GACHA_SAMPLE = [
  {
    record_id: '123377587750174998',
    pool_id: 9001,
    pool_name: '角色常驻',
    category: 9,
    category_name: '角色常驻',
    item_id: 102001,
    item_type: 1,
    item_name: '莉莉',
    rarity_raw: 3,
    stars: 4,
    reward_index: 0,
    gacha_time_raw: 1795951683,
    time: '2026-11-29T19:28:03+08:00',
    verified: true,
  },
  ...Array.from({ length: 10 }, (_, idx) => ({
    record_id: '123377871218016376',
    pool_id: 1001,
    pool_name: '弦定观测',
    category: 1,
    category_name: '弦定观测',
    item_id: idx === 0 ? 10200 : 10050,
    item_type: 9,
    item_name: idx === 0 ? '未来之星' : '魂引',
    rarity_raw: idx === 0 ? 3 : 2,
    stars: idx === 0 ? 4 : 3,
    reward_index: idx,
    gacha_time_raw: 1795951749,
    time: '2026-11-29T19:29:09+08:00',
    verified: true,
  })),
]

const REAL_SAMPLE = {
  format: 'yoyo-data',
  schema_version: 1,
  resource_version: '2302423',
  account: {
    player_id: 1481802317,
    nickname: '子叶',
    level: 5,
    created_ts: 1795974319,
    last_login_ts: 1795974444,
  },
  characters: [{ id: 101010, name: '涂山小玉' }],
  items: [{ id: 10050, count: 12 }],
  gacha: GACHA_SAMPLE,
}

test('parseYoyoData parses yoyo-data and rejects invalid input', () => {
  const parsed = parseYoyoData(JSON.stringify(REAL_SAMPLE))
  assert.equal(parsed.uid, '1481802317')
  assert.equal(parsed.nickname, '子叶')
  assert.equal(parsed.gacha.length, 11)
  assert.equal(parsed.characters.length, 1)
  assert.equal(parsed.items.length, 1)
  assert.equal(parsed.resource_version, '2302423')

  assert.throws(() => parseYoyoData('not-json'), /JSON/)
  assert.throws(() => parseYoyoData({ format: 'yoyo-gacha', gacha: [] }), /yoyo-data/)
  assert.throws(() => parseYoyoData({ format: 'yoyo-data', account: { player_id: 1 } }), /gacha/)
  assert.throws(
    () => parseYoyoData({ format: 'yoyo-data', account: {}, gacha: [] }),
    /player_id/,
  )
})

test('mergeGachaRecords deduplicates by record_id + reward_index and preserves chronological order', () => {
  const first = GACHA_SAMPLE.slice(0, 6)
  const second = GACHA_SAMPLE.slice(3)
  const merged = mergeGachaRecords(first, second)
  assert.equal(merged.gacha.length, 11)
  assert.equal(merged.addedCount, 5)
  assert.equal(merged.gacha[0].record_id, '123377587750174998')
  assert.equal(merged.gacha[1].reward_index, 0)
  assert.equal(merged.gacha[10].reward_index, 9)
})

test('saveUidData and loadUidData persist under data/uid/<uid>/data.json', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yoyo-uid-data-'))
  try {
    assert.equal(loadUidData('1481802317', tmpRoot), null)

    const res1 = saveUidData('1481802317', REAL_SAMPLE, tmpRoot)
    assert.equal(res1.addedCount, 11)
    assert.equal(res1.totalCount, 11)
    assert.ok(res1.filePath.endsWith(path.join('uid', '1481802317', 'data.json')))

    const res2 = saveUidData('1481802317', REAL_SAMPLE, tmpRoot)
    assert.equal(res2.addedCount, 0)
    assert.equal(res2.totalCount, 11)

    const loaded = loadUidData('1481802317', tmpRoot)
    assert.equal(loaded.uid, '1481802317')
    assert.equal(loaded.nickname, '子叶')
    assert.equal(loaded.gacha.length, 11)
    assert.equal(loaded.characters.length, 1)
    assert.equal(loaded.items.length, 1)
    assert.equal(loaded.account.level, 5)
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
      reward_index: 0,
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
      reward_index: 0,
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
    reward_index: 0,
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
      reward_index: idx,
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
      reward_index: 0,
      gacha_time_raw: t++,
      time: '2026-11-29T19:15:00+08:00',
    })
  }

  const res = analyzeCharacterGacha({
    format: 'yoyo-data',
    account: { player_id: 1481802317, nickname: '子叶' },
    gacha,
  })
  assert.equal(res.totalPulls, 23 + 7)
  assert.equal(res.fiveStarCount, 4)
  assert.equal(res.limitedFiveCount, 3)
  assert.equal(res.standardFiveCount, 1)

  const limited = res.visiblePools.find(p => p.category === 1)
  assert.equal(limited.totalPulls, 23)
  assert.equal(limited.currentPity, 2)
  assert.deepEqual(limited.fiveStars.map(x => x.pity), [5, 3, 13])
  assert.equal(limited.fiveStars[0].tier, 'good')
  assert.equal(limited.fiveStars[0].isLucky, true)

  assert.equal(res.fiveStarSummary[0].name, '涂山小玉')
  assert.equal(res.fiveStarSummary[0].count, 3)
  assert.equal(res.fiveStarSummary[1].name, '佩佩')
  assert.equal(res.fiveStarSummary[1].count, 1)

  const badgeLabels = res.badges.map(b => b.label)
  assert.ok(badgeLabels.includes('十连2金'))
  assert.ok(badgeLabels.includes('一往情深'))
  assert.ok(badgeLabels.includes('新手福星'))
})

test('analyzeCharacterGacha puts spirit five-stars under a separate summary below characters', () => {
  const gacha = [
    {
      record_id: 'c1',
      category: 1,
      item_id: 101010,
      item_type: 1,
      item_name: '涂山小玉',
      stars: 5,
      reward_index: 0,
      gacha_time_raw: 100,
      time: '2026-11-29T19:00:00+08:00',
    },
    {
      record_id: 's1',
      category: 2,
      pool_name: '羁点观测',
      item_id: 10122,
      item_type: 9,
      item_name: '花之舞',
      stars: 5,
      reward_index: 0,
      gacha_time_raw: 200,
      time: '2026-11-29T20:00:00+08:00',
    },
    {
      record_id: 's2',
      category: 2,
      item_id: 10122,
      item_type: 9,
      item_name: '花之舞',
      stars: 5,
      reward_index: 0,
      gacha_time_raw: 300,
      time: '2026-11-29T21:00:00+08:00',
    },
  ]
  const res = analyzeCharacterGacha({
    format: 'yoyo-data',
    account: { player_id: 1, nickname: 't' },
    gacha,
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
