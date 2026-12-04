import crypto from 'node:crypto'

export const GATE_PROBE_SUBPATH = '/gate/probe'
export const GATE_PROBE_PATH = '/yoyo/gate/probe'

const PROBE_OK_TTL_MS = 30 * 60 * 1000
const PROBE_FAIL_TTL_MS = 60 * 1000
const PROBE_CHALLENGE_TTL_MS = 8000
const PROBE_TIMEOUT_MS = 2500

/** @type {Map<string, { echo: string, expires: number }>} */
const pendingChallenges = new Map()

/** @type {Map<string, { reachable: boolean, expires: number }>} */
const probeCache = new Map()

export function isLoopbackHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '')
  return (
    !h ||
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h === '::'
  )
}

/**
 * 规范化基址
 *
 * @param {string} urlOrHost 完整 URL 或裸主机名
 * @param {number} [port] 仅在「裸主机名」或非默认端口时补端口；
 *   显式写了协议（如 CF Tunnel 的 https://yoyo.example.com）则按标准端口处理，
 *   不再补本地端口——CF 会把 443 映射到本地 2536。
 */
export function normalizeBase(urlOrHost, port) {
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

export function joinRemoteIp(ip, port) {
  const raw = String(ip || '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) return raw.replace(/\/+$/, '')
  if (raw.includes(':') && !raw.startsWith('[')) {
    return `http://[${raw}]${port ? `:${port}` : ''}`
  }
  return `http://${raw}${port ? `:${port}` : ''}`
}

function isVirtualInterfaceName(name) {
  return /^(lo|docker\d*|br-[0-9a-f]+|veth.*|virbr\d*|cni\d*|flannel.*|cali.*|tun\d*|tap\d*|utun\d*|Mihomo|Clash.*|\s*Meta\s*)$/i.test(
    String(name || ''),
  )
}

function scoreLocalAddress(addr, family) {
  const a = String(addr || '')
  if (family === 'IPv6' || a.includes(':')) return 40
  if (/^192\.168\./.test(a)) return 10
  if (/^10\./.test(a)) return 15
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(a)) return 20
  return 30
}

/**
 * 从 os.networkInterfaces() 结果提取并按局域网可用度排序本机 IP（不含协议头，带可选 :port）
 *
 * @param {Record<string, Array<{ address: string, family: string, internal?: boolean }> | undefined>} networks
 * @param {number} [port]
 * @returns {string[]}
 */
export function extractLocalIpsFromInterfaces(networks, port) {
  const portSuffix = port ? `:${port}` : ''
  const primary = []
  const fallbackVirtual = []

  for (const [name, wlans] of Object.entries(networks || {})) {
    if (!Array.isArray(wlans) || name === 'lo') continue
    const virtualNic = isVirtualInterfaceName(name)

    for (const wlan of wlans) {
      const addr = String(wlan?.address || '').trim()
      if (!addr || wlan?.internal) continue
      if (isLoopbackHost(addr)) continue
      // 排除 IPv6 ULA / link-local（原约定）以及 IPv4 APIPA / Clash Fake-IP
      const lower = addr.toLowerCase()
      if (lower.startsWith('fe') || lower.startsWith('fc') || lower.startsWith('fd')) continue
      if (/^(169\.254\.|198\.1[89]\.|127\.)/.test(addr)) continue

      const formatted =
        wlan.family === 'IPv6' || addr.includes(':')
          ? `[${addr}]${portSuffix}`
          : `${addr}${portSuffix}`
      const item = { formatted, score: scoreLocalAddress(addr, wlan.family) }
      if (virtualNic) fallbackVirtual.push(item)
      else primary.push(item)
    }
  }

  const chosen = primary.length ? primary : fallbackVirtual
  chosen.sort((a, b) => a.score - b.score)

  const seen = new Set()
  const out = []
  for (const { formatted } of chosen) {
    if (seen.has(formatted)) continue
    seen.add(formatted)
    out.push(formatted)
  }

  if (!out.length) out.push(`127.0.0.1${portSuffix}`)
  return out
}

function pruneChallenges(now = Date.now()) {
  for (const [nonce, item] of pendingChallenges) {
    if (!item || item.expires <= now) pendingChallenges.delete(nonce)
  }
}

/**
 * 签发一次性公网回环探测凭据
 * @param {number} [ttlMs]
 * @returns {{ nonce: string, echo: string }}
 */
export function issueProbeChallenge(ttlMs = PROBE_CHALLENGE_TTL_MS) {
  const now = Date.now()
  pruneChallenges(now)
  const nonce = crypto.randomBytes(12).toString('hex')
  const echo = crypto.randomBytes(12).toString('hex')
  pendingChallenges.set(nonce, { echo, expires: now + ttlMs })
  return { nonce, echo }
}

/**
 * 消费并校验回环探测凭据（由 GET /yoyo/gate/probe 调用）
 * @param {string} nonce
 * @returns {string} 匹配则返回对应 echo，否则返回 ''
 */
export function consumeProbeChallenge(nonce) {
  const now = Date.now()
  pruneChallenges(now)
  const key = String(nonce || '').trim()
  if (!key) return ''
  const item = pendingChallenges.get(key)
  if (!item) return ''
  pendingChallenges.delete(key)
  return item.expires > now ? item.echo : ''
}

export function clearProbeCache() {
  probeCache.clear()
}

/**
 * 自回环探测指定外网基址是否真实路由到当前进程
 *
 * @param {string} baseUrl 例如 http://1.2.3.4:2536
 * @param {{
 *   fetchImpl?: typeof fetch,
 *   timeoutMs?: number,
 *   useCache?: boolean,
 *   now?: number,
 * }} [opts]
 * @returns {Promise<boolean>}
 */
export async function probePublicBase(baseUrl, opts = {}) {
  const normalized = String(baseUrl || '').trim().replace(/\/+$/, '')
  if (!normalized) return false

  const useCache = opts.useCache !== false
  const now = opts.now ?? Date.now()
  if (useCache) {
    const hit = probeCache.get(normalized)
    if (hit && hit.expires > now) return hit.reachable
  }

  const fetchFn = opts.fetchImpl || globalThis.fetch
  if (typeof fetchFn !== 'function') return false

  const timeoutMs = opts.timeoutMs ?? PROBE_TIMEOUT_MS
  const { nonce, echo } = issueProbeChallenge(Math.max(timeoutMs + 2000, PROBE_CHALLENGE_TTL_MS))
  const probeUrl = `${normalized}${GATE_PROBE_PATH}?n=${encodeURIComponent(nonce)}`

  let reachable = false
  try {
    const res = await fetchFn(probeUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (res?.ok) {
      const body = await res.json().catch(() => null)
      reachable = Boolean(body?.ok === true && body?.echo === echo)
    }
  } catch {
    reachable = false
  } finally {
    pendingChallenges.delete(nonce)
  }

  if (useCache) {
    probeCache.set(normalized, {
      reachable,
      expires: Date.now() + (reachable ? PROBE_OK_TTL_MS : PROBE_FAIL_TTL_MS),
    })
  }
  return reachable
}

/**
 * 唯一网络基址判定状态机：
 *   1. 配置了 yoyoPanelPublicUrl → 直接用它（custom）
 *   2. 公网候选地址经自回环探测可达 → 用外网地址（wan）
 *   3. 非公网（无公网候选或探测不可达） → 用内网地址（lan）
 *
 * @param {{
 *   publicBase?: string,
 *   remoteBases?: string[],
 *   localBases?: string[],
 *   port?: number,
 *   probeFn?: (baseUrl: string) => Promise<boolean>,
 * }} input
 * @returns {Promise<{ baseUrl: string, kind: 'custom' | 'wan' | 'lan' }>}
 */
export async function selectPrimaryPanelBase(input = {}) {
  const port = Number(input.port) || 2536
  const publicBase = String(input.publicBase || '').trim().replace(/\/+$/, '')
  if (publicBase) {
    return { baseUrl: publicBase, kind: 'custom' }
  }

  const probe = input.probeFn || (url => probePublicBase(url))
  const remoteCandidates = (input.remoteBases || [])
    .map(b => String(b || '').trim().replace(/\/+$/, ''))
    .filter(Boolean)

  for (const candidate of remoteCandidates) {
    if (await probe(candidate)) {
      return { baseUrl: candidate, kind: 'wan' }
    }
  }

  const localCandidates = (input.localBases || [])
    .map(b => String(b || '').trim().replace(/\/+$/, ''))
    .filter(Boolean)

  return {
    baseUrl: localCandidates[0] || `http://127.0.0.1:${port}`,
    kind: 'lan',
  }
}
