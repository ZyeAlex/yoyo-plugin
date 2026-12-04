/**
 * yoyo-gate 远端上传：POST /yoyo/gate/collect
 * 打包时把 SERVER/TOKEN 注入产物，不改可提交的 gate/build/.env 模板
 */
import crypto from 'node:crypto'
import setting from '#setting'
import { GATE_NET } from './pack.js'
import { resolvePanelBaseUrls } from '../utils/panel/panel-url.js'
import { parseYoyoData, saveUidData } from '../utils/gacha/analyze.js'
import { clearPanelCache } from '../utils/renderCache.js'

export const GATE_COLLECT_PATH = '/yoyo/gate/collect'

/** 读取或生成并持久化上传 Token */
export function ensureGateUploadToken() {
  const cfg = setting.reloadConfig()
  let token = String(cfg.chatGateUploadToken || '').trim()
  if (token) return token
  token = crypto.randomBytes(24).toString('hex')
  cfg.chatGateUploadToken = token
  setting.config = cfg
  setting.setData('config/config', cfg)
  logger?.info?.('[yoyo-plugin][gate] 已生成 chatGateUploadToken')
  return token
}

export function getGateUploadToken() {
  return String(setting.reloadConfig()?.chatGateUploadToken || '').trim()
}

/** 把基址或完整 URL 规范化成 collect URL */
function toCollectUrl(raw) {
  const value = String(raw || '').trim()
  if (!value) return ''
  if (/\/yoyo\/gate\/collect(\?|$)/i.test(value)) return value.replace(/\/$/, '')
  return `${value.replace(/\/$/, '')}${GATE_COLLECT_PATH}`
}

/**
 * 解析打进 exe 的上传 URL
 *
 * 外网包（wan）：chatGateUploadUrl > 插件配置 chatPanelPublicUrl > 自动探测公网基址
 * 内网包（lan）：chatGateUploadUrlLan > 局域网基址
 *
 * @param {{ net?: 'wan'|'lan' }} [opts]
 * @returns {Promise<string>}
 */
export async function resolveGateCollectUrl(opts = {}) {
  const net = opts.net === GATE_NET.LAN ? GATE_NET.LAN : GATE_NET.WAN
  const cfg = setting.reloadConfig() || {}

  const override = String(
    net === GATE_NET.LAN ? cfg.chatGateUploadUrlLan || '' : cfg.chatGateUploadUrl || '',
  ).trim()
  if (override) return toCollectUrl(override)

  const { custom, remote, local } = await resolvePanelBaseUrls()
  const candidates = net === GATE_NET.LAN ? local : [...custom, ...remote]
  const base = candidates.find(Boolean) || 'http://127.0.0.1:2536'
  return `${String(base).replace(/\/$/, '')}${GATE_COLLECT_PATH}`
}

/**
 * 打包注入参数（不写磁盘 .env）
 * @param {{ qq?: string|number, net?: 'wan'|'lan' }} [opts]
 *   qq：请求采集的 QQ，写入 collect URL 的 ?qq=，上传后自动绑定
 *   net：wan = 外网包（默认），lan = 内网包
 * @returns {Promise<{ serverUrl: string, token: string, qq: string, net: 'wan'|'lan' }>}
 */
export async function resolveGatePackInject(opts = {}) {
  const token = ensureGateUploadToken()
  const net = opts.net === GATE_NET.LAN ? GATE_NET.LAN : GATE_NET.WAN
  let serverUrl = await resolveGateCollectUrl({ net })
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
