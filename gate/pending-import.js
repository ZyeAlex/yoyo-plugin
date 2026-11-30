/**
 * ~导入数据 待回执：记录用户请求半小时，collect 成功后回复原消息，并发送 UID 总览面板
 */
import path from 'node:path'

const TTL_MS = 30 * 60 * 1000

/** @type {Map<string, { qq: string, message_id: string, group_id: string, isGroup: boolean, self_id: string, expires: number }>} */
const pending = new Map()

function pruneExpired(now = Date.now()) {
  for (const [key, rec] of pending) {
    if (!rec || rec.expires <= now) pending.delete(key)
  }
}

/**
 * 记录用户刚发的 ~导入数据（或同义指令）
 * @param {*} e Yunzai 消息事件
 */
export function rememberImportRequest(e) {
  const qq = String(e?.user_id || '').trim()
  const message_id = String(e?.message_id || '').trim()
  if (!qq || !message_id) return false

  pruneExpired()
  pending.set(qq, {
    qq,
    message_id,
    group_id: e?.group_id != null ? String(e.group_id) : '',
    isGroup: !!e?.isGroup,
    self_id: e?.self_id != null ? String(e.self_id) : '',
    expires: Date.now() + TTL_MS,
  })
  return true
}

/**
 * 取出并清除待回执（过期或不存在返回 null）
 * @param {string|number} qq
 */
export function takeImportRequest(qq) {
  pruneExpired()
  const key = String(qq || '').trim()
  if (!key) return null
  const rec = pending.get(key)
  if (!rec) return null
  pending.delete(key)
  if (rec.expires <= Date.now()) return null
  return rec
}

export function buildImportSuccessText({ uid, nickname = '' } = {}) {
  const uidText = String(uid || '').trim()
  const nick = String(nickname || '').trim()
  return nick
    ? `数据导入成功\nUID：${uidText}（${nick}）`
    : `数据导入成功\nUID：${uidText}`
}

function pickBot(selfId) {
  if (selfId && Bot?.[selfId]) return Bot[selfId]
  return Bot
}

function resolveSendTarget(rec) {
  const bot = pickBot(rec.self_id)
  if (rec.isGroup && rec.group_id) {
    const gid = /^\d+$/.test(rec.group_id) ? Number(rec.group_id) : rec.group_id
    return (
      bot?.pickGroup?.(gid) ||
      bot?.pickGroup?.(rec.group_id) ||
      Bot?.pickGroup?.(gid) ||
      Bot?.pickGroup?.(rec.group_id) ||
      null
    )
  }
  return (
    bot?.pickFriend?.(rec.qq) ||
    bot?.pickFriend?.(Number(rec.qq)) ||
    Bot?.pickFriend?.(rec.qq) ||
    null
  )
}

async function createSyntheticEvent(rec, target) {
  const e = {
    user_id: /^\d+$/.test(rec.qq) ? Number(rec.qq) : rec.qq,
    self_id: rec.self_id,
    isGroup: !!rec.isGroup,
    group_id: rec.group_id || undefined,
    reply: async (msg) => target.sendMsg(msg),
  }
  try {
    const runtimePath = path.join(process.cwd(), 'lib/plugins/runtime.js')
    const Runtime = (await import(runtimePath)).default
    e.runtime = new Runtime(e)
  } catch (err) {
    logger?.warn?.(`[yoyo-plugin][gate] 创建 runtime 失败: ${err?.message || err}`)
    return null
  }
  return e
}

async function sendUidPanelAfterImport(rec, uid) {
  const uidText = String(uid || '').trim()
  if (!uidText) return false

  const [
    { default: setting },
    { default: game },
    { default: render, buildPanelKey },
    { loadUidData },
    { buildUidPanel },
  ] = await Promise.all([
    import('#setting'),
    import('#game'),
    import('#render'),
    import('../utils/gacha/analyze.js'),
    import('../utils/panel/uid-panel.js'),
  ])

  const uidData = loadUidData(uidText, setting.yunzaiPath)
  if (!uidData) return false

  const target = resolveSendTarget(rec)
  if (!target?.sendMsg) return false

  const e = await createSyntheticEvent(rec, target)
  if (!e?.runtime?.render) return false

  const view = buildUidPanel(uidData, {
    heroMap: game.heros,
    spirits: game.spirits,
  })
  await render(e, 'panel/index', view, {
    cache: 'panel',
    cacheKey: buildPanelKey(uidText, 'panel/index'),
  })
  return true
}

/**
 * collect 成功后：若该 QQ 半小时内发过 ~导入数据，则回复原消息并发送面板
 * @returns {Promise<boolean>}
 */
export async function notifyImportSuccess(qq, { uid, nickname = '' } = {}) {
  const rec = takeImportRequest(qq)
  if (!rec?.message_id) return false

  const text = buildImportSuccessText({ uid, nickname })
  const payload = typeof segment?.reply === 'function'
    ? [segment.reply(rec.message_id), text]
    : text

  try {
    const target = resolveSendTarget(rec)
    if (!target?.sendMsg) {
      logger?.warn?.(
        `[yoyo-plugin][gate] 无法回复导入成功：${rec.isGroup ? `pickGroup(${rec.group_id})` : `pickFriend(${rec.qq})`} 不可用`,
      )
      return false
    }
    await target.sendMsg(payload)

    try {
      await sendUidPanelAfterImport(rec, uid)
    } catch (err) {
      logger?.warn?.(`[yoyo-plugin][gate] 导入成功后面板发送失败: ${err?.message || err}`)
    }
    return true
  } catch (err) {
    logger?.warn?.(`[yoyo-plugin][gate] 回复导入成功失败: ${err?.message || err}`)
    return false
  }
}
