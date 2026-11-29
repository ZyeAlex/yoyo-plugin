import fs from 'node:fs'
import path from 'node:path'
import setting from '#setting'
import utils from '#utils'

const TOOL_NAME = 'yoyo-gate.exe'

function getDisplayPrefix() {
  const list = setting.config?.rulePrefix
  if (Array.isArray(list) && list.length > 0) {
    return String(list[0]).replace(/[#?*^]/g, '') || '~'
  }
  return '~'
}

/** 导出工具本机路径（优先插件根目录，其次 resources/download） */
export function getGachaToolPath() {
  const candidates = [
    path.join(setting.path, TOOL_NAME),
    path.join(setting.path, 'resources', 'download', TOOL_NAME),
  ]
  for (const p of candidates) {
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p
  }
  return ''
}

export function getGachaToolFileName() {
  return TOOL_NAME
}

/** 抽卡导入帮助合集正文（含 exe 节点） */
export function buildGachaHelpMessages(rulePrefix = getDisplayPrefix()) {
  const filePath = getGachaToolPath()
  const fileNode = filePath
    ? segment.file(filePath, TOOL_NAME)
    : '（服务器缺少 yoyo-gate.exe，请联系管理员放到插件目录）'

  return [
    [
      '【悠悠 · 抽卡记录帮助】',
      '按下面步骤采集并导入抽卡数据。',
      `也可随时发送「${rulePrefix}抽卡帮助」再看一遍。`,
    ].join('\n'),
    [
      '1. 下载 yoyo-gate.exe',
      '本合集下一条消息即为导出工具，保存到电脑即可。',
    ].join('\n'),
    fileNode,
    [
      '2. 准备环境',
      '电脑打开游戏启动器，保持游戏关闭状态。',
    ].join('\n'),
    [
      '3. 启动采集',
      '右键「管理员身份运行」yoyo-gate.exe',
      '选择 1：采集模式',
    ].join('\n'),
    [
      '4. 进入游戏等待采集',
      '进入游戏后等待 yoyo-gate 自动采集',
      '（时间随抽卡数量变化）',
      '直到窗口显示「采集完成」。',
    ].join('\n'),
    [
      '5. 导出数据',
      '按 Enter 退出采集',
      '再选择 2：导出 data.json',
    ].join('\n'),
    [
      '6. 导入到机器人',
      '把 data.json 发到群里或私聊',
      `引用该文件，发送「${rulePrefix}导入抽卡」`,
      `导入成功后发送「${rulePrefix}抽卡记录」查看分析图。`,
    ].join('\n'),
  ]
}

/**
 * 发送抽卡帮助消息合集（合集内直接带 exe）
 * @param {*} e
 * @param {{ preface?: string }} opts
 */
export async function sendGachaHelp(e, opts = {}) {
  const rulePrefix = getDisplayPrefix()
  const { preface = '' } = opts

  if (preface) {
    await e.reply(preface)
  }

  const messages = buildGachaHelpMessages(rulePrefix)
  const forward = await utils.makeForwardMsg(e, messages, '悠悠抽卡记录帮助')
  await e.reply(forward)
  return true
}
