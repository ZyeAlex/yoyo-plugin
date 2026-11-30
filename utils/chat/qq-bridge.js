/**
 * QQ 动态桥：仅本机 HTTP，供 Chat Brain 按需查本群成员。
 * 挂载于 Bot.express → /yoyo/qq/*
 */
import express from 'express'
import cfg from '../../../../lib/config/config.js'

const ROOT = '/yoyo/qq'
const ROSTER_TTL_MS = 10 * 60 * 1000
const SELF_TTL_MS = 10 * 60 * 1000

/** @type {Map<string, { expires: number, data: any }>} */
const cache = new Map()

function cacheGet(key) {
  const hit = cache.get(key)
  if (!hit) return null
  if (Date.now() > hit.expires) {
    cache.delete(key)
    return null
  }
  return hit.data
}

function cacheSet(key, data, ttlMs) {
  cache.set(key, { expires: Date.now() + ttlMs, data })
}

export function invalidateGroup(groupId) {
  const gid = String(groupId || '').trim()
  if (!gid) return
  for (const key of [...cache.keys()]) {
    if (key.includes(`:${gid}:`) || key.endsWith(`:${gid}`)) cache.delete(key)
  }
}

function isLocal(req) {
  const ip = String(req.socket?.remoteAddress || req.ip || '')
  return (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip === '::ffff:127.0.0.1' ||
    ip.endsWith('127.0.0.1')
  )
}

function json(res, code, data = {}, message = 'ok') {
  // 业务 code 可走 0；HTTP status 必须 100–599
  const http = code === 0 ? 200 : code >= 100 && code < 600 ? code : 500
  res.type('json').status(http).send({ code, message, data })
}

function pickBot(botId) {
  const id = String(botId || '').trim()
  if (id) {
    if (Bot?.[id]) return Bot[id]
    const n = Number(id)
    if (Number.isFinite(n) && Bot?.[n]) return Bot[n]
  }
  if (typeof Bot?.pickBot === 'function' && id) {
    try {
      const b = Bot.pickBot(id) || Bot.pickBot(Number(id))
      if (b) return b
    } catch {}
  }
  // 单账号时 Bot 本身常挂 sendApi
  if (typeof Bot?.sendApi === 'function') return Bot
  return Bot
}

/** Yunzai masterQQ → 纯数字 QQ 列表 */
export function listMasters() {
  let raw = []
  try {
    raw = cfg?.masterQQ || []
  } catch {
    raw = []
  }
  if (!Array.isArray(raw)) raw = [raw]
  return raw
    .map((x) => String(x ?? '').trim())
    .filter((x) => /^\d+$/.test(x))
}

function normalizeMember(raw = {}) {
  const m = raw?.data && typeof raw.data === 'object' ? raw.data : raw
  const userId = String(m.user_id ?? m.userId ?? '').trim()
  let role = String(m.role || 'member').toLowerCase()
  if (role !== 'owner' && role !== 'admin') role = 'member'
  return {
    user_id: userId,
    nickname: String(m.nickname || m.nick || '').trim(),
    card: String(m.card || m.group_card || '').trim(),
    role,
    title: String(m.title || m.special_title || '').trim(),
  }
}

function memberCard(m) {
  if (!m?.user_id) return null
  return {
    user_id: m.user_id,
    nickname: m.nickname || '',
    card: m.card || '',
    display: m.card || m.nickname || m.user_id,
    role: m.role || 'member',
    title: m.title || '',
  }
}

async function fetchMember(bot, groupId, userId) {
  const gid = Number(groupId) || groupId
  const uid = Number(userId) || userId
  if (typeof bot?.sendApi === 'function') {
    try {
      const res = await bot.sendApi('get_group_member_info', {
        group_id: gid,
        user_id: uid,
        no_cache: false,
      })
      const m = normalizeMember(res)
      if (m?.user_id) return m
    } catch (err) {
      logger?.debug?.(`[yoyo-qq-bridge] member_info: ${err?.message || err}`)
    }
  }
  try {
    const g = bot.pickGroup?.(gid) || bot.pickGroup?.(String(groupId))
    const mem = g?.pickMember?.(uid) || g?.pickMember?.(String(userId))
    if (mem) {
      const info = typeof mem.getInfo === 'function' ? await mem.getInfo() : mem
      const m = normalizeMember(info || mem)
      if (m?.user_id) return m
    }
  } catch {}
  // roster 兜底（含 bot 自己）
  try {
    const roster = await fetchRoster(bot, groupId)
    const hit = roster.find((m) => m.user_id === String(userId))
    if (hit) return hit
  } catch {}
  return null
}

async function fetchRoster(bot, groupId) {
  const key = `roster:${String(groupId)}`
  const hit = cacheGet(key)
  if (hit) return hit

  const gidNum = Number(groupId)
  const gid = Number.isFinite(gidNum) ? gidNum : groupId
  let list = []

  // 优先走 pickGroup.getMemberMap（适配器已封装）
  try {
    const g =
      bot.pickGroup?.(gid) ||
      bot.pickGroup?.(String(groupId)) ||
      Bot?.pickGroup?.(gid) ||
      Bot?.pickGroup?.(String(groupId))
    if (g?.getMemberMap) {
      const map = await g.getMemberMap()
      if (map instanceof Map) {
        for (const [, info] of map) list.push(normalizeMember(info))
      }
    }
  } catch (err) {
    logger?.debug?.(`[yoyo-qq-bridge] getMemberMap: ${err?.message || err}`)
  }

  if (!list.length && typeof bot?.sendApi === 'function') {
    try {
      const res = await bot.sendApi('get_group_member_list', { group_id: gid })
      const arr = res?.data || res || []
      if (Array.isArray(arr)) list = arr.map(normalizeMember).filter((m) => m.user_id)
    } catch (err) {
      logger?.warn?.(`[yoyo-qq-bridge] member_list: ${err?.message || err}`)
    }
  }

  // 缓存空结果也短 TTL，避免超时风暴
  cacheSet(key, list, list.length ? ROSTER_TTL_MS : 30_000)
  return list
}

export async function getSelfRole(botId, groupId) {
  const gid = String(groupId || '').trim()
  const bid = String(botId || '').trim()
  if (!gid || !bid) return null
  const key = `self:${bid}:${gid}`
  const hit = cacheGet(key)
  if (hit) return hit
  const bot = pickBot(bid)
  const m = await fetchMember(bot, gid, bid)
  if (!m) return null
  const card = memberCard(m)
  cacheSet(key, card, SELF_TTL_MS)
  return card
}

/** 同步读缓存；未命中返回 null */
export function peekSelfRole(botId, groupId) {
  const key = `self:${String(botId)}:${String(groupId)}`
  return cacheGet(key)
}

export function warmSelfRole(botId, groupId) {
  getSelfRole(botId, groupId).catch(() => {})
}

function scoreMatch(m, q) {
  const qq = (m.user_id || '').toLowerCase()
  const nick = (m.nickname || '').toLowerCase()
  const card = (m.card || '').toLowerCase()
  const display = (m.card || m.nickname || '').toLowerCase()
  if (!q) return 0
  if (qq === q) return 100
  if (display === q || nick === q || card === q) return 90
  if (qq.includes(q)) return 70
  if (display.includes(q) || nick.includes(q) || card.includes(q)) return 60
  return 0
}

export async function findMembers(botId, groupId, query, limit = 5) {
  const qRaw = String(query || '').trim()
  const q = qRaw.toLowerCase()
  const lim = Math.min(Math.max(Number(limit) || 5, 1), 5)
  const bot = pickBot(botId)
  const roster = await fetchRoster(bot, groupId)

  if (/^(群主|owner)$/i.test(qRaw)) {
    return roster.filter((m) => m.role === 'owner').slice(0, lim).map(memberCard)
  }
  if (/^(主人|master)$/i.test(qRaw)) {
    const masters = new Set(listMasters())
    return roster
      .filter((m) => masters.has(m.user_id))
      .slice(0, lim)
      .map(memberCard)
  }
  if (/^(管理|管理员|admin)$/i.test(qRaw)) {
    return roster
      .filter((m) => m.role === 'owner' || m.role === 'admin')
      .slice(0, lim)
      .map(memberCard)
  }

  return roster
    .map((m) => ({ m, s: scoreMatch(m, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, lim)
    .map((x) => memberCard(x.m))
    .filter(Boolean)
}

export async function whoMember(botId, groupId, { userId = '', query = '' } = {}) {
  const qRaw = String(query || '').trim()
  const uid = String(userId || '').trim()
  const bot = pickBot(botId)

  if (/^(群主|owner)$/i.test(qRaw) || (!uid && /群主/.test(qRaw))) {
    const found = await findMembers(botId, groupId, '群主', 1)
    return found[0] || null
  }
  if (/^(主人|master)$/i.test(qRaw)) {
    const masters = listMasters()
    if (!masters.length) return null
    const m = await fetchMember(bot, groupId, masters[0])
    const card = memberCard(m) || {
      user_id: masters[0],
      nickname: '',
      card: '',
      display: masters[0],
      role: 'member',
      title: '',
    }
    return { ...card, is_master: true, masters }
  }
  if (uid) {
    const m = await fetchMember(bot, groupId, uid)
    const card = memberCard(m)
    if (card) {
      const masters = new Set(listMasters())
      if (masters.has(card.user_id)) card.is_master = true
    }
    return card
  }
  if (qRaw) {
    const found = await findMembers(botId, groupId, qRaw, 1)
    return found[0] || null
  }
  return null
}

function listBotGroups(bot) {
  const seen = new Set()
  const items = []
  const push = (id, name, role = '') => {
    const gid = String(id ?? '').trim()
    if (!gid || seen.has(gid)) return
    seen.add(gid)
    items.push({
      group_id: gid,
      group_name: String(name || gid).trim() || gid,
      self_role: role || '',
    })
  }
  try {
    const map = typeof bot?.getGroupMap === 'function' ? bot.getGroupMap() : bot?.gl
    if (map instanceof Map) {
      for (const [id, info] of map) {
        push(info?.group_id ?? id, info?.group_name || info?.groupName || info?.name)
      }
    }
  } catch {}
  try {
    if (typeof Bot?.getGroupArray === 'function') {
      for (const info of Bot.getGroupArray() || []) {
        push(info?.group_id ?? info?.groupId, info?.group_name || info?.groupName || info?.name)
      }
    }
  } catch {}
  return items
}

export function registerQqBridge() {
  if (!Bot?.express) {
    logger?.warn?.('[yoyo-qq-bridge] Bot.express 不可用，跳过注册')
    return
  }
  if (Bot.express._yoyoQqBridge) return
  Bot.express._yoyoQqBridge = true

  const router = express.Router()
  router.use((req, res, next) => {
    if (!isLocal(req)) return json(res, 403, {}, 'localhost only')
    next()
  })

  router.get('/self', async (req, res) => {
    try {
      const botId = String(req.query.bot_id || '')
      const groupId = String(req.query.group_id || '')
      const card = await getSelfRole(botId, groupId)
      if (!card) return json(res, 404, {}, 'not found')
      return json(res, 0, { member: card, masters: listMasters() })
    } catch (err) {
      return json(res, 500, {}, err?.message || 'error')
    }
  })

  router.get('/member', async (req, res) => {
    try {
      const botId = String(req.query.bot_id || '')
      const groupId = String(req.query.group_id || '')
      const userId = String(req.query.user_id || '')
      const card = await whoMember(botId, groupId, { userId })
      if (!card) return json(res, 404, {}, 'not found')
      return json(res, 0, { member: card })
    } catch (err) {
      return json(res, 500, {}, err?.message || 'error')
    }
  })

  router.get('/find', async (req, res) => {
    try {
      const botId = String(req.query.bot_id || '')
      const groupId = String(req.query.group_id || '')
      const q = String(req.query.q || '')
      const limit = Number(req.query.limit || 5)
      const members = await findMembers(botId, groupId, q, limit)
      return json(res, 0, { members, q })
    } catch (err) {
      return json(res, 500, {}, err?.message || 'error')
    }
  })

  router.get('/who', async (req, res) => {
    try {
      const botId = String(req.query.bot_id || '')
      const groupId = String(req.query.group_id || '')
      const userId = String(req.query.user_id || '')
      const q = String(req.query.q || req.query.query || '')
      const card = await whoMember(botId, groupId, { userId, query: q })
      if (!card) return json(res, 404, {}, 'not found')
      return json(res, 0, { member: card })
    } catch (err) {
      return json(res, 500, {}, err?.message || 'error')
    }
  })

  router.get('/groups', async (req, res) => {
    try {
      const botId = String(req.query.bot_id || '')
      const bot = pickBot(botId)
      return json(res, 0, { groups: listBotGroups(bot).slice(0, 40) })
    } catch (err) {
      return json(res, 500, {}, err?.message || 'error')
    }
  })

  router.get('/masters', (_req, res) => {
    return json(res, 0, { masters: listMasters() })
  })

  router.post('/invalidate', express.json({ limit: '32kb' }), (req, res) => {
    const gid = String(req.body?.group_id || req.query.group_id || '')
    invalidateGroup(gid)
    return json(res, 0, { invalidated: gid })
  })

  /** 本机验收：向群发一条文本（走 Bot.pickGroup） */
  router.post('/send_text', express.json({ limit: '64kb' }), async (req, res) => {
    try {
      const botId = String(req.body?.bot_id || '')
      const groupId = String(req.body?.group_id || '')
      const text = String(req.body?.text || '').trim()
      if (!groupId || !text) return json(res, 400, {}, 'group_id and text required')
      const bot = pickBot(botId)
      const gid = Number(groupId) || groupId
      const g = bot.pickGroup?.(gid) || bot.pickGroup?.(String(groupId))
      if (!g?.sendMsg) return json(res, 500, {}, 'pickGroup.sendMsg unavailable')
      const ret = await g.sendMsg(text)
      return json(res, 0, { sent: true, result: ret || null })
    } catch (err) {
      return json(res, 500, {}, err?.message || 'error')
    }
  })

  router.post('/mute', express.json({ limit: '32kb' }), async (req, res) => {
    try {
      const botId = String(req.body?.bot_id || '')
      const groupId = String(req.body?.group_id || '')
      const userId = String(req.body?.user_id || '')
      let duration = Number(req.body?.duration ?? 600)
      if (!Number.isFinite(duration) || duration < 0) duration = 600
      duration = Math.min(Math.floor(duration), 2592000)
      const guard = await assertCanPunish(botId, groupId, userId)
      if (!guard.ok) return json(res, 403, { reason: guard.reason }, guard.reason)
      const bot = pickBot(botId)
      const gid = Number(groupId) || groupId
      const uid = Number(userId) || userId
      if (typeof bot?.sendApi !== 'function') {
        return json(res, 500, {}, 'sendApi unavailable')
      }
      await bot.sendApi('set_group_ban', {
        group_id: gid,
        user_id: uid,
        duration,
      })
      return json(res, 0, { muted: true, user_id: String(userId), duration })
    } catch (err) {
      return json(res, 500, {}, err?.message || 'error')
    }
  })

  router.post('/kick', express.json({ limit: '32kb' }), async (req, res) => {
    try {
      const botId = String(req.body?.bot_id || '')
      const groupId = String(req.body?.group_id || '')
      const userId = String(req.body?.user_id || '')
      const rejectAddRequest = Boolean(req.body?.reject_add_request)
      const guard = await assertCanPunish(botId, groupId, userId)
      if (!guard.ok) return json(res, 403, { reason: guard.reason }, guard.reason)
      const bot = pickBot(botId)
      const gid = Number(groupId) || groupId
      const uid = Number(userId) || userId
      if (typeof bot?.sendApi !== 'function') {
        return json(res, 500, {}, 'sendApi unavailable')
      }
      await bot.sendApi('set_group_kick', {
        group_id: gid,
        user_id: uid,
        reject_add_request: rejectAddRequest,
      })
      return json(res, 0, { kicked: true, user_id: String(userId) })
    } catch (err) {
      return json(res, 500, {}, err?.message || 'error')
    }
  })

  Bot.express.use(ROOT, router)
  logger?.info?.(`[yoyo-qq-bridge] mounted ${ROOT}`)
}

const ROLE_RANK = { member: 0, admin: 1, owner: 2 }

/** 桥侧硬保护：不可罚主人/自己/更高或同级管理 */
async function assertCanPunish(botId, groupId, userId) {
  const uid = String(userId || '').trim()
  const bid = String(botId || '').trim()
  if (!uid || !bid || !groupId) return { ok: false, reason: 'missing_ids' }
  if (uid === bid) return { ok: false, reason: 'cannot_punish_self' }
  const masters = new Set(listMasters())
  if (masters.has(uid)) return { ok: false, reason: 'cannot_punish_master' }
  const self = await getSelfRole(bid, groupId)
  const target = await whoMember(bid, groupId, { userId: uid })
  if (!self?.role) return { ok: false, reason: 'bot_not_admin' }
  const selfRank = ROLE_RANK[self.role] ?? 0
  if (selfRank < 1) return { ok: false, reason: 'bot_not_admin' }
  const targetRank = ROLE_RANK[target?.role || 'member'] ?? 0
  if (targetRank >= selfRank) return { ok: false, reason: 'target_rank_too_high' }
  return { ok: true, reason: '' }
}

/** 群成员变动时失效 roster（薄监听，失败忽略） */
export function registerQqBridgeEvents() {
  try {
    Bot?.on?.('notice.group.increase', (e) => invalidateGroup(e?.group_id))
    Bot?.on?.('notice.group.decrease', (e) => invalidateGroup(e?.group_id))
    Bot?.on?.('notice.group.admin', (e) => invalidateGroup(e?.group_id))
  } catch (err) {
    logger?.debug?.(`[yoyo-qq-bridge] events: ${err?.message || err}`)
  }
}
