import os from 'os'
import cfg from '../../../../lib/config/config.js'
import setting from '../setting.js'
import {
  GATE_PROBE_SUBPATH,
  consumeProbeChallenge,
  extractLocalIpsFromInterfaces,
  isLoopbackHost,
  joinRemoteIp,
  normalizeBase,
  selectPrimaryPanelBase,
} from './panel-url-core.js'

export { GATE_PROBE_SUBPATH, normalizeBase }

const REMOTE_IP_CACHE_KEY = 'yoyo:panel:remote-ips'
const REMOTE_IP_TTL = 3600

function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '')
  return (
    isLoopbackHost(h) ||
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|169\.254\.|198\.1[89]\.)/.test(h) ||
    /^(fc|fd|fe80)/.test(h)
  )
}

/** 本机可用局域网 IP（优先真实网卡与 RFC1918 私网 IPv4） */
export function getLocalIps(port) {
  try {
    return extractLocalIpsFromInterfaces(os.networkInterfaces(), port)
  } catch (err) {
    logger?.debug?.(`[yoyo-plugin] 获取本机 IP 失败: ${err.message}`)
    return [`127.0.0.1${port ? `:${port}` : ''}`]
  }
}

async function fetchRemoteIps() {
  try {
    const cached = await redis.get(REMOTE_IP_CACHE_KEY)
    if (cached) {
      const parsed = JSON.parse(cached)
      if (Array.isArray(parsed) && parsed.length) return parsed
    }
  } catch {}

  const ips = []
  try {
    const res = await fetch('http://v4.ip.zxinc.org/info.php?type=json', {
      signal: AbortSignal.timeout(4000),
    })
    if (res.ok) {
      const body = await res.json()
      const ip = String(body?.data?.myip || '').trim()
      if (body?.code === 0 && ip) ips.push(ip)
    }
  } catch {}

  if (!ips.length) {
    try {
      const res = await fetch('https://4.ipw.cn', {
        signal: AbortSignal.timeout(3000),
      })
      if (res.ok) {
        const ip = (await res.text()).trim()
        if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) ips.push(ip)
      }
    } catch {}
  }

  if (ips.length) {
    try {
      await redis.set(REMOTE_IP_CACHE_KEY, JSON.stringify(ips), { EX: REMOTE_IP_TTL })
    } catch {}
  }
  return ips
}

/**
 * 读取插件配置里的外网访问地址（CF Tunnel / 反代 / 自定义域名）
 *
 * 兼容模式：旧键 chatPanelPublicUrl 读到后自动迁移到 yoyoPanelPublicUrl 并落盘。
 * TODO(v1.0): 下个正式版删除旧键兼容（见 docs/13-gacha-record.md §5.2）
 *
 * @returns {string} 规范化后的基址，未配置返回 ''
 */
function getConfiguredPublicBase(port) {
  try {
    const pluginCfg = setting.reloadConfig() || {}

    // 兼容模式：旧键迁移（读到旧键就迁移，无论新键是否存在）
    const legacy = String(pluginCfg.chatPanelPublicUrl ?? '').trim()
    if (legacy) {
      const current = String(pluginCfg.yoyoPanelPublicUrl ?? '').trim()
      if (!current) {
        pluginCfg.yoyoPanelPublicUrl = legacy
        logger?.info?.(
          '[yoyo-plugin] 兼容模式：已把 chatPanelPublicUrl 迁移为 yoyoPanelPublicUrl（下个版本将移除兼容）',
        )
      } else {
        logger?.warn?.(
          '[yoyo-plugin] 检测到旧键 chatPanelPublicUrl 与新键并存，已删除旧键并保留 yoyoPanelPublicUrl',
        )
      }
      // 无论哪种情况都删掉旧键，避免残留
      delete pluginCfg.chatPanelPublicUrl
      setting.config = pluginCfg
      setting.setData('config/config', pluginCfg)
      // 不要在迁移后立刻 reloadConfig：会把刚删的旧键从旧磁盘内容读回来
    }

    const raw = String(pluginCfg.yoyoPanelPublicUrl || '').trim()
    if (!raw) return ''
    return normalizeBase(raw, port) || ''
  } catch {
    return ''
  }
}

/**
 * Express 处理：GET /yoyo/gate/probe?n=<nonce>
 * 用于服务端自回环检测本机公网 IP:端口 是否真实映射到当前进程
 */
export function handleGateProbe(req, res) {
  const echo = consumeProbeChallenge(req.query?.n)
  if (!echo) {
    res.status(404).type('json').send({ ok: false })
    return
  }
  res.status(200).type('json').send({ ok: true, echo })
}

let inflightPrimaryPromise = null

/**
 * 解析唯一可用网络基址：
 *   1. 配置了 yoyoPanelPublicUrl → 直接用它（kind = 'custom'）
 *   2. 公网自回环探测可达 → 用外网地址（kind = 'wan'）
 *   3. 非公网 → 用内网地址（kind = 'lan'）
 *
 * @returns {Promise<{ baseUrl: string, kind: 'custom' | 'wan' | 'lan' }>}
 */
export async function resolvePrimaryPanelBase() {
  if (inflightPrimaryPromise) return inflightPrimaryPromise
  inflightPrimaryPromise = (async () => {
    const server = cfg?.server || {}
    const port = Number(server.port) || 2536

    const publicBase = getConfiguredPublicBase(port)
    if (publicBase) {
      return { baseUrl: publicBase, kind: 'custom' }
    }

    const remoteBases = []
    const pushRemoteCandidate = (candidate) => {
      if (!candidate) return
      try {
        const host = new URL(candidate).hostname
        if (isPrivateHost(host)) return
        if (!remoteBases.includes(candidate)) remoteBases.push(candidate)
      } catch {}
    }

    if (server.https?.url) {
      pushRemoteCandidate(normalizeBase(server.https.url, server.https.port || port))
    }
    if (server.url) {
      pushRemoteCandidate(normalizeBase(server.url, port))
    }
    for (const ip of await fetchRemoteIps()) {
      pushRemoteCandidate(joinRemoteIp(ip, port))
    }

    const localBases = getLocalIps(port).map(ip => `http://${ip}`.replace('http://http://', 'http://'))

    return selectPrimaryPanelBase({
      publicBase: '',
      remoteBases,
      localBases,
      port,
    })
  })().finally(() => {
    inflightPrimaryPromise = null
  })
  return inflightPrimaryPromise
}

/**
 * 解析面板基址（兼容旧调用签名，只返回唯一选中的有效网络地址）
 *
 * @returns {Promise<{ custom: string[], local: string[], remote: string[], all: string[], primary: string, kind: 'custom'|'wan'|'lan' }>}
 */
export async function resolvePanelBaseUrls() {
  const { baseUrl, kind } = await resolvePrimaryPanelBase()
  const custom = kind === 'custom' ? [baseUrl] : []
  const remote = kind === 'wan' ? [baseUrl] : []
  const local = kind === 'lan' ? [baseUrl] : []
  return { custom, local, remote, all: [baseUrl], primary: baseUrl, kind }
}

/** Yunzai HTTP 上的 yoyo 配置面板地址（同步启动日志用，不含异步外网探测） */
export function getYoyoPanelUrl() {
  const server = cfg?.server || {}
  const port = Number(server.port) || 2536

  // 配了自定义外网域名就优先用它
  const publicBase = getConfiguredPublicBase(port)
  if (publicBase) return `${publicBase}/yoyo/basic`

  const configured = normalizeBase(server.url, port)
  if (configured && !isLoopbackHost(new URL(configured).hostname)) {
    return `${configured}/yoyo/basic`
  }

  const local = getLocalIps(port).map(ip => `http://${ip}`)
  if (local.length) return `${local[0]}/yoyo/basic`

  return `${configured || `http://127.0.0.1:${port}`}/yoyo/basic`
}

/** 获取首选局域网基址（供内网直连兜底） */
export function resolveLocalPanelBase() {
  const port = Number(cfg?.server?.port) || 2536
  const ip = getLocalIps(port)[0]
  return ip ? `http://${ip}`.replace('http://http://', 'http://') : `http://127.0.0.1:${port}`
}

/** #悠悠登录：按唯一网络基址生成单条带 token 的登录地址 */
export async function buildPanelLoginUrlLines(token) {
  const { baseUrl } = await resolvePrimaryPanelBase()
  const suffix = `?token=${encodeURIComponent(token)}`
  return [`${baseUrl.replace(/\/$/, '')}/yoyo/basic${suffix}`]
}
