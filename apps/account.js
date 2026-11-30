import plugin from '#plugin'
import user, { sendImportDataHelp, resolveTargetQq } from '#user'
import setting from '#setting'
import game from '#game'
import render, { buildPanelKey, clearPanelCache } from '#render'
import { loadUidData } from '../utils/gacha/analyze.js'
import { buildUidList, buildUidPanel } from '../utils/panel/uid-panel.js'
import { buildCharacterPanel, normalizePanelHeroQuery } from '../utils/panel/character-panel.js'

export const Account = plugin({
  name: '[悠悠助手]账号',
  event: 'message',
  priority: 100,
  rule: [
    {
      reg: '^#切?换?查?看?[Uu][Ii][Dd][Ss]?\\s*([0-9]{0,15})$',
      fnc: uid,
    },
    {
      // #导入数据 / #导入帮助 / #抽卡帮助 等：下发采集器帮助（不再手动导入 JSON）
      reg: '^#?(导入数据(帮助)?|导入帮助|抽卡帮助|抽卡(教程|说明|指南))$',
      fnc: showImportDataHelp,
    },
    {
      reg: '^#?(更新)?面板$',
      fnc: showPanel,
    },
    {
      reg: '^#?(?!更新)(.{1,10}?)面板$',
      fnc: showCharacterPanel,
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

function summarizeUid(uid) {
  const data = loadUidData(uid, setting.yunzaiPath)
  if (!data) return { hasData: false }
  const view = buildUidPanel(data, { heroMap: game.heros, spirits: game.spirits })
  return {
    hasData: true,
    nickname: view.nickname,
    level: view.level,
    characterCount: view.characterCount,
    fiveStarCount: view.fiveStarCount,
    updatedAt: view.updatedAt,
    headIcon: view.featured?.headIcon || '',
    featuredName: view.featured?.name || '',
  }
}

async function replyUidList(e, qq, info, { readonly = false } = {}) {
  const rulePrefix = getDisplayPrefix()
  const uids = Array.isArray(info?.uids) ? info.uids : []
  if (!uids.length) {
    await e.reply(
      readonly
        ? '对方还没有账号数据哦~'
        : `当前没有账号数据。\n发送 ${rulePrefix}导入数据 获取采集工具`,
    )
    return true
  }

  const summaries = {}
  for (const uid of uids) summaries[uid] = summarizeUid(uid)
  const view = buildUidList({
    qq,
    uids,
    active: info.active,
    readonly,
    rulePrefix,
  }, summaries)
  return await render(e, 'panel/list', view)
}

async function showImportDataHelp(e) {
  return sendImportDataHelp(e)
}

async function showPanel(e) {
  const rulePrefix = getDisplayPrefix()
  const qq = resolveTargetQq(e)
  const isOther = qq && qq !== String(e.user_id)
  const uid = await user.getActiveUid(qq)

  if (!uid) {
    await e.reply(
      isOther
        ? '对方还没有账号数据哦~'
        : `你还没有账号数据哦~ 请发「${rulePrefix}导入数据」采集后再试。`,
    )
    return true
  }

  const uidData = loadUidData(uid, setting.yunzaiPath)
  if (!uidData) {
    await e.reply(
      isOther
        ? `对方 UID ${uid} 还没有游戏数据。`
        : `当前 UID ${uid} 还没有游戏数据。请发「${rulePrefix}导入数据」采集后再试「${rulePrefix}面板」。`,
    )
    return true
  }

  if (/更新面板/.test(String(e.msg || ''))) clearPanelCache(uid)

  const view = buildUidPanel(uidData, { heroMap: game.heros, spirits: game.spirits })
  return await render(e, 'panel/index', view, {
    cache: 'panel',
    cacheKey: buildPanelKey(uid, 'panel/index'),
  })
}

async function showCharacterPanel(e, nameRaw) {
  const rulePrefix = getDisplayPrefix()
  const name = normalizePanelHeroQuery(nameRaw)
  if (!name) return false

  const heroId = game.getHeroId(name)
  if (!heroId) return false

  const qq = resolveTargetQq(e)
  const isOther = qq && qq !== String(e.user_id)
  const uid = await user.getActiveUid(qq)

  if (!uid) {
    await e.reply(
      isOther
        ? '对方还没有账号数据哦~'
        : `你还没有账号数据哦~ 请发「${rulePrefix}导入数据」采集后再试。`,
    )
    return true
  }

  const uidData = loadUidData(uid, setting.yunzaiPath)
  if (!uidData) {
    await e.reply(
      isOther
        ? `对方 UID ${uid} 还没有游戏数据。`
        : `当前 UID ${uid} 还没有游戏数据。请发「${rulePrefix}导入数据」采集后再试。`,
    )
    return true
  }

  const view = buildCharacterPanel(uidData, heroId, {
    heroMap: game.heros,
    spirits: game.spirits,
    accessories: game.accessories,
  })
  if (!view) {
    const official = game.heros?.[heroId]?.name || name
    await e.reply(
      isOther
        ? `对方还没有「${official}」`
        : `当前 UID 还没有「${official}」`,
    )
    return true
  }

  return await render(e, 'panel/character', view, {
    cache: 'panel',
    cacheKey: `${uid}/char/${heroId}`,
  })
}

// 查看 / 切换已绑定 UID；@他人时仅查看对方，不可改对方 active
async function uid(e, uidOrIndex) {
  const qq = resolveTargetQq(e)
  const isOther = qq && qq !== String(e.user_id)
  let info
  try {
    if (uidOrIndex && !isOther) {
      info = await user.changeUids(qq, uidOrIndex)
    } else {
      info = await user.getUserInfo(qq)
    }
  } catch (err) {
    e.reply(err?.message || String(err))
    return
  }

  return replyUidList(e, qq, info, { readonly: isOther })
}
