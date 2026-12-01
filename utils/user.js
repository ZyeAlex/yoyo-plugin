/**
 * 用户配置 + 导入数据帮助（采集器打包下发）
 */
import fs from 'node:fs'
import path from 'node:path'
import setting from '#setting'
import { resolveGatePackInject } from '../gate/collect.js'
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
 * @param {'wan'|'lan'} [net] wan = 外网包（默认），lan = 内网包
 * @returns {Promise<string>} 绝对路径，失败 ''
 */
export async function ensurePackedGachaTool(qq, net = 'wan') {
  const qqKey = String(qq ?? '').trim()
  const netKey = net === 'lan' ? 'lan' : 'wan'
  const { stub, env, inner } = getGatePackPaths(netKey)
  const outPath = packedPathForQq(qqKey, netKey)

  if (!fs.existsSync(stub) || !fs.existsSync(inner) || !fs.existsSync(env)) {
    logger?.warn?.(
      '[yoyo-plugin][gacha] 无法打包：缺少 gate/launcher/yoyo_gate_launcher.exe 或 gate/build/{yoyo-gate-inner.exe,.env}',
    )
    return ''
  }

  let inject
  try {
    inject = await resolveGatePackInject({ qq: qqKey, net: netKey })
  } catch (err) {
    logger?.error?.(`[yoyo-plugin][gacha] 解析上传配置失败: ${err.message}`)
    return ''
  }

  try {
    logger?.info?.(
      `[yoyo-plugin][gacha] 现场打包 yoyo-gate v${getGateVersion()} ${netKey} → ${inject.serverUrl}`,
    )
    return packGateExe({
      server: inject.serverUrl,
      token: inject.token,
      net: netKey,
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
 * 群临时私聊纯文本（非好友也可）。对齐 yezi-plugin 踢出留言。
 */
async function sendGroupTempPrivateText(e, text) {
  const bot = e?.bot || Bot
  if (!bot?.sendApi) throw new Error('bot.sendApi 不可用')
  return bot.sendApi('send_msg', {
    message_type: 'private',
    user_id: e.user_id,
    group_id: e.group_id,
    message: [{ type: 'text', data: { text: String(text) } }],
  })
}

/**
 * 生成半小时有效的专属下载信息（外网包 / 内网包各一个文件，链接单独发方便复制）
 * @returns {Promise<{ error?: string, tip: string, wanUrls: string[], lanUrls: string[] }>}
 */
async function buildImportDownloadPayload(qq, rulePrefix = getDisplayPrefix()) {
  const [wanPath, lanPath] = await Promise.all([
    ensurePackedGachaTool(qq, 'wan'),
    ensurePackedGachaTool(qq, 'lan'),
  ])
  if (!wanPath && !lanPath) {
    return {
      error: '打包失败：请确认 gate/build 有 inner exe 与 .env，并有 launcher stub。',
      tip: '',
      wanUrls: [],
      lanUrls: [],
    }
  }

  const { issueDownloadTicket } = await import('../gate/download-ticket.js')
  const { resolvePanelBaseUrls } = await import('./panel/panel-url.js')
  const { custom, remote, local } = await resolvePanelBaseUrls()

  /** 只把内网段当「内网地址」（本机 IP 可能是公网，如云服务器） */
  const privateBases = local.filter((base) => {
    const host = String(base).replace(/^https?:\/\//i, '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '')
    return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|169\.254\.)/.test(host) || /^(fc|fd|fe80)/i.test(host)
  })

  const urlFor = (filePath, bases) => {
    if (!filePath || !bases?.length) return []
    const t = encodeURIComponent(issueDownloadTicket({ filePath, qq }))
    return bases.map(b => `${String(b).replace(/\/$/, '')}/yoyo/download/yoyo-gate.exe?t=${t}`)
  }

  // 外网包配公网地址，内网包配局域网地址
  const wanUrls = [...new Set(urlFor(wanPath, [...custom, ...remote]))]
  const lanUrls = [...new Set(urlFor(lanPath, privateBases.length ? privateBases : local))]

  if (!wanUrls.length && !lanUrls.length) {
    return {
      error: '暂无可用下载地址，请检查 Yunzai HTTP / 面板域名配置',
      tip: '',
      wanUrls: [],
      lanUrls: [],
    }
  }

  const tip = [
    `采集器 v${getGateVersion()}（半小时内有效，勿转发）`,
    '1. 下载后右键管理员运行，等待数据采集完成',
    `2. ${rulePrefix}更新面板 / ${rulePrefix}抽卡记录`,
  ].join('\n')

  return { tip, wanUrls, lanUrls }
}

/**
 * @param {*} e
 * @param {{ preface?: string }} opts
 */
export async function sendImportDataHelp(e, opts = {}) {
  const { preface = '' } = opts
  const { rememberImportRequest } = await import('../gate/pending-import.js')
  const inGroup = !!e?.isGroup

  rememberImportRequest(e)

  if (preface) {
    await e.reply(preface)
  }

  try {
    const { error, tip, lanUrls, wanUrls } = await buildImportDownloadPayload(e?.user_id, getDisplayPrefix())
    if (error) {
      await e.reply(error)
      return true
    }

    const sendPrivate = async (text) => {
      if (inGroup) await sendGroupTempPrivateText(e, text)
      else await e.reply(text)
    }

    await sendPrivate(tip)

    // 链接单独成条：一条消息只有一个 URL，长按即可复制，不会和说明文字混在一起
    const sendLinks = async (label, urls) => {
      if (!urls.length) return
      await sendPrivate(label)
      for (const url of urls) {
        await sendPrivate(url)
      }
    }

    await sendLinks('外网地址：', wanUrls)
    await sendLinks('内网地址：', lanUrls)

    if (inGroup) {
      await e.reply('已发送地址，请查看私聊信息')
    }
  } catch (err) {
    logger?.error?.(`[yoyo-plugin] 导入数据私聊发送失败: ${err?.message || err}`)
    await e.reply(
      inGroup
        ? '私聊发送失败，请确认 Bot 能向你发起群临时会话后再试'
        : `发送失败：${err?.message || err}`,
      true,
    )
  }
  return true
}

/** @deprecated 使用 sendImportDataHelp */
export const sendGachaHelp = sendImportDataHelp

/** @deprecated 现改为临时下载链接文案 */
export async function buildImportDataHelpMessages(rulePrefix = getDisplayPrefix(), qq = '') {
  const { error, tip, wanUrls, lanUrls } = await buildImportDownloadPayload(qq, rulePrefix)
  if (error) return [error]
  const lines = [tip]
  if (wanUrls.length) lines.push('外网地址：', ...wanUrls)
  if (lanUrls.length) lines.push('内网地址：', ...lanUrls)
  return lines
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
