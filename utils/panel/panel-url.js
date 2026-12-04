import os from 'os'
import cfg from '../../../../lib/config/config.js'
import setting from '../setting.js'

const REMOTE_IP_CACHE_KEY = 'yoyo:panel:remote-ips'
const REMOTE_IP_TTL = 86400

function isLoopbackHost(hostname) {
  const h = String(hostname || '').toLowerCase()
  return h === 'localhost' || h === '127.0.0.1' || h === '::1'
}

/**
 * 规范化基址
 *
 * @param {string} urlOrHost 完整 URL 或裸主机名
 * @param {number} [port] 仅在「裸主机名」或非默认端口时补端口；
 *   显式写了协议（如 CF Tunnel 的 https://yoyo.example.com）则按标准端口处理，
 *   不再补本地端口——CF 会把 443 映射到本地 2536。
 */
function normalizeBase(urlOrHost, port) {
  const raw = String(urlOrHost || '').trim()
  if (!raw) return null

  const hasScheme = /^https?:\/\//i.test(raw)
  let base = hasScheme ? raw : `http://${raw}`
  base = base.replace(/\/+$/, '')
  try {
    const u = new URL(base)
    const defaultPort = u.protocol === 'https:' ? '443' : '80'
    // 保留路径（反代常带子路径，如 https://a.com/yoyo）
    const pathPart = u.pathname && u.pathname !== '/' ? u.pathname.replace(/\/+$/, '') : ''

    // 显式协议 + 未写端口：视为标准端口（CF Tunnel / 反代场景，不补本地端口）
    if (hasScheme && !u.port) return `${u.protocol}//${u.host}${pathPart}`
    if (!u.port && port) return `${u.protocol}//${u.hostname}:${port}${pathPart}`
    if (u.port === defaultPort) return `${u.protocol}//${u.hostname}${pathPart}`
    return `${u.protocol}//${u.host}${pathPart}`
  } catch {
    return null
  }
}

/** 本机可用 IP（参考锅巴 getLocalIps） */
export function getLocalIps(port) {
  const ips = []
  const portSuffix = port ? `:${port}` : ''
  try {
    const networks = os.networkInterfaces()
    for (const [name, wlans] of Object.entries(networks)) {
      if (!wlans) continue
      for (const wlan of wlans) {
        if (name === 'lo' || name === 'docker0') continue
        if (wlan.address.slice(0, 2) === 'fe' || wlan.address.slice(0, 2) === 'fc') continue
        if (['127.0.0.1', '::1'].includes(wlan.address)) continue
        if (wlan.family === 'IPv6') {
          ips.push(`[${wlan.address}]${portSuffix}`)
        } else {
          ips.push(`${wlan.address}${portSuffix}`)
        }
      }
    }
  } catch (err) {
    logger?.debug?.(`[yoyo-plugin] 获取本机 IP 失败: ${err.message}`)
  }
  if (!ips.length) ips.push(`127.0.0.1${portSuffix}`)
  return ips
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
      signal: AbortSignal.timeout(5000),
    })
    if (res.ok) {
      const body = await res.json()
      if (body?.code === 0 && body?.data?.myip) ips.push(body.data.myip)
    }
  } catch {}

  if (ips.length) {
    try {
      await redis.set(REMOTE_IP_CACHE_KEY, JSON.stringify(ips), { EX: REMOTE_IP_TTL })
    } catch {}
  }
  return ips
}

function joinRemoteIp(ip, port) {
  if (/^https?:\/\//i.test(ip)) return ip.replace(/\/$/, '')
  if (ip.includes(':') && !ip.startsWith('[')) {
    return `http://[${ip}]${port ? `:${port}` : ''}`
  }
  return `http://${ip}${port ? `:${port}` : ''}`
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
    const cfg = setting.reloadConfig() || {}

    // 兼容模式：旧键迁移（读到旧键就迁移，无论新键是否存在）
    const legacy = String(cfg.chatPanelPublicUrl ?? '').trim()
    if (legacy) {
      const current = String(cfg.yoyoPanelPublicUrl ?? '').trim()
      if (!current) {
        cfg.yoyoPanelPublicUrl = legacy
        logger?.info?.(
          '[yoyo-plugin] 兼容模式：已把 chatPanelPublicUrl 迁移为 yoyoPanelPublicUrl（下个版本将移除兼容）',
        )
      } else {
        logger?.warn?.(
          '[yoyo-plugin] 检测到旧键 chatPanelPublicUrl 与新键并存，已删除旧键并保留 yoyoPanelPublicUrl',
        )
      }
      // 无论哪种情况都删掉旧键，避免残留
      delete cfg.chatPanelPublicUrl
      setting.config = cfg
      setting.setData('config/config', cfg)
      // 不要在迁移后立刻 reloadConfig：会把刚删的旧键从旧磁盘内容读回来
    }

    const raw = String(cfg.yoyoPanelPublicUrl || '').trim()
    if (!raw) return ''
    return normalizeBase(raw, port) || ''
  } catch {
    return ''
  }
}

/**
 * 解析面板基址
 *
 * 优先级：
 *   1. 插件配置 yoyoPanelPublicUrl（外网自定义域名，配了就只用它）
 *   2. 云崽 server.url / https.url（非回环）
 *   3. 自动探测的公网 IP
 *   4. 局域网 IP
 *
 * @returns {Promise<{ custom: string[], local: string[], remote: string[], all: string[] }>}
 */
export async function resolvePanelBaseUrls() {
  const server = cfg?.server || {}
  const port = Number(server.port) || 2536
  const configured = normalizeBase(server.url, port)

  const custom = []
  const local = []
  const remote = []

  // 插件自己的外网域名优先级最高；配了就不再显示探测到的公网 IP
  const publicBase = getConfiguredPublicBase(port)
  if (publicBase) {
    custom.push(publicBase)
  } else {
    if (configured && !isLoopbackHost(new URL(configured).hostname)) {
      custom.push(configured)
    }
    if (server.https?.url) {
      const httpsBase = normalizeBase(server.https.url, server.https.port || port)
      if (httpsBase && !isLoopbackHost(new URL(httpsBase).hostname)) {
        custom.push(httpsBase)
      }
    }
  }

  for (const ip of getLocalIps(port)) {
    local.push(`http://${ip}`.replace('http://http://', 'http://'))
  }

  // 已配置自定义域名时，不再探测公网 IP（家用宽带下 IP 会变，显示出来只会误导）
  if (!publicBase) {
    for (const ip of await fetchRemoteIps()) {
      remote.push(joinRemoteIp(ip, port))
    }
  }

  const all = []
  const seen = new Set()
  for (const list of [custom, remote, local]) {
    for (const base of list) {
      if (!base || seen.has(base)) continue
      seen.add(base)
      all.push(base)
    }
  }

  if (!all.length) {
    all.push(configured || `http://127.0.0.1:${port}`)
  }

  return { custom, local, remote, all }
}

/** Yunzai HTTP 上的 yoyo 配置面板地址（同步，不含外网探测） */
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

  const local = getLocalIps(port).map((ip) => `http://${ip}`)
  if (local.length) return `${local[0]}/yoyo/basic`

  return `${configured || `http://127.0.0.1:${port}`}/yoyo/basic`
}

/** #悠悠登录：生成带 token 的地址列表文案 */
export async function buildPanelLoginUrlLines(token) {
  const { custom, local, remote, all } = await resolvePanelBaseUrls()
  const suffix = `?token=${encodeURIComponent(token)}`
  const lines = []

  const pushSection = (title, bases) => {
    if (!bases?.length) return
    lines.push(`${title}：`)
    for (const base of bases) {
      lines.push(`${base.replace(/\/$/, '')}/yoyo/basic${suffix}`)
    }
  }

  // 配了自定义域名时，custom 就是外网地址，避免出现两个标题
  const port = Number(cfg?.server?.port) || 2536
  const publicBase = getConfiguredPublicBase(port)
  pushSection(publicBase ? '外网地址' : '自定义地址', custom)
  if (!publicBase) pushSection('外网地址', remote)
  pushSection('内网地址', local)

  if (!lines.length) {
    lines.push('登录地址：')
    lines.push(`${all[0].replace(/\/$/, '')}/yoyo/basic${suffix}`)
  }

  return lines
}
