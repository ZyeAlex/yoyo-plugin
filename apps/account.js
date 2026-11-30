import plugin from '#plugin'
import user from '#user'
import { sendGachaHelp } from '../utils/gacha-tool.js'

export const Account = plugin({
  name: '[悠悠助手]账号',
  event: 'message',
  priority: 100,
  rule: [
    {
      reg: '^#((?:删除?)|(?:解?绑定?))账?号?[Uu]?[Ii]?[Dd]?[Ss]?[\\s+]*([0-9]{1,15})$',
      fnc: bind,
    },
    {
      reg: '^#切?换?查?看?[Uu][Ii][Dd][Ss]?\\s*([0-9]{0,15})$',
      fnc: uid,
    },
  ],
})

function formatAccountMessage(qq, info) {
  const uids = Array.isArray(info?.uids) ? info.uids : []
  if (!uids.length) {
    return `QQ: ${qq}\n当前未绑定任何 UID。\n可发送 ~绑定UID <你的UID>，或发送 data.json 后回复 ~导入数据 自动绑定。`
  }
  const lines = uids.map((v, i) => `${info.active === i ? ' > ' : '   '}${i + 1}. ${v}`)
  return `QQ: ${qq}\n已绑定 UID：\n${lines.join('\n')}`
}

// 绑定 / 解绑账号
async function bind(e, op, uidOrIndex) {
  const qq = e.user_id
  const group = e.group_id
  let info

  if (op.includes('解') || op.includes('删')) {
    try {
      info = await user.unbindUids(group, qq, uidOrIndex)
    } catch (err) {
      e.reply(err?.message || String(err))
      return
    }
  } else {
    try {
      info = await user.bindUids(group, qq, uidOrIndex)
    } catch (err) {
      e.reply(err?.message || String(err))
      return
    }
    await e.reply(formatAccountMessage(qq, info))
    await sendGachaHelp(e, {
      preface: `UID 绑定成功！接下来按「导入数据帮助」采集账号数据~`,
    })
    return
  }

  e.reply(formatAccountMessage(qq, info))
}

// 查看 / 切换已绑定 UID
async function uid(e, uidOrIndex) {
  const qq = e.user_id
  let info
  try {
    if (uidOrIndex) {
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
