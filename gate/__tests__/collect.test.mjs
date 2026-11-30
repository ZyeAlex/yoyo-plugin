import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

// gate-collect 依赖 #setting；本测只验证 env upsert 与 collect 落盘的纯逻辑副本
function upsertEnvLines(raw, updates) {
  const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n')
  const seen = new Set()
  const out = lines.map(line => {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=/)
    if (!m) return line
    const key = m[1]
    if (!(key in updates)) return line
    seen.add(key)
    return `${key}=${updates[key]}`
  })
  for (const [key, value] of Object.entries(updates)) {
    if (seen.has(key)) continue
    out.push(`${key}=${value}`)
  }
  let text = out.join('\n')
  if (!text.endsWith('\n')) text += '\n'
  return text
}

test('upsertEnvLines updates SERVER/TOKEN and keeps other keys', () => {
  const raw = [
    'YOYO_GATE_SECONDS=3600',
    'YOYO_GATE_IDLE=25',
    'YOYO_GATE_SERVER=',
    'YOYO_GATE_TOKEN=',
    '',
  ].join('\n')
  const next = upsertEnvLines(raw, {
    YOYO_GATE_SERVER: 'http://1.2.3.4:2536/yoyo/gate/collect',
    YOYO_GATE_TOKEN: 'abc123',
  })
  assert.match(next, /YOYO_GATE_SECONDS=3600/)
  assert.match(next, /YOYO_GATE_SERVER=http:\/\/1\.2\.3\.4:2536\/yoyo\/gate\/collect/)
  assert.match(next, /YOYO_GATE_TOKEN=abc123/)
})

test('parseYoyoData + saveUidData works for collect payload shape', async () => {
  // 直接测 gacha 落盘（与 collect 相同路径）
  const { parseYoyoData, saveUidData } = await import('../../utils/gacha/analyze.js')
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yoyo-gate-collect-'))
  try {
    const payload = {
      format: 'yoyo-data',
      schema_version: 1,
      resource_version: '1',
      account: { player_id: 999001, nickname: 't', level: 1 },
      characters: [],
      items: [],
      gacha: [
        {
          record_id: '1',
          category: 9,
          item_id: 1,
          item_type: 1,
          item_name: 'x',
          stars: 4,
          reward_index: 0,
          gacha_time_raw: 1,
          time: '2026-01-01T00:00:00+08:00',
        },
      ],
    }
    const parsed = parseYoyoData(payload)
    const saved = saveUidData(parsed.uid, parsed, tmp)
    assert.equal(saved.addedCount, 1)
    assert.ok(fs.existsSync(path.join(tmp, 'data/yoyo-plugin/data/uid/999001/data.json')))
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
