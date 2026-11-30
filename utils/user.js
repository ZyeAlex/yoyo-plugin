/**
 * 用户配置 + 导入数据帮助（采集器打包下发）
 */
import fs from 'node:fs'
import path from 'node:path'
import setting from '#setting'
import utils from '#utils'
import { resolveGatePackInject } from '../gate/collect.js'
import { getGatePackPaths, packGateExe } from '../gate/pack.js'

/** 账号目录 data/user/76239010/info.yaml
 *
 * uids: ['1481802317']
 * active: 0
 */

const TOOL_NAME = 'yoyo-gate.exe'

function normalizeInfo(info) {
  const safe = info && typeof info === 'object' ? { ...info } : {}
  safe.uids = Array.isArray(safe.uids) ? safe.uids.map(v => String(v).trim()).filter(Boolean) : []
  if (safe.uids.length === 0) {
    delete safe.active
  } else if (!Number.isInteger(safe.active) || safe.active < 0 || safe.active >= safe.uids.length) {
    safe.active = 0
  }
  return safe
}

function resolveUidIndex(uids, uidOrIndex) {
  const key = String(uidOrIndex ?? '').trim()
  if (!key) return -1
  // 先精确匹配 UID
  const exactIdx = uids.indexOf(key)
  if (exactIdx > -1) return exactIdx
  // 再按序号匹配（兼容 0-based 与 1-based：优先 1..length 若数字较小）
  if (/^\d+$/.test(key) && key.length < 8) {
    const num = Number(key)
    if (num >= 1 && num <= uids.length) return num - 1
    if (num === 0 && uids.length > 0) return 0
  }
  return -1
}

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

/** 导入游戏数据帮助：采集工具 + 两步（账号整包，不单指抽卡） */
export async function buildImportDataHelpMessages(rulePrefix = getDisplayPrefix()) {
  const filePath = await ensurePackedGachaTool()
  const fileNode = filePath
    ? segment.file(filePath, TOOL_NAME)
    : '（服务器打包失败：请确认 gate/build 下有 inner exe、.env，并有 launcher stub）'

  return [
    fileNode,
    '1. 右键管理员运行悠悠采集器，等待数据采集完成',
    `2. ${rulePrefix}更新面板 / ${rulePrefix}抽卡记录`,
  ]
}

/**
 * @param {*} e
 * @param {{ preface?: string }} opts
 */
export async function sendImportDataHelp(e, opts = {}) {
  const { preface = '' } = opts

  if (preface) {
    await e.reply(preface)
  }

  const messages = await buildImportDataHelpMessages(getDisplayPrefix())
  const forward = await utils.makeForwardMsg(e, messages, '悠悠导入数据帮助')
  await e.reply(forward)
  return true
}

/** @deprecated 使用 sendImportDataHelp */
export const sendGachaHelp = sendImportDataHelp
/** @deprecated 使用 buildImportDataHelpMessages */
export const buildGachaHelpMessages = buildImportDataHelpMessages

class User {
  async getUserInfo(qq) {
    const raw = setting.getData('data/user/' + qq + '/info', {}, 'yunzai')
    return normalizeInfo(raw)
  }

  async getActiveUid(qq) {
    const info = await this.getUserInfo(qq)
    if (!info.uids.length) return ''
    return info.uids[info.active ?? 0] || ''
  }

  async bindUids(group, qq, uid) {
    const normalizedUid = String(uid ?? '').trim()
    if (!/^\d{1,15}$/.test(normalizedUid)) {
      throw new Error('请输入正确的数字 UID')
    }
    const info = await this.getUserInfo(qq)
    const existIdx = info.uids.indexOf(normalizedUid)
    if (existIdx === -1) {
      info.uids.push(normalizedUid)
      info.active = info.uids.length - 1
    } else {
      info.active = existIdx
    }
    setting.setData('data/user/' + qq + '/info', info, 'yunzai')
    return info
  }

  async unbindUids(group, qq, uidOrIndex) {
    const info = await this.getUserInfo(qq)
    const index = resolveUidIndex(info.uids, uidOrIndex)
    if (index > -1 && index < info.uids.length) {
      info.uids.splice(index, 1)
      if (info.uids.length === 0) {
        delete info.active
      } else if (info.active >= info.uids.length) {
        info.active = info.uids.length - 1
      } else if (info.active > index) {
        info.active -= 1
      }
    } else {
      throw new Error('未查到对应序号或 UID')
    }
    setting.setData('data/user/' + qq + '/info', info, 'yunzai')
    return info
  }

  async changeUids(qq, uidOrIndex) {
    const info = await this.getUserInfo(qq)
    const index = resolveUidIndex(info.uids, uidOrIndex)
    if (index > -1 && index < info.uids.length) {
      info.active = index
    } else {
      throw new Error('未查到对应序号或 UID')
    }
    setting.setData('data/user/' + qq + '/info', info, 'yunzai')
    return info
  }

  async getGameInfo(uid, isUpdate) {
    if (isUpdate) await this.updateGameInfo(uid)
    const fallback = { uid, heros: [], characters: [], items: [], account: null }
    // 优先读导入的 yoyo-data 整包
    try {
      const { loadUidData } = await import('./gacha/analyze.js')
      const data = loadUidData(uid, setting.yunzaiPath)
      if (data) {
        return {
          uid: String(uid),
          account: data.account,
          characters: data.characters,
          items: data.items,
          gacha: data.gacha,
          heros: data.characters,
          updated_at: data.updated_at,
          resource_version: data.resource_version,
        }
      }
    } catch {}
    return setting.getData('data/uid/' + uid + '/info', fallback, 'yunzai')
  }

  async updateGameInfo(uid) {
    // 保留空壳写入兼容旧调用；真实账号数据由 Gate 采集写入 data.json
    setting.setData('data/uid/' + uid + '/info', { uid, heros: [] }, 'yunzai')
  }
}

export default new User()
