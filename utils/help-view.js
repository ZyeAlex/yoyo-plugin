import fs from 'node:fs'
import path from 'node:path'

const ICON_FALLBACKS = {
  'tex_icon_taskitem_doll.png': 'tex_icon_pet_500001.png',
  'tex_hero_head_big_104001.png': 'tex_icon_hero_m_104001.png',
  'tex_icon_taskitem_book.png': 'tex_icon_soulessenceb_101010_121.png',
  'tex_herofavor_dec_upgradefx4.png': 'tex_icon_item_gift_T5_1.png',
  'tex_herofavor_dec_upgradefx5.png': 'tex_icon_item_gift_T5_5.png'
}

// Receives already permission-filtered groups from apps/help.js.
// Only return existing local resource paths: no network, runtime files or absolute paths.
export function buildHelpView(helpGroup, { resourceDir, rulePrefixes = [] }) {
  const available = relative => fs.existsSync(path.join(resourceDir, relative)) ? relative : ''
  const ui = name => typeof name === 'string' && /^[a-zA-Z0-9_.-]+$/.test(name)
    ? available('UI/' + name) : ''
  const prefixes = (Array.isArray(rulePrefixes) ? rulePrefixes : [])
    .map(value => String(value ?? '').replace(/^#\?/, '').trim()).filter(Boolean)
  if (!prefixes.length) prefixes.push('~')
  const iconFor = item => {
    if (String(item.title || '').includes('换老婆')) {
      const avatar = ui('tex_icon_hero_m_101010.png')
      if (avatar) return avatar
    }
    return ui(item.icon) || ui(ICON_FALLBACKS[item.icon]) ||
      ui('tex_icon_currency_cul101010_excurrency.png')
  }

  return {
    helpPrefix: prefixes[0],
    helpPrefixes: [...new Set(prefixes)],
    helpAssets: {
      splash: ui('tex_icon_hero_get_101010.png'),
      avatar: ui('tex_icon_hero_m_101010.png'),
      faction: ui('tex_icon_group_large_18.png'),
      wind: ui('tex_battle_icon_feng.png'),
      soul: ui('tex_icon_soulessences_101010_121.png'),
      logo: available('common/theme/logo_c.png')
    },
    helpGroup: (Array.isArray(helpGroup) ? helpGroup : [])
      .filter(group => group && Array.isArray(group.list) && group.list.length)
      .map(group => ({
        ...group,
        columns: group.list.some(item => String(item.title || '').length >= 8) ||
          [2, 4].includes(group.list.length) ? 2 : 3,
        countLabel: group.auth === 'master'
          ? '主人管理 · ' + group.list.length + ' 项'
          : group.list.length + ' 项指令',
        list: group.list.map(item => ({
          ...item,
          command: String(item.title || '').trim().replace(/^[#～~]+/, ''),
          hasPrefix: /^[#～~]/.test(String(item.title || '').trim()),
          iconPath: iconFor(item)
        }))
      }))
  }
}
