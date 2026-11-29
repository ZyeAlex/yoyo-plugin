import fs from 'node:fs'
import plugin from '#plugin'
import setting from '#setting'
import user from '#user'
import game from '#game'
import render from '#render'
import {
  getGachaDataDir,
  parseGachaPayload,
  loadUidGacha,
  saveUidGacha,
  analyzeCharacterGacha,
  buildUnboundTip,
} from '../utils/gacha.js'

const MAX_GACHA_FILE_BYTES = 10 * 1024 * 1024 // 10MB

export const Gacha = plugin({
  name: '[悠悠助手]抽卡',
  event: 'message',
  priority: 100,
  rule: [
    {
      reg: '^#(角色)?抽卡(记录|分析|统计)$',
      fnc: showGachaRecord,
    },
    {
      reg: '^#(导入|绑定|更新|上传)抽卡(记录|数据)?$',
      fnc: importGachaRecord,
    },
    {
      reg: '^#?(模拟)?(抽卡)$',
      fnc: simulatedGacha,
    },
  ],
})

function getDisplayPrefix() {
  const list = setting.config?.rulePrefix
  if (Array.isArray(list) && list.length > 0) {
    return String(list[0]).replace(/[#?]/g, '') || '~'
  }
  return '~'
}

function getDownloadUrl() {
  return String(setting.config?.gachaDownloadUrl ?? '').trim()
}

async function getReplyMessage(e) {
  if (e.getReply) {
    try {
      const msg = await e.getReply()
      if (msg) return msg
    } catch (err) {
      logger?.debug?.(`[yoyo-plugin][gacha] getReply 失败: ${err.message}`)
    }
  }
  if (e.reply_id) {
    if (e.group?.getMsg) {
      try {
        return await e.group.getMsg(e.reply_id)
      } catch {}
    }
    if (e.friend?.getMsg) {
      try {
        return await e.friend.getMsg(e.reply_id)
      } catch {}
    }
  }
  if (e.source && e.group?.getChatHistory) {
    try {
      return (await e.group.getChatHistory(e.source.seq, 1)).pop()
    } catch {}
  }
  if (e.source && e.friend?.getChatHistory) {
    try {
      return (await e.friend.getChatHistory(e.source.time, 1)).pop()
    } catch {}
  }
  return null
}

function findFileSegment(msgObj) {
  if (!msgObj) return null
  if (msgObj.file && typeof msgObj.file === 'object') {
    return msgObj.file
  }
  const segments = Array.isArray(msgObj.message) ? msgObj.message : []
  for (const seg of segments) {
    if (!seg || typeof seg !== 'object') continue
    if (seg.type === 'file') {
      return seg.data && typeof seg.data === 'object' ? { ...seg, ...seg.data } : seg
    }
  }
  return null
}

function extractRawJsonFromText(msgObj) {
  if (!msgObj) return ''
  const parts = []
  if (Array.isArray(msgObj.message)) {
    for (const seg of msgObj.message) {
      if (seg?.type === 'text' && (seg.text || seg.data?.text)) {
        parts.push(seg.text || seg.data.text)
      }
    }
  }
  if (!parts.length && typeof msgObj.raw_message === 'string') {
    parts.push(msgObj.raw_message)
  }
  const text = parts.join('').trim()
  if (text.startsWith('{') && text.endsWith('}') && text.includes('"records"')) {
    return text
  }
  return ''
}

async function fetchUrlAsText(url) {
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`下载文件失败（HTTP ${res.status}）`)
  }
  const len = Number(res.headers.get('content-length') || 0)
  if (len > MAX_GACHA_FILE_BYTES) {
    throw new Error('文件过大，请确认是否为正确的 gacha.json 文件')
  }
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length > MAX_GACHA_FILE_BYTES) {
    throw new Error('文件过大，请确认是否为正确的 gacha.json 文件')
  }
  return buf.toString('utf8')
}

async function readFileContentFromSegment(e, fileSeg) {
  // 1. 直接带有 base64
  if (typeof fileSeg.base64 === 'string' && fileSeg.base64) {
    return Buffer.from(fileSeg.base64, 'base64').toString('utf8')
  }
  if (typeof fileSeg.file === 'string' && fileSeg.file.startsWith('base64://')) {
    return Buffer.from(fileSeg.file.slice('base64://'.length), 'base64').toString('utf8')
  }

  // 2. 直接带有可访问的 HTTP(S) URL
  const directUrl = fileSeg.url || (typeof fileSeg.file === 'string' && /^https?:\/\//i.test(fileSeg.file) ? fileSeg.file : '')
  if (directUrl) {
    return await fetchUrlAsText(directUrl)
  }

  // 3. 本地文件路径（NapCat / Lagrange / 同机协议端常见）
  const localPath = fileSeg.path || (typeof fileSeg.file === 'string' && fs.existsSync(fileSeg.file) ? fileSeg.file : '')
  if (localPath && fs.existsSync(localPath)) {
    const stat = fs.statSync(localPath)
    if (stat.size > MAX_GACHA_FILE_BYTES) {
      throw new Error('文件过大，请确认是否为正确的 gacha.json 文件')
    }
    return fs.readFileSync(localPath, 'utf8')
  }

  // 4. 通过协议端 API 获取群/私聊文件链接或内容
  const fid = fileSeg.fid || fileSeg.file_id || fileSeg.id
  const busid = fileSeg.busid || fileSeg.bus_id

  if (fid) {
    // 4a. ICQQ 风格
    try {
      if (e.group?.getFileUrl) {
        const url = await e.group.getFileUrl(fid)
        if (url) return await fetchUrlAsText(url)
      }
    } catch {}

    try {
      if (e.friend?.getFileUrl) {
        const url = await e.friend.getFileUrl(fid)
        if (url) return await fetchUrlAsText(url)
      }
    } catch {}

    // 4b. OneBot v11 / NapCat / Lagrange sendApi
    const sendApi = e.bot?.sendApi?.bind(e.bot)
    if (sendApi) {
      if (e.group_id) {
        try {
          const resp = await sendApi('get_group_file_url', {
            group_id: e.group_id,
            file_id: fid,
            ...(busid != null ? { busid } : {}),
          })
          const url = resp?.data?.url || resp?.url
          if (url) return await fetchUrlAsText(url)
        } catch {}
      }

      try {
        const resp = await sendApi('get_file', { file_id: fid })
        const data = resp?.data || resp
        if (data?.base64) return Buffer.from(data.base64, 'base64').toString('utf8')
        if (data?.url) return await fetchUrlAsText(data.url)
        if (data?.file && fs.existsSync(data.file)) {
          return fs.readFileSync(data.file, 'utf8')
        }
      } catch {}
    }
  }

  throw new Error('未能从协议端下载该文件，请确认机器人有读取群/私聊文件的权限，或尝试私聊发送文件后回复导入')
}

async function showGachaRecord(e) {
  const rulePrefix = getDisplayPrefix()
  const downloadUrl = getDownloadUrl()
  const uid = await user.getActiveUid(e.user_id)

  if (!uid) {
    await e.reply(buildUnboundTip({ hasUid: false, downloadUrl, rulePrefix }))
    return true
  }

  const dataDir = getGachaDataDir(setting.yunzaiPath)
  const gachaData = loadUidGacha(uid, dataDir)
  if (!gachaData || !gachaData.records?.length) {
    await e.reply(buildUnboundTip({ hasUid: true, uid, downloadUrl, rulePrefix }))
    return true
  }

  const analysis = analyzeCharacterGacha(gachaData, { heroMap: game.heros })
  if (!analysis.hasCharacterRecords) {
    await e.reply(`UID ${uid} 当前记录中暂无角色池（限定/常驻/新手）抽卡数据，请重新导出后再试~`)
    return true
  }

  return await render(e, 'gacha/index', analysis)
}

async function importGachaRecord(e) {
  const rulePrefix = getDisplayPrefix()
  const downloadUrl = getDownloadUrl()

  // 优先从当前消息或引用回复消息中查找文件
  const replyMsg = await getReplyMessage(e)
  const fileSeg = findFileSegment(e) || findFileSegment(replyMsg)

  let rawText = ''
  if (fileSeg) {
    const fileName = String(fileSeg.name || fileSeg.file || '')
    if (fileName && !fileName.toLowerCase().endsWith('.json') && !fileName.startsWith('http') && !fileName.startsWith('base64://')) {
      logger?.debug?.(`[yoyo-plugin][gacha] 非 .json 后缀文件尝试解析: ${fileName}`)
    }
    try {
      rawText = await readFileContentFromSegment(e, fileSeg)
    } catch (err) {
      await e.reply(`读取文件失败：${err.message}`)
      return true
    }
  } else {
    rawText = extractRawJsonFromText(replyMsg)
  }

  if (!rawText) {
    const linkText = downloadUrl || '（待补充）'
    await e.reply([
      '未检测到抽卡记录文件哦~',
      `请先将导出的 gacha.json 发送到群里或私聊，再回复该文件发送「${rulePrefix}导入抽卡」。`,
      `导出工具下载地址：${linkText}`,
    ].join('\n'))
    return true
  }

  let parsed
  try {
    parsed = parseGachaPayload(rawText)
  } catch (err) {
    await e.reply(`抽卡记录解析失败：${err.message}`)
    return true
  }

  let targetUid = parsed.uid
  if (targetUid) {
    try {
      await user.bindUids(e.group_id, e.user_id, targetUid)
    } catch (err) {
      await e.reply(`自动绑定 UID 失败：${err.message}`)
      return true
    }
  } else {
    targetUid = await user.getActiveUid(e.user_id)
    if (!targetUid) {
      await e.reply(`文件中未包含 player_id，请先发送「${rulePrefix}绑定UID 你的UID」后再导入。`)
      return true
    }
  }

  const dataDir = getGachaDataDir(setting.yunzaiPath)
  const saved = saveUidGacha(targetUid, parsed, dataDir)
  const analysis = analyzeCharacterGacha(saved.data, { heroMap: game.heros })
  const nickPart = saved.data.nickname ? `（${saved.data.nickname}）` : ''

  await e.reply([
    '抽卡记录导入成功！',
    `UID：${targetUid}${nickPart}`,
    `本次新增：${saved.addedCount} 条，累计保存：${saved.totalCount} 条`,
    `角色池统计：共 ${analysis.totalPulls} 抽，${analysis.fiveStarCount} 金`,
    `发送「${rulePrefix}抽卡记录」即可查看角色抽卡分析图~`,
  ].join('\n'))
  return true
}

async function simulatedGacha(e) {
  return true
}
