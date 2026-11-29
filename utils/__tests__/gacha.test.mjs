import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  parseGachaPayload,
  mergeGachaRecords,
  loadUidGacha,
  saveUidGacha,
  analyzeCharacterGacha,
  buildUnboundTip,
} from '../gacha.js'

const REAL_SAMPLE = {
  format: 'yoyo-gacha',
  schema_version: 1,
  player_id: 1481802317,
  nickname: '子叶',
  records: [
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
  ],
}

test('parseGachaPayload parses valid yoyo-gacha JSON and rejects invalid input', () => {
  const parsed = parseGachaPayload(JSON.stringify(REAL_SAMPLE))
  assert.equal(parsed.uid, '1481802317')
  assert.equal(parsed.nickname, '子叶')
  assert.equal(parsed.records.length, 11)

  assert.throws(() => parseGachaPayload('not-json'), /JSON/)
  assert.throws(() => parseGachaPayload({ format: 'other', records: [] }), /yoyo-gacha/)
  assert.throws(() => parseGachaPayload({ format: 'yoyo-gacha' }), /records/)
})

test('mergeGachaRecords deduplicates by record_id + reward_index and preserves chronological order', () => {
  const first = REAL_SAMPLE.records.slice(0, 6)
  const second = REAL_SAMPLE.records.slice(3)
  const merged = mergeGachaRecords(first, second)
  assert.equal(merged.records.length, 11)
  assert.equal(merged.addedCount, 5)
  assert.equal(merged.records[0].record_id, '123377587750174998')
  assert.equal(merged.records[1].reward_index, 0)
  assert.equal(merged.records[10].reward_index, 9)
})

test('saveUidGacha and loadUidGacha persist and incrementally merge per UID', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yoyo-gacha-test-'))
  try {
    assert.equal(loadUidGacha('1481802317', tmpDir), null)

    const res1 = saveUidGacha('1481802317', REAL_SAMPLE, tmpDir)
    assert.equal(res1.addedCount, 11)
    assert.equal(res1.totalCount, 11)

    // Re-importing the exact same payload adds 0 duplicates
    const res2 = saveUidGacha('1481802317', REAL_SAMPLE, tmpDir)
    assert.equal(res2.addedCount, 0)
    assert.equal(res2.totalCount, 11)

    const loaded = loadUidGacha('1481802317', tmpDir)
    assert.equal(loaded.uid, '1481802317')
    assert.equal(loaded.nickname, '子叶')
    assert.equal(loaded.records.length, 11)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('analyzeCharacterGacha handles 0 five-stars cleanly using real 11-pull sample', () => {
  const result = analyzeCharacterGacha({
    uid: '1481802317',
    nickname: '子叶',
    records: REAL_SAMPLE.records,
  })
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
  const records = []
  let t = 1795950000

  // 20 pulls in weapon pool (category 2) -> MUST be excluded
  for (let i = 0; i < 20; i++) {
    records.push({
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

  // Limited character pool (category 1):
  // Pull 1..12 = 3*, Pull 13 = 5* 涂山小玉 (13抽, 小欧/good)
  // Then a 10-pull (same record_id) with TWO 5* at reward_index 2 (3抽) and 7 (5抽) -> 十连2金!
  // Plus 2 leftover pulls after second 5* -> currentPity = 2
  for (let i = 0; i < 12; i++) {
    records.push({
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
  records.push({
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

  // 10-pull with double gold at index 2 and index 7
  const tenTime = t++
  for (let idx = 0; idx < 10; idx++) {
    const isGold = idx === 2 || idx === 7
    records.push({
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

  // Beginner pool (category 8): 7 pulls -> 5* 佩佩 at pull 7
  for (let i = 0; i < 7; i++) {
    const isGold = i === 6
    records.push({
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

  const res = analyzeCharacterGacha({ uid: '1481802317', nickname: '子叶', records })
  // Weapon pool 20 pulls must NOT be included
  assert.equal(res.totalPulls, 23 + 7)
  assert.equal(res.fiveStarCount, 4)
  assert.equal(res.limitedFiveCount, 3)
  assert.equal(res.standardFiveCount, 1)

  const limited = res.visiblePools.find(p => p.category === 1)
  assert.equal(limited.totalPulls, 23)
  assert.equal(limited.currentPity, 2)
  assert.deepEqual(limited.fiveStars.map(x => x.pity), [5, 3, 13]) // newest first
  assert.equal(limited.fiveStars[0].tier, 'good')
  assert.equal(limited.fiveStars[0].isLucky, true)

  // Summary counts: 涂山小玉 x3, 佩佩 x1
  assert.equal(res.fiveStarSummary[0].name, '涂山小玉')
  assert.equal(res.fiveStarSummary[0].count, 3)
  assert.equal(res.fiveStarSummary[1].name, '佩佩')
  assert.equal(res.fiveStarSummary[1].count, 1)

  // Badges should contain 十连2金, 一往情深, 新手福星
  const badgeLabels = res.badges.map(b => b.label)
  assert.ok(badgeLabels.includes('十连2金'))
  assert.ok(badgeLabels.includes('一往情深'))
  assert.ok(badgeLabels.includes('新手福星'))
})

test('buildUnboundTip includes binding instructions and download link placeholder', () => {
  const noUid = buildUnboundTip({ hasUid: false, downloadUrl: '', rulePrefix: '~' })
  assert.match(noUid, /未绑定/)
  assert.match(noUid, /~绑定UID/)
  assert.match(noUid, /~导入抽卡/)
  assert.match(noUid, /待补充/)

  const withUrl = buildUnboundTip({ hasUid: true, uid: '1481802317', downloadUrl: 'https://example.com/dl', rulePrefix: '~' })
  assert.match(withUrl, /1481802317/)
  assert.match(withUrl, /https:\/\/example\.com\/dl/)
})
