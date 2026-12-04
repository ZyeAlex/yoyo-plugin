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
      schema_version: 2,
      resource_version: '1',
      account: { uid: 999001, nickname: 't', level: 1 },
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
          reward_index: 1,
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

/* ---------------------------------------------------------------
 * 兼容模式（下个版本删除）：旧键 chatGateUploadToken / chatPanelPublicUrl
 * 这里复刻迁移规则，锁定「读到旧键就写回新键并删除旧键」的行为。
 * 实现见 gate/collect.js migrateLegacyToken() 与
 * utils/panel/panel-url.js getConfiguredPublicBase()。
 * ------------------------------------------------------------- */

const NEW_TOKEN_KEY = 'yoyoGateUploadToken'
const LEGACY_TOKEN_KEY = 'chatGateUploadToken'

/** 复刻 migrateLegacyToken：返回迁移后的配置副本 */
function migrateLegacyToken(cfg) {
  const legacy = String(cfg[LEGACY_TOKEN_KEY] ?? '').trim()
  if (!legacy) return { ...cfg, keptNew: false, migrated: false }
  const current = String(cfg[NEW_TOKEN_KEY] ?? '').trim()
  if (current) {
    const next = { ...cfg }
    delete next[LEGACY_TOKEN_KEY]
    return { ...next, keptNew: true, migrated: true }
  }
  const next = { ...cfg, [NEW_TOKEN_KEY]: legacy }
  delete next[LEGACY_TOKEN_KEY]
  return { ...next, keptNew: false, migrated: true }
}

test('兼容模式：旧键迁移到新键并删除旧键', () => {
  const out = migrateLegacyToken({ [LEGACY_TOKEN_KEY]: 'abc123' })
  assert.equal(out[NEW_TOKEN_KEY], 'abc123')
  assert.equal(LEGACY_TOKEN_KEY in out, false)
  assert.equal(out.migrated, true)
  assert.equal(out.keptNew, false)
})

test('兼容模式：新旧键并存时保留新值、删除旧键', () => {
  const out = migrateLegacyToken({
    [NEW_TOKEN_KEY]: 'new-token',
    [LEGACY_TOKEN_KEY]: 'old-token',
  })
  assert.equal(out[NEW_TOKEN_KEY], 'new-token')
  assert.equal(LEGACY_TOKEN_KEY in out, false)
  assert.equal(out.migrated, true)
  assert.equal(out.keptNew, true)
})

test('兼容模式：没有旧键时不动配置', () => {
  const out = migrateLegacyToken({ [NEW_TOKEN_KEY]: 'keep' })
  assert.equal(out[NEW_TOKEN_KEY], 'keep')
  assert.equal(out.migrated, false)
})

test('兼容模式：空字符串旧键视为未设置', () => {
  const out = migrateLegacyToken({ [LEGACY_TOKEN_KEY]: '   ' })
  assert.equal(NEW_TOKEN_KEY in out, false)
  assert.equal(out.migrated, false)
})

test('兼容模式：旧键迁移后 token 值保持不变（避免已下发采集器 401）', () => {
  const token = '8f9bacb6a49e3099974935e9778016980c68b7a36fc2bae1'
  const out = migrateLegacyToken({ [LEGACY_TOKEN_KEY]: token })
  assert.equal(out[NEW_TOKEN_KEY], token)
})

test('formatImportForwardMessages 生成合并转发：含专属 QQ 警告，且下载链接单独成一条记录', async () => {
  const { formatImportForwardMessages } = await import('../../utils/user.js')
  const url = 'http://1.2.3.4:2536/yoyo/download/yoyo-gate.exe?t=abcdef'
  const { title, messages } = formatImportForwardMessages({
    qq: '3265046126',
    nick: '幻梦',
    version: '0.99-beta.4',
    url,
    rulePrefix: '~',
  })

  assert.equal(title, '蓝色星原采集器（v0.99-beta.4）')
  assert.equal(messages.length, 3)
  assert.equal(
    messages[0],
    [
      '蓝色星原需要使用采集器才能查数据',
      '- 仅供 幻梦(3265046126) 本人使用，勿使用他人采集器',
      '- 链接半小时内有效，请复制到浏览器下载',
      '- 采集器可长期使用，后续更新数据仅需在启动游戏前打开采集器即可',
    ].join('\n'),
  )
  // 第 2 条记录必须严格只是纯 URL，不夹带任何说明文字
  assert.equal(messages[1], url)
  assert.match(messages[2], /~寒悠悠面板/)
  assert.match(messages[2], /~抽卡记录/)
  assert.doesNotMatch(messages[2], /~更新面板/)
})
