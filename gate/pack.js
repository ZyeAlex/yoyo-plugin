/**
 * 纯 Node 打包 yoyo-gate.exe（不依赖 Python / MinGW）
 * 布局：[launcher PE][u32 env_len][env][u32 exe_len][exe][MAGIC 16][u32 pe_size]
 */
import fs from 'node:fs'
import path from 'node:path'
import setting from '#setting'

export const GATE_PACK_MAGIC = Buffer.from([
  0x59, 0x4f, 0x59, 0x4f, 0x47, 0x41, 0x54, 0x45, // YOYOGATE
  0x50, 0x41, 0x43, 0x4b, 0x30, 0x30, 0x31, 0x01, // PACK001 + 0x01
])

function gateDir() {
  return path.join(setting.path, 'gate')
}

function gateBuildDir() {
  return path.join(gateDir(), 'build')
}

export function getGatePackPaths() {
  const root = gateDir()
  const build = gateBuildDir()
  return {
    root,
    build,
    stub: path.join(root, 'launcher', 'yoyo_gate_launcher.exe'),
    env: path.join(build, '.env'),
    inner: path.join(build, 'yoyo-gate-inner.exe'),
    outRoot: path.join(setting.path, 'yoyo-gate.exe'),
    outGate: path.join(root, 'yoyo-gate.exe'),
  }
}

/** @param {string} raw @param {Record<string, string>} updates */
export function upsertEnvLines(raw, updates) {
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

function u32le(n) {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(n >>> 0, 0)
  return b
}

/**
 * @param {{ server?: string, token?: string, out?: string }} [opts]
 * @returns {string} 主产物绝对路径
 */
export function packGateExe(opts = {}) {
  const paths = getGatePackPaths()
  const { stub, env, inner, outRoot, outGate } = paths

  for (const [label, p] of [
    ['launcher stub', stub],
    ['.env 模板', env],
    ['inner exe', inner],
  ]) {
    if (!fs.existsSync(p)) {
      throw new Error(`缺少 ${label}: ${p}`)
    }
  }

  let envText = fs.readFileSync(env, 'utf8')
  const updates = {}
  if (opts.server != null) updates.YOYO_GATE_SERVER = String(opts.server)
  if (opts.token != null) updates.YOYO_GATE_TOKEN = String(opts.token)
  if (Object.keys(updates).length) {
    envText = upsertEnvLines(envText, updates)
  }

  const stubBytes = fs.readFileSync(stub)
  const envBytes = Buffer.from(envText, 'utf8')
  const exeBytes = fs.readFileSync(inner)
  const peSize = stubBytes.length

  const packed = Buffer.concat([
    stubBytes,
    u32le(envBytes.length),
    envBytes,
    u32le(exeBytes.length),
    exeBytes,
    GATE_PACK_MAGIC,
    u32le(peSize),
  ])

  verifyPackedBuffer(packed)

  const primary = opts.out ? path.resolve(opts.out) : outRoot
  fs.mkdirSync(path.dirname(primary), { recursive: true })
  fs.writeFileSync(primary, packed)
  // 指定 out（按 QQ 打包）时不覆盖公共 gate/yoyo-gate.exe，避免串号
  if (!opts.out && path.resolve(primary) !== path.resolve(outGate)) {
    fs.writeFileSync(outGate, packed)
  }

  logger?.info?.(
    `[yoyo-plugin][gate] packed ${primary} (stub=${peSize} env=${envBytes.length} inner=${exeBytes.length} total=${packed.length})`,
  )
  return primary
}

/** @param {Buffer} data */
export function verifyPackedBuffer(data) {
  const footer = 16 + 4
  if (data.length < footer + 8) throw new Error('packed file too small')
  const magic = data.subarray(data.length - footer, data.length - 4)
  if (!magic.equals(GATE_PACK_MAGIC)) throw new Error('footer MAGIC mismatch')
  const peSize = data.readUInt32LE(data.length - 4)
  if (peSize < 64 || peSize >= data.length - footer) {
    throw new Error(`bad pe_size=${peSize}`)
  }
  let p = peSize
  const envLen = data.readUInt32LE(p)
  p += 4 + envLen
  const exeLen = data.readUInt32LE(p)
  p += 4
  if (p + exeLen !== data.length - footer) {
    throw new Error(`exe length mismatch: ${exeLen}`)
  }
  if (data[p] !== 0x4d || data[p + 1] !== 0x5a) {
    throw new Error('inner exe missing MZ')
  }
}
