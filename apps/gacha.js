import fs from 'node:fs'
import plugin from '#plugin'
import setting from '#setting'
import user from '#user'
import game from '#game'
import render from '#render'
import {
  parseYoyoData,
  loadUidData,
  saveUidData,
  analyzeCharacterGacha,
} from '../utils/gacha.js'
import {
  ensurePackedGachaTool,
  getGachaToolFileName,
  sendGachaHelp,
} from '../utils/gacha-tool.js'

const MAX_GACHA_FILE_BYTES = 10 * 1024 * 1024 // 10MB

export const Gacha = plugin({
  name: '[悠悠助手]抽卡',
  event: 'message',
  priority: 100,
  rule: [
    {
      reg: '^#((导入数据|导入)帮助|抽卡记录帮助|抽卡帮助|抽卡(教程|说明|指南))$',
      fnc: showGachaHelp,
    },
    {
      reg: '^#(更新)?面板$',
      fnc: showPanelTodo,
    },
    {
      reg: '^#(角色)?抽卡(记录|分析|统计)$',
      fnc: showGachaRecord,
    },
    {
      reg: '^#(导入|绑定|更新|上传)(数据|抽卡)(记录)?$',
      fnc: importGachaRecord,
    },
    {
      reg: '^#(下载|获取)(抽卡|导出|数据)?(工具|程序|软件|exe)?$',
      fnc: sendGachaTool,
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
  if (text.startsWith('{') && text.endsWith('}') && text.includes('"yoyo-data"') && text.includes('"gacha"')) {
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

async function showGachaHelp(e) {
  return sendGachaHelp(e)
}

async function showPanelTodo(e) {
  const rulePrefix = getDisplayPrefix()
  await e.reply(`「${rulePrefix}面板」还在开发中，敬请期待~`)
  return true
}

async function showGachaRecord(e) {
  const rulePrefix = getDisplayPrefix()
  const uid = await user.getActiveUid(e.user_id)

  if (!uid) {
    return sendGachaHelp(e, {
      preface: `你还没有绑定 UID 哦~ 先看「${rulePrefix}导入数据帮助」，也可发送「${rulePrefix}绑定UID 你的UID」。`,
    })
  }

  const uidData = loadUidData(uid, setting.yunzaiPath)
  if (!uidData || !uidData.gacha?.length) {
    return sendGachaHelp(e, {
      preface: `当前 UID ${uid} 还没有数据，按「${rulePrefix}导入数据帮助」采集，或「${rulePrefix}导入数据」手动导入。`,
    })
  }

  const analysis = analyzeCharacterGacha(uidData, {
    heroMap: game.heros,
    spiritMap: game.spirits,
  })
  if (!analysis.hasCharacterRecords) {
    await e.reply(`UID ${uid} 当前记录中暂无角色/灵子池抽卡数据，请重新导出后再试~`)
    return true
  }

  return await render(e, 'gacha/index', analysis)
}

async function importGachaRecord(e) {
  const rulePrefix = getDisplayPrefix()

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
    await e.reply([
      '未检测到账号数据文件哦~',
      `请先将导出的 yoyo-data JSON 发送到群里或私聊，再回复该文件发送「${rulePrefix}导入数据」。`,
      `也可先发「${rulePrefix}导入数据帮助」获取采集工具。`,
    ].join('\n'))
    return true
  }

  let parsed
  try {
    parsed = parseYoyoData(rawText)
  } catch (err) {
    await e.reply(`账号数据解析失败：${err.message}`)
    return true
  }

  const targetUid = parsed.uid
  try {
    await user.bindUids(e.group_id, e.user_id, targetUid)
  } catch (err) {
    await e.reply(`自动绑定 UID 失败：${err.message}`)
    return true
  }

  const saved = saveUidData(targetUid, parsed, setting.yunzaiPath)
  const analysis = analyzeCharacterGacha(saved.data, {
    heroMap: game.heros,
    spiritMap: game.spirits,
  })
  const nickPart = saved.data.nickname ? `（${saved.data.nickname}）` : ''

  await e.reply([
    '账号数据导入成功！',
    `UID：${targetUid}${nickPart}`,
    `角色 ${saved.data.characters?.length || 0} / 道具 ${saved.data.items?.length || 0}`,
    `抽卡本次新增：${saved.addedCount} 条，累计：${saved.totalCount} 条`,
    `角色池：${analysis.totalPulls} 抽 / ${analysis.fiveStarCount} 金；灵子金：${analysis.spiritFiveCount}`,
    `发送「${rulePrefix}抽卡记录」即可查看角色抽卡分析图~`,
  ].join('\n'))
  return true
}


async function sendGachaTool(e) {
  await e.reply('正在准备导出工具（同步上传配置并打包）…')
  const filePath = await ensurePackedGachaTool()
  if (!filePath) {
    await e.reply('打包失败：请确认 gate/build 有 inner exe 与 .env，且 gate/launcher 有 yoyo_gate_launcher.exe。')
    return true
  }

  const name = getGachaToolFileName()
  try {
    if (e.isGroup && e.group?.sendFile) {
      await e.group.sendFile(filePath, name)
      return true
    }
    if (e.friend?.sendFile) {
      await e.friend.sendFile(filePath, name)
      return true
    }
    await e.reply(segment.file(filePath, name))
  } catch (err) {
    await e.reply(`发送文件失败：${err.message}`)
  }
  return true
}

async function simulatedGacha(e) {
  return true
}
