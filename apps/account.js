import plugin from '#plugin'
import user, { sendImportDataHelp, resolveTargetQq } from '#user'
import setting from '#setting'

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
      fnc: showPanelTodo,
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

function formatAccountMessage(qq, info) {
  const uids = Array.isArray(info?.uids) ? info.uids : []
  if (!uids.length) {
    return `QQ: ${qq}\n当前没有账号数据。\n发送 ~导入数据 获取采集工具`
  }
  const lines = uids.map((v, i) => `${info.active === i ? ' > ' : '   '}${i + 1}. ${v}`)
  return `QQ: ${qq}\n已绑定 UID：\n${lines.join('\n')}`
}

async function showImportDataHelp(e) {
  return sendImportDataHelp(e)
}

async function showPanelTodo(e) {
  const rulePrefix = getDisplayPrefix()
  await e.reply(`「${rulePrefix}面板」还在开发中，敬请期待~`)
  return true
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

  e.reply(formatAccountMessage(qq, info))
}
