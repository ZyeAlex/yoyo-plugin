import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import setting from '#setting'
import utils from '#utils'
import { resolveGatePackInject } from './gate-collect.js'

const TOOL_NAME = 'yoyo-gate.exe'

function getDisplayPrefix() {
  const list = setting.config?.rulePrefix
  if (Array.isArray(list) && list.length > 0) {
    return String(list[0]).replace(/[#?*^]/g, '') || '~'
  }
  return '~'
}

function gateDir() {
  return path.join(setting.path, 'gate')
}

function gateBuildDir() {
  return path.join(gateDir(), 'build')
}

function packStampPath() {
  return path.join(gateDir(), '.pack-stamp')
}

function packedCandidates() {
  return [
    path.join(setting.path, TOOL_NAME),
    path.join(gateDir(), TOOL_NAME),
  ]
}

function mtimeMs(p) {
  try {
    return fs.statSync(p).mtimeMs
  } catch {
    return 0
  }
}

function readPackStamp() {
  try {
    return JSON.parse(fs.readFileSync(packStampPath(), 'utf8'))
  } catch {
    return null
  }
}

function writePackStamp(inject) {
  fs.writeFileSync(
    packStampPath(),
    `${JSON.stringify({ serverUrl: inject.serverUrl, token: inject.token })}\n`,
    'utf8',
  )
}

function needsRepack(packedPath, inject) {
  if (!packedPath || !fs.existsSync(packedPath)) return true
  const stamp = readPackStamp()
  if (!stamp || stamp.serverUrl !== inject.serverUrl || stamp.token !== inject.token) {
    return true
  }
  const inner = path.join(gateBuildDir(), 'yoyo-gate-inner.exe')
  const envFile = path.join(gateBuildDir(), '.env')
  const packScript = path.join(gateDir(), 'pack.py')
  if (!fs.existsSync(inner) || !fs.existsSync(envFile) || !fs.existsSync(packScript)) {
    return true
  }
  const packedMt = mtimeMs(packedPath)
  return mtimeMs(inner) > packedMt || mtimeMs(envFile) > packedMt || mtimeMs(packScript) > packedMt
}

/**
 * 解析上传地址/Token 注入打包（不改模板 .env），必要时重打单文件 exe
 * @returns {Promise<string>} 绝对路径，失败 ''
 */
export async function ensurePackedGachaTool() {
  const packPy = path.join(gateDir(), 'pack.py')
  const inner = path.join(gateBuildDir(), 'yoyo-gate-inner.exe')
  const envFile = path.join(gateBuildDir(), '.env')
  const existing = packedCandidates().find(p => fs.existsSync(p) && fs.statSync(p).isFile()) || ''

  if (!fs.existsSync(packPy) || !fs.existsSync(inner) || !fs.existsSync(envFile)) {
    logger?.warn?.(
      '[yoyo-plugin][gacha] 无法打包：缺少 gate/pack.py 或 gate/build/{yoyo-gate-inner.exe,.env}',
    )
    return existing
  }

  let inject
  try {
    inject = await resolveGatePackInject()
  } catch (err) {
    logger?.error?.(`[yoyo-plugin][gacha] 解析上传配置失败: ${err.message}`)
    return existing
  }

  if (!needsRepack(existing, inject)) return existing

  try {
    logger?.info?.(`[yoyo-plugin][gacha] 正在打包 yoyo-gate.exe → ${inject.serverUrl}`)
    execFileSync(
      process.env.PYTHON || 'python3',
      [packPy, '--server', inject.serverUrl, '--token', inject.token],
      {
        cwd: gateDir(),
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 120000,
      },
    )
    writePackStamp(inject)
  } catch (err) {
    const detail = err?.stderr?.toString?.() || err?.message || String(err)
    logger?.error?.(`[yoyo-plugin][gacha] 打包失败: ${detail}`)
    return existing
  }

  return packedCandidates().find(p => fs.existsSync(p) && fs.statSync(p).isFile()) || ''
}

/** @deprecated */
export function getGachaToolPath() {
  return packedCandidates().find(p => fs.existsSync(p) && fs.statSync(p).isFile()) || ''
}

export function getGachaToolFileName() {
  return TOOL_NAME
}

/** 抽卡帮助合集（对齐 gate 三步向导） */
export async function buildGachaHelpMessages(rulePrefix = getDisplayPrefix()) {
  const filePath = await ensurePackedGachaTool()
  const fileNode = filePath
    ? segment.file(filePath, TOOL_NAME)
    : '（服务器打包失败：请确认 gate/build 下有 inner exe、.env，并已安装 mingw）'

  return [
    [
      '【悠悠 · 抽卡记录帮助】',
      '按工具窗口三步走即可；采集完成后会自动上传。',
      `随时可发「${rulePrefix}抽卡帮助」再看。`,
    ].join('\n'),
    [
      '获取导出工具',
      '下一条消息就是 yoyo-gate.exe，保存到电脑。',
    ].join('\n'),
    fileNode,
    [
      '1. 准备（游戏启动前）',
      '关闭游戏，打开官方启动器',
      '运行导出工具，点「开始采集」',
    ].join('\n'),
    [
      '2. 采集',
      '进入游戏，打开「观测记录」并翻到底',
      '等窗口显示采集完成（会自动上传）',
    ].join('\n'),
    [
      '3. 完成',
      `上传成功后发「${rulePrefix}抽卡记录」查看`,
      `失败可点「手动下载」拿 data.json，引用后发「${rulePrefix}导入抽卡」`,
    ].join('\n'),
  ]
}

/**
 * @param {*} e
 * @param {{ preface?: string }} opts
 */
export async function sendGachaHelp(e, opts = {}) {
  const { preface = '' } = opts

  if (preface) {
    await e.reply(preface)
  }

  const messages = await buildGachaHelpMessages(getDisplayPrefix())
  const forward = await utils.makeForwardMsg(e, messages, '悠悠抽卡记录帮助')
  await e.reply(forward)
  return true
}
