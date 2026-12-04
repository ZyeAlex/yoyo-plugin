/**
 * 用户配置 + 导入数据帮助（采集器打包下发）
 */
import fs from 'node:fs'
import path from 'node:path'
import setting from '#setting'
import { buildGateFileName, getGatePackPaths, getGateVersion, packGateExe } from '../gate/pack.js'

/** 账号目录 data/user/76239010/info.yaml
 *
 * uids: ['1481802317']
 * active: 0
 */

/**
 * 解析查询目标 QQ：群里 @ 他人时查对方，否则查自己。
 * Yunzai 会把 at 写到 e.at（多个 at 取最后一个，不含 bot）。
 */
export function resolveTargetQq(e) {
  const at = e?.at
  if (at != null && String(at).trim() && String(at) !== String(e?.self_id)) {
    return String(at)
  }
  return String(e?.user_id ?? '')
}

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

/** 按 QQ + 网络类型 打包的缓存文件名（带版本，便于区分） */
function packedPathForQq(qq = '', net = 'wan') {
  const netArg = net === 'lan' ? 'lan' : 'wan'
  if (qq) return path.join(gateDir(), 'packed', buildGateFileName({ qq, net: netArg }))
  return path.join(setting.path, getGachaToolFileName(netArg))
}

/**
 * 每次请求现场打包（不缓存）。按 QQ 注入 collect ?qq=，产物写到 gate/packed/。
 * @param {string|number} [qq] 请求者 QQ
 * @param {'wan'|'lan'|{ net?: 'wan'|'lan', baseUrl?: string }} [netOrOpts]
 * @returns {Promise<string>} 绝对路径，失败 ''
 */
export async function ensurePackedGachaTool(qq, netOrOpts) {
  const qqKey = String(qq ?? '').trim()
  const optsObj = typeof netOrOpts === 'object' && netOrOpts !== null ? netOrOpts : { net: netOrOpts }
  const explicitNet = optsObj.net === 'lan' ? 'lan' : undefined
  const packNet = explicitNet || 'wan'
  const { stub, env, inner } = getGatePackPaths(packNet)
  const outPath = packedPathForQq(qqKey, packNet)

  if (!fs.existsSync(stub) || !fs.existsSync(inner) || !fs.existsSync(env)) {
    logger?.warn?.(
      '[yoyo-plugin][gacha] 无法打包：缺少 gate/launcher/yoyo_gate_launcher.exe 或 gate/build/{yoyo-gate-inner.exe,.env}',
    )
    return ''
  }

  let inject
  try {
    const { resolveGatePackInject } = await import('../gate/collect.js')
    inject = await resolveGatePackInject({ qq: qqKey, net: explicitNet, baseUrl: optsObj.baseUrl })
  } catch (err) {
    logger?.error?.(`[yoyo-plugin][gacha] 解析上传配置失败: ${err.message}`)
    return ''
  }

  try {
    logger?.info?.(
      `[yoyo-plugin][gacha] 现场打包 yoyo-gate v${getGateVersion()} → ${inject.serverUrl}`,
    )
    return packGateExe({
      server: inject.serverUrl,
      token: inject.token,
      net: packNet,
      out: outPath,
    })
  } catch (err) {
    logger?.error?.(`[yoyo-plugin][gacha] 打包失败: ${err.message}`)
    return ''
  }
}

/** @deprecated */
export function getGachaToolPath(net = 'wan') {
  return [
    path.join(setting.path, getGachaToolFileName(net)),
    path.join(gateDir(), getGachaToolFileName(net)),
  ].find(p => fs.existsSync(p) && fs.statSync(p).isFile()) || ''
}

export function getGachaToolFileName(net = 'wan') {
  return buildGateFileName({ net: net === 'lan' ? 'lan' : 'wan' })
}

/**
 * 组装导入数据合并转发消息列表（确保下载链接单独占一条聊天记录）
 * @param {{
 *   qq?: string|number,
 *   nick?: string,
 *   version?: string,
 *   url: string,
 *   rulePrefix?: string,
 * }} opts
 * @returns {{ title: string, messages: string[] }}
 */
export function formatImportForwardMessages({
  qq = '',
  nick = '',
  version = '',
  url = '',
  rulePrefix = '~',
} = {}) {
  const qqText = String(qq ?? '').trim()
  const nickText = String(nick ?? '').trim()
  const who = qqText
    ? nickText && nickText !== qqText
      ? `${nickText}(${qqText})`
      : qqText
    : '当前请求者'
  const title = version
    ? `蓝色星原采集器（v${version}）`
    : '蓝色星原采集器'

  const notice = [
    '蓝色星原需要使用采集器才能查数据',
    `- 仅供 ${who} 本人使用，勿使用他人采集器`,
    '- 链接半小时内有效，请复制到浏览器下载',
    '- 采集器可长期使用，后续更新数据仅需在启动游戏前打开采集器即可',
  ].join('\n')

  const guide = [
    '下载后右键以管理员身份运行，打开游戏等待数据采集完成即可使用：',
    `${rulePrefix}寒悠悠面板 / ${rulePrefix}抽卡记录`,
  ].join('\n')

  const messages = url ? [notice, String(url).trim(), guide] : [notice, guide]
  return { title, messages }
}

/**
 * 生成半小时有效的专属下载信息（自动判定唯一可达网络，只打单包、下发单条链接）
 * @param {string|number} qq
 * @param {string} [rulePrefix]
 * @param {{ nick?: string }} [opts]
 * @returns {Promise<{ error?: string, title: string, messages: string[], url: string }>}
 */
async function buildImportDownloadPayload(qq, rulePrefix = getDisplayPrefix(), opts = {}) {
  const { resolvePrimaryPanelBase } = await import('./panel/panel-url.js')
  const { baseUrl } = await resolvePrimaryPanelBase()
  if (!baseUrl) {
    return {
      error: '暂无可用下载地址，请检查 Yunzai HTTP / 面板域名配置',
      title: '',
      messages: [],
      url: '',
    }
  }

  const packedPath = await ensurePackedGachaTool(qq, { baseUrl })
  if (!packedPath) {
    return {
      error: '打包失败：请确认 gate/build 有 inner exe 与 .env，并有 launcher stub。',
      title: '',
      messages: [],
      url: '',
    }
  }

  const { issueDownloadTicket } = await import('../gate/download-ticket.js')
  const t = encodeURIComponent(issueDownloadTicket({ filePath: packedPath, qq }))
  const url = `${String(baseUrl).replace(/\/$/, '')}/yoyo/download/yoyo-gate.exe?t=${t}`
  const { title, messages } = formatImportForwardMessages({
    qq,
    nick: opts.nick,
    version: getGateVersion(),
    url,
    rulePrefix,
  })

  return { title, messages, url }
}

/**
 * 在当前会话以合并转发形式下发专属采集器（不走临时私聊，避免触发 QQ 风控）
 * @param {*} e
 * @param {{ preface?: string }} opts
 */
export async function sendImportDataHelp(e, opts = {}) {
  const { preface = '' } = opts
  const { rememberImportRequest } = await import('../gate/pending-import.js')

  rememberImportRequest(e)

  if (preface) {
    await e.reply(preface)
  }

  try {
    const nick = String(e?.sender?.card || e?.sender?.nickname || e?.user_name || '').trim()
    const { error, title, messages } = await buildImportDownloadPayload(
      e?.user_id,
      getDisplayPrefix(),
      { nick },
    )
    if (error) {
      await e.reply(error)
      return true
    }

    const { default: utils } = await import('#utils')
    const forwardMsg = await utils.makeForwardMsg(e, messages, title)
    await e.reply(forwardMsg)
  } catch (err) {
    logger?.error?.(`[yoyo-plugin] 导入数据转发消息发送失败: ${err?.message || err}`)
    await e.reply(`发送采集器链接失败：${err?.message || err}`, true)
  }
  return true
}

/** @deprecated 使用 sendImportDataHelp */
export const sendGachaHelp = sendImportDataHelp

/** @deprecated 现改为合并转发消息文案列表 */
export async function buildImportDataHelpMessages(rulePrefix = getDisplayPrefix(), qq = '') {
  const { error, messages } = await buildImportDownloadPayload(qq, rulePrefix)
  if (error) return [error]
  return messages
}

/** @deprecated */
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
