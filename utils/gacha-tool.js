import fs from 'node:fs'
import path from 'node:path'
import setting from '#setting'
import utils from '#utils'
import { resolveGatePackInject } from './gate-collect.js'
import { getGatePackPaths, packGateExe } from './gate-pack.js'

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
  const { stub, env, inner } = getGatePackPaths()
  if (!fs.existsSync(stub) || !fs.existsSync(env) || !fs.existsSync(inner)) {
    return true
  }
  const packedMt = mtimeMs(packedPath)
  return mtimeMs(stub) > packedMt || mtimeMs(inner) > packedMt || mtimeMs(env) > packedMt
}

/**
 * 解析上传地址/Token，纯 Node 注入打包（不改模板 .env，不依赖 Python）
 * @returns {Promise<string>} 绝对路径，失败 ''
 */
export async function ensurePackedGachaTool() {
  const { stub, env, inner } = getGatePackPaths()
  const existing = packedCandidates().find(p => fs.existsSync(p) && fs.statSync(p).isFile()) || ''

  if (!fs.existsSync(stub) || !fs.existsSync(inner) || !fs.existsSync(env)) {
    logger?.warn?.(
      '[yoyo-plugin][gacha] 无法打包：缺少 gate/launcher/yoyo_gate_launcher.exe 或 gate/build/{yoyo-gate-inner.exe,.env}',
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
    packGateExe({ server: inject.serverUrl, token: inject.token })
    writePackStamp(inject)
  } catch (err) {
    logger?.error?.(`[yoyo-plugin][gacha] 打包失败: ${err.message}`)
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

/** 抽卡帮助合集：工具文件 + 两步 */
export async function buildGachaHelpMessages(rulePrefix = getDisplayPrefix()) {
  const filePath = await ensurePackedGachaTool()
  const fileNode = filePath
    ? segment.file(filePath, TOOL_NAME)
    : '（服务器打包失败：请确认 gate/build 下有 inner exe、.env，并有 launcher stub）'

  return [
    fileNode,
    '1. 采集',
    `2. ${rulePrefix}抽卡记录`,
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
