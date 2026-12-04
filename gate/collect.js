/**
 * yoyo-gate 远端上传：POST /yoyo/gate/collect
 * 打包时把 SERVER/TOKEN 注入产物，不改可提交的 gate/build/.env 模板
 */
import crypto from 'node:crypto'
import setting from '#setting'
import { GATE_NET } from './pack.js'
import { resolveLocalPanelBase, resolvePrimaryPanelBase } from '../utils/panel/panel-url.js'
import { parseYoyoData, saveUidData } from '../utils/gacha/analyze.js'
import { clearPanelCache } from '../utils/renderCache.js'

export const GATE_COLLECT_PATH = '/yoyo/gate/collect'

/** 新键名 */
export const GATE_TOKEN_KEY = 'yoyoGateUploadToken'
/**
 * @deprecated 兼容模式：旧键名，读到后自动迁移到 {@link GATE_TOKEN_KEY}
 * TODO(v1.0): 下个正式版删除此兼容逻辑（见 docs/13-gacha-record.md §5.2）
 */
const LEGACY_TOKEN_KEY = 'chatGateUploadToken'

/**
 * 把旧键 chatGateUploadToken 迁移到 yoyoGateUploadToken 并落盘
 *
 * 只要读到旧键就迁移（即使新键已存在），避免旧键长期残留。
 * 新键已有值时优先保留新值，仅删除旧键。
 *
 * @param {Record<string, any>} cfg
 * @returns {{ migrated: boolean, keptNew: boolean }}
 */
function migrateLegacyToken(cfg) {
  const legacy = String(cfg[LEGACY_TOKEN_KEY] ?? '').trim()
  if (!legacy) return { migrated: false, keptNew: false }

  const current = String(cfg[GATE_TOKEN_KEY] ?? '').trim()
  if (current) {
    // 新键已有值：保留新值，只清掉旧键
    delete cfg[LEGACY_TOKEN_KEY]
    setting.config = cfg
    setting.setData('config/config', cfg)
    logger?.warn?.(
      `[yoyo-plugin][gate] 检测到旧键 ${LEGACY_TOKEN_KEY} 与新键并存，已删除旧键并保留 ${GATE_TOKEN_KEY}`,
    )
    return { migrated: true, keptNew: true }
  }

  cfg[GATE_TOKEN_KEY] = legacy
  delete cfg[LEGACY_TOKEN_KEY]
  setting.config = cfg
  setting.setData('config/config', cfg)
  logger?.info?.(
    `[yoyo-plugin][gate] 兼容模式：已把 ${LEGACY_TOKEN_KEY} 迁移为 ${GATE_TOKEN_KEY}（下个版本将移除兼容）`,
  )
  return { migrated: true, keptNew: false }
}

/**
 * 读取或生成并持久化上传 Token
 *
 * 旧版键名 chatGateUploadToken 会自动迁移到 yoyoGateUploadToken，
 * 避免升级后已下发的采集器因 token 变化而 401。
 */
export function ensureGateUploadToken() {
  const cfg = setting.reloadConfig()

  // 兼容模式：先迁移旧键（无论新键是否存在）
  migrateLegacyToken(cfg)

  const token = String(cfg[GATE_TOKEN_KEY] || '').trim()
  if (token) return token

  const fresh = crypto.randomBytes(24).toString('hex')
  cfg[GATE_TOKEN_KEY] = fresh
  setting.config = cfg
  setting.setData('config/config', cfg)
  logger?.info?.(`[yoyo-plugin][gate] 已生成 ${GATE_TOKEN_KEY}`)
  return fresh
}

export function getGateUploadToken() {
  const cfg = setting.reloadConfig() || {}
  // 兼容模式：迁移尚未发生（没打包过）时也要能校验旧值，否则刚升级会 401
  return String(cfg[GATE_TOKEN_KEY] || cfg[LEGACY_TOKEN_KEY] || '').trim()
}

/**
 * 解析打进 exe 的上传 URL
 *
 * 默认自动判定唯一网络：
 *   1. yoyoPanelPublicUrl
 *   2. 公网自回环探测可达 → 外网地址
 *   3. 非公网 → 内网地址
 *
 * @param {{ net?: 'wan'|'lan', baseUrl?: string }} [opts]
 * @returns {Promise<string>}
 */
export async function resolveGateCollectUrl(opts = {}) {
  let base = String(opts.baseUrl || '').trim()
  if (!base) {
    if (opts.net === GATE_NET.LAN) {
      base = resolveLocalPanelBase()
    } else {
      const resolved = await resolvePrimaryPanelBase()
      base = resolved.baseUrl
    }
  }
  return `${String(base || 'http://127.0.0.1:2536').replace(/\/$/, '')}${GATE_COLLECT_PATH}`
}

/**
 * 打包注入参数（不写磁盘 .env）
 * @param {{ qq?: string|number, net?: 'wan'|'lan', baseUrl?: string }} [opts]
 *   qq：请求采集的 QQ，写入 collect URL 的 ?qq=，上传后自动绑定
 * @returns {Promise<{ serverUrl: string, token: string, qq: string, net: 'wan'|'lan' }>}
 */
export async function resolveGatePackInject(opts = {}) {
  const token = ensureGateUploadToken()
  const net = opts.net === GATE_NET.LAN ? GATE_NET.LAN : GATE_NET.WAN
  let serverUrl = await resolveGateCollectUrl({ net: opts.net, baseUrl: opts.baseUrl })
  const qq = String(opts.qq ?? '').trim()
  if (qq) {
    const u = new URL(serverUrl)
    u.searchParams.set('qq', qq)
    serverUrl = u.toString()
  }
  return { serverUrl, token, qq, net }
}

function extractBearer(req) {
  const h = String(req.headers?.authorization || '')
  const m = h.match(/^Bearer\s+(.+)$/i)
  if (m) return m[1].trim()
  const q = req.query?.token
  if (q != null && String(q).trim()) return String(q).trim()
  return ''
}

/**
 * Express 处理：校验 token → 落盘 UID 数据 → 可选绑定 QQ
 * 约定：HTTP 2xx 成功（gate 客户端）
 */
export async function handleGateCollect(req, res) {
  try {
    const expected = getGateUploadToken()
    if (!expected) {
      res.status(503).type('json').send({
        ok: false,
        message: 'server token not configured',
      })
      return
    }
    const got = extractBearer(req)
    if (!got || got !== expected) {
      res.status(401).type('json').send({
        ok: false,
        message: 'unauthorized',
      })
      return
    }

    const body = req.body
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).type('json').send({
        ok: false,
        message: 'body must be a JSON object',
      })
      return
    }

    const parsed = parseYoyoData(body)
    const saved = saveUidData(parsed.uid, parsed, setting.yunzaiPath)
    clearPanelCache(String(parsed.uid))
    const qq = String(req.query?.qq || body?.qq || '').trim()
    let boundQq = ''
    if (/^\d{5,15}$/.test(qq)) {
      try {
        const user = (await import('../utils/user.js')).default
        await user.bindUids(null, qq, parsed.uid)
        boundQq = qq
        logger?.info?.(`[yoyo-plugin][gate] bound qq=${qq} → uid=${parsed.uid}`)
      } catch (err) {
        logger?.warn?.(`[yoyo-plugin][gate] bind qq=${qq} failed: ${err.message}`)
      }
    }
    logger?.info?.(
      `[yoyo-plugin][gate] collect uid=${parsed.uid} +${saved.addedCount} gacha total=${saved.totalCount}` +
        (boundQq ? ` qq=${boundQq}` : ''),
    )
    res.status(200).type('json').send({
      ok: true,
      message: 'ok',
      data: {
        uid: parsed.uid,
        nickname: saved.data.nickname || '',
        added: saved.addedCount,
        total: saved.totalCount,
        characters: saved.data.characters?.length || 0,
        items: saved.data.items?.length || 0,
        qq: boundQq || undefined,
      },
    })

    // 半小时内发过 ~导入数据 的用户：回复原消息（无记录 / 无 qq 则跳过）
    if (/^\d{5,15}$/.test(qq)) {
      const nick = saved.data.nickname || ''
      const uid = parsed.uid
      void import('./pending-import.js')
        .then(({ notifyImportSuccess }) =>
          notifyImportSuccess(qq, { uid, nickname: nick }),
        )
        .catch(err => {
          logger?.warn?.(`[yoyo-plugin][gate] 导入成功回执失败: ${err?.message || err}`)
        })
    }
  } catch (err) {
    logger?.error?.(`[yoyo-plugin][gate] collect failed: ${err.message}`)
    res.status(400).type('json').send({
      ok: false,
      message: err.message || 'collect failed',
    })
  }
}
