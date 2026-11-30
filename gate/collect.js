/**
 * yoyo-gate 远端上传：POST /yoyo/gate/collect
 * 打包时把 SERVER/TOKEN 注入产物，不改可提交的 gate/build/.env 模板
 */
import crypto from 'node:crypto'
import setting from '#setting'
import { resolvePanelBaseUrls } from '../utils/panel/panel-url.js'
import { parseYoyoData, saveUidData } from '../utils/gacha/analyze.js'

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

/**
 * 解析打进 exe 的上传 URL（优先自定义/公网，再内网）
 * @returns {Promise<string>}
 */
export async function resolveGateCollectUrl() {
  const override = String(setting.reloadConfig()?.chatGateUploadUrl || '').trim()
  if (override) {
    if (/\/yoyo\/gate\/collect\/?$/i.test(override)) return override.replace(/\/$/, '')
    return `${override.replace(/\/$/, '')}${GATE_COLLECT_PATH}`
  }
  const { all } = await resolvePanelBaseUrls()
  const base = (all && all[0]) || 'http://127.0.0.1:2536'
  return `${String(base).replace(/\/$/, '')}${GATE_COLLECT_PATH}`
}

/**
 * 打包注入参数（不写磁盘 .env）
 * @returns {Promise<{ serverUrl: string, token: string }>}
 */
export async function resolveGatePackInject() {
  const token = ensureGateUploadToken()
  const serverUrl = await resolveGateCollectUrl()
  return { serverUrl, token }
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
 * Express 处理：校验 token → 落盘 UID 数据
 * 约定：HTTP 2xx 成功（gate 客户端）
 */
export function handleGateCollect(req, res) {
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
    logger?.info?.(
      `[yoyo-plugin][gate] collect uid=${parsed.uid} +${saved.addedCount} gacha total=${saved.totalCount}`,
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
      },
    })
  } catch (err) {
    logger?.error?.(`[yoyo-plugin][gate] collect failed: ${err.message}`)
    res.status(400).type('json').send({
      ok: false,
      message: err.message || 'collect failed',
    })
  }
}
