import plugin from '#plugin'
import setting from '#setting'
import user from '#user'
import game from '#game'
import render from '#render'
import {
  loadUidData,
  analyzeCharacterGacha,
} from '../utils/gacha/analyze.js'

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
      reg: '^#?(模拟)?(抽卡)$',
      fnc: simulatedGacha,
    },
  ],
})

function getDisplayPrefix() {
  const list = setting.config?.rulePrefix
  if (Array.isArray(list) && list.length > 0) {
    return String(list[0]).replace(/[#?*^]/g, '') || '~'
  }
  return '~'
}

async function showGachaRecord(e) {
  const rulePrefix = getDisplayPrefix()
  const uid = await user.getActiveUid(e.user_id)

  if (!uid) {
    await e.reply(
      `你还没有账号数据哦~ 请发「${rulePrefix}导入数据」采集后再试。`,
    )
    return true
  }

  const uidData = loadUidData(uid, setting.yunzaiPath)
  if (!uidData || !uidData.gacha?.length) {
    await e.reply(
      `当前 UID ${uid} 还没有游戏数据。请发「${rulePrefix}导入数据」采集后再试「${rulePrefix}抽卡记录」。`,
    )
    return true
  }

  const analysis = analyzeCharacterGacha(uidData, {
    heroMap: game.heros,
    spiritMap: game.spirits,
  })
  if (!analysis.hasCharacterRecords) {
    await e.reply(`UID ${uid} 当前记录中暂无角色/灵子池抽卡数据，请重新采集游戏数据后再试~`)
    return true
  }

  return await render(e, 'gacha/index', analysis)
}

async function simulatedGacha(e) {
  return true
}
