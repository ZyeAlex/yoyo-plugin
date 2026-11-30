// utils/panel/character-panel.js
import { resolveHeroHeadIcon } from '../gacha/analyze.js'
import { formatPanelTime } from './uid-panel.js'
import { buildCharacterGear } from './character-gear.js'

function heroOf(id, heroMap) {
  if (!heroMap || id == null) return null
  return heroMap[String(id)] || heroMap[id] || null
}

export function findOwnedCharacter(uidData, heroId) {
  const want = String(heroId ?? '').trim()
  if (!want) return null
  const list = Array.isArray(uidData?.characters) ? uidData.characters : []
  return list.find((row) => String(row?.id) === want) || null
}

/**
 * @returns {object|null}
 */
export function buildCharacterPanel(uidData, heroId, options = {}) {
  const character = findOwnedCharacter(uidData, heroId)
  if (!character) return null

  const heroMap = options.heroMap || null
  const wiki = heroOf(character.id, heroMap)
  const stars = Number(character.stars ?? wiki?.rarityStars ?? 0) || 0
  const elementData = wiki?.elementData && typeof wiki.elementData === 'object' ? wiki.elementData : null
  const gear = buildCharacterGear(character, {
    spirits: options.spirits || {},
    accessories: options.accessories || [],
  })

  const name = String(character.name || wiki?.name || character.id || '未知角色')
  const level = Number(character.level) || 0
  const account = uidData?.account && typeof uidData.account === 'object' ? uidData.account : {}
  const nickname = String(account.nickname || '').trim()
  const uid = String(account.uid || '').trim()

  return {
    nickname,
    uid,
    level: Number(account.level) || 0,
    updatedAt: formatPanelTime(uidData?.updated_at),
    pageTitle: name,
    pageSubtitle: [`Lv.${level}`, elementData?.name || wiki?.element || '', wiki?.profession || '']
      .filter(Boolean)
      .join(' · '),
    hero: {
      id: character.id,
      name,
      level,
      stars,
      isFive: stars >= 5,
      hp: Number(character.hp) || 0,
      element: String(elementData?.name || wiki?.element || '').trim(),
      elementColor: elementData?.elementColor || '',
      elementIcon: elementData?.petElem || '',
      profession: String(wiki?.profession || '').trim(),
      headIcon: resolveHeroHeadIcon(character.id, heroMap),
    },
    spirit: gear.spirit,
    equipment: gear.equipment,
    stats: {
      hp: Number(character.hp) || 0,
      atk: '—',
      def: '—',
    },
  }
}