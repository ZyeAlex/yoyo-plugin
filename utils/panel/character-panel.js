import { buildCharacterGear } from './character-gear.js'
import { formatPanelTime } from './uid-panel.js'
import { pickDisplayName } from './display-name.js'

const SKILL_KIND_SHORT = ['普攻', '星鸣', '星决', '星携', '星赐']

export function normalizePanelHeroQuery(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return ''
  return s.replace(/^[#~～*？?]+/, '').trim()
}

export function shouldHandleCharacterPanel(raw, getHeroId) {
  const name = normalizePanelHeroQuery(raw)
  if (!name || typeof getHeroId !== 'function') return null
  return getHeroId(name) || null
}

export function findOwnedCharacter(uidData, heroId) {
  const wantId = String(heroId)
  const chars = Array.isArray(uidData?.characters) ? uidData.characters : []
  return chars.find((c) => String(c?.id) === wantId) || null
}

function normalizeElements(wiki = {}) {
  // 兼容 normalizeHero 输出的 wiki.elements 与历史 wiki.elementsData，避免双属性角色漏显第二元素
  const list = Array.isArray(wiki.elements) && wiki.elements.length
    ? wiki.elements
    : Array.isArray(wiki.elementsData) && wiki.elementsData.length
      ? wiki.elementsData
      : wiki.elementData
        ? [wiki.elementData]
        : []

  return list
    .filter(Boolean)
    .map((e) => ({
      name: e.name || '',
      color: e.elementColor || '#38bdf8',
      icon: e.petElem || e.icon?.[0] || '',
    }))
}

function buildSkillBadges(wiki = {}, character = {}) {
  const wikiSkills = Array.isArray(wiki.skills) ? wiki.skills : []
  const rawSlots = Array.isArray(character.slots) ? character.slots : []
  const rawSkills = Array.isArray(character.skills) ? character.skills : []

  return wikiSkills.slice(0, 5).map((s, idx) => {
    const lvFromSkill = Number(rawSkills[idx]?.level ?? rawSkills[idx]?.lv)
    const lvFromSlot = Number(rawSlots[idx])
    const lv = Number.isFinite(lvFromSkill) && lvFromSkill > 0
      ? lvFromSkill
      : Number.isFinite(lvFromSlot) && lvFromSlot > 0
        ? lvFromSlot
        : 1

    return {
      name: s.name || SKILL_KIND_SHORT[idx] || `技能${idx + 1}`,
      shortKind: SKILL_KIND_SHORT[idx] || '技能',
      icon: s.icon || '',
      level: lv,
    }
  })
}

/**
 * 构建定弦列表
 *
 * 解锁阶数来自 Gate 采集的 hero_grade（0 = 尚未解锁）；
 * 条目内容（名称/描述/图标）来自 Wiki，已按阶位映射到本地图标。
 * 未获得 Wiki 数据时返回空数组，模板不渲染该区块。
 *
 * @param {object} wiki
 * @param {object} character
 * @returns {{ grade: number, title: string, description: string, icon: string, unlocked: boolean }[]}
 */
function buildGradeList(wiki = {}, character = {}) {
  const list = Array.isArray(wiki?.grades) ? wiki.grades : []
  if (!list.length) return []
  const unlocked = Number(character?.hero_grade ?? 0) || 0
  return list.map((g) => {
    const grade = Number(g?.grade) || 0
    return {
      grade,
      title: g?.title || '',
      description: g?.description || '',
      icon: g?.icon || '',
      unlocked: grade > 0 && grade <= unlocked,
    }
  })
}

function formatStatNum(val, fallback = '—', suffix = '') {
  if (val === undefined || val === null || val === '') return fallback
  const n = Number(val)
  if (!Number.isFinite(n)) return String(val)
  if (suffix === '%') return `${n.toFixed(1)}%`
  return String(Math.round(n))
}

function isPositiveStat(val) {
  if (val === undefined || val === null || val === '') return false
  const n = Number(String(val).replace(/%/g, ''))
  return Number.isFinite(n) && n > 0
}

/**
 * 参考 biligame wiki 角色属性表（如洛卿）精选 10 项核心战斗属性，
 * 百分比使用百分点（5=5%）；缺失观测显示 —，真实 0 仍显示 0。
 */
function buildCombatStats(character = {}) {
  if (character.stats_observation && character.stats_observation.status !== 'observed') {
    character = {}
  }
  const s = character.stats && typeof character.stats === 'object' ? character.stats : {}
  const hpRaw = character.hp ?? s.hp
  const atkRaw = character.atk ?? character.attack ?? s.atk
  const defRaw = character.def ?? character.defense ?? s.def
  const dmgRaw = character.dmg_bonus ?? s.dmg_bonus
  const crRaw = character.crit_rate ?? s.crit_rate
  const cdRaw = character.crit_dmg ?? s.crit_dmg
  const brkIntRaw = character.overlimit ?? s.overlimit
  const toughRaw = character.break_val ?? s.break_val
  const erRaw = character.energy_regen ?? s.energy_regen
  const healRaw = character.heal_bonus ?? s.heal_bonus

  return [
    { key: 'hp', label: '生命', icon: 'tex_icon_status_hp.png', value: formatStatNum(hpRaw), active: isPositiveStat(hpRaw) },
    { key: 'atk', label: '攻击', icon: 'tex_icon_status_atk.png', value: formatStatNum(atkRaw), active: isPositiveStat(atkRaw) },
    { key: 'def', label: '防御', icon: 'tex_icon_status_def.png', value: formatStatNum(defRaw), active: isPositiveStat(defRaw) },
    { key: 'dmg', label: '伤害增幅', icon: 'tex_icon_status_zf.png', value: formatStatNum(dmgRaw, '—', '%'), active: isPositiveStat(dmgRaw) },
    { key: 'crit', label: '暴击率', icon: 'tex_icon_status_bjl.png', value: formatStatNum(crRaw, '—', '%'), active: isPositiveStat(crRaw) },
    { key: 'cdmg', label: '暴击伤害', icon: 'tex_icon_status_bjsh.png', value: formatStatNum(cdRaw, '—', '%'), active: isPositiveStat(cdRaw) },
    { key: 'overlimit', label: '超限强度', icon: 'tex_icon_status_jstk.png', value: formatStatNum(brkIntRaw), active: isPositiveStat(brkIntRaw) },
    { key: 'tough', label: '破韧值', icon: 'tex_icon_status_star2.png', value: formatStatNum(toughRaw), active: isPositiveStat(toughRaw) },
    { key: 'er', label: '能量回复', icon: 'tex_icon_status_nlhfzf.png', value: formatStatNum(erRaw, '—', '%'), active: isPositiveStat(erRaw) },
    { key: 'heal', label: '治疗加成', icon: 'tex_icon_status_zhljc.png', value: formatStatNum(healRaw, '—', '%'), active: isPositiveStat(healRaw) },
  ]
}

/**
 * 构建单角色详情面板渲染上下文（官方立绘与10项属性 → 灵子+5件装备六宫格 → 套装激活）
 * @param {object} uidData 归一化后的 UID 档案
 * @param {string|number} heroId 目标角色 ID
 * @param {{ heroMap?: object, heroes?: object, spirits?: object, accessories?: array|object }} [gameMaps]
 */
export function buildCharacterPanel(uidData, heroId, gameMaps = {}) {
  const wantId = String(heroId)
  const found = findOwnedCharacter(uidData, wantId)
  if (!found) return null

  const heroMap = gameMaps.heroMap || gameMaps.heroes || {}
  const spiritMap = gameMaps.spirits || {}
  const accessoryList = gameMaps.accessories || []
  const wiki = heroMap[wantId] || heroMap[Number(wantId)] || {}

  const itemsByIndex = new Map()
  for (const it of Array.isArray(uidData?.items) ? uidData.items : []) {
    if (it && it.index != null) itemsByIndex.set(Number(it.index), it)
  }

  const stars = Number(found.stars) || Number(wiki?.rarityStars) || 0
  const rarityClass = Number(wiki?.rarityClass)
  const rarityIndex = stars > 0
    ? Math.min(4, Math.max(0, stars - 1))
    : (Number.isFinite(rarityClass) ? rarityClass : 3)

  const portraitIcon = wiki?.portraitIcon || `tex_icon_hero_get_${wantId}.png`
  const wikiHeadIcon = wiki?.headIcon || wiki?.cardIcon || ''
  const headIcon = wikiHeadIcon && !wikiHeadIcon.startsWith('tex_hero_head_big_')
    ? wikiHeadIcon
    : `tex_icon_hero_l_${wantId}.png`

  const elements = normalizeElements(wiki)
  const primaryElement = elements[0] || {
    name: wiki?.element || '',
    color: wiki?.elementData?.elementColor || '#38bdf8',
    icon: wiki?.elementData?.petElem || '',
  }

  const gear = buildCharacterGear(found, {
    spirits: spiritMap,
    accessories: accessoryList,
    itemsByIndex,
    allEquipment: Array.isArray(uidData?.equipment) ? uidData.equipment : [],
  })

  const account = uidData?.account || uidData?.player || {}
  const uid = String(account.uid ?? uidData?.uid ?? '')
  const nickname = String(account.nickname ?? account.name ?? '星临者').trim() || '星临者'
  const playerLevel = Number(account.level) || 0
  const updatedAt = formatPanelTime(uidData?.updated_at ?? uidData?.captured_at)
  const statList = buildCombatStats(found)
  const equippedCount = gear.equipment.filter((e) => !e.empty).length

  return {
    uid,
    nickname,
    playerName: nickname,
    level: playerLevel,
    playerLevel,
    updatedAt,
    capturedAtText: updatedAt,
    hero: {
      id: wantId,
      // data.json v2：不读采集 name，只用 id 查本地图鉴
      name: pickDisplayName(wantId, wiki?.name),
      englishName: wiki?.englishName || '',
      level: Number(found.level) || 1,
      stars,
      isFiveStar: stars >= 5 || rarityIndex >= 4,
      rarityIndex,
      // hero_grade 是定弦（resonance grade）阶数，不是「星脉」
      grade: Number(found.hero_grade ?? 0) || 0,
      ascension: found.ascension ?? null,
      favorability: {
        level: found.favorability_level ?? found.native?.favorability_lv ?? null,
        exp: found.favorability_exp ?? found.native?.favorability_exp ?? null,
        fightExp: found.fight_favorability_exp ?? found.native?.fight_favorability_exp ?? null,
      },
      statsObservation: found.stats_observation ?? null,
      element: primaryElement.name,
      elementColor: primaryElement.color,
      elementIcon: primaryElement.icon,
      elements,
      profession: wiki?.profession || '',
      professionIcon: wiki?.professionData?.icon?.[0] || '',
      group: wiki?.group || '',
      groupIcon: wiki?.groupData?.icon?.[2] || wiki?.groupData?.icon?.[0] || '',
      rarityClass: rarityIndex + 1,
      portraitIcon,
      headIcon,
      skills: buildSkillBadges(wiki, found),
      stats: statList,
      // 定弦：解锁阶数来自 Gate 的 hero_grade，条目内容来自 Wiki
      grades: buildGradeList(wiki, found),
    },
    statList,
    stats: {
      hp: statList[0].value === '—' ? null : Number(found.hp ?? found.stats?.hp),
      atk: statList[1].value === '—' ? null : Number(found.atk ?? found.attack ?? found.stats?.atk),
      def: statList[2].value === '—' ? null : Number(found.def ?? found.defense ?? found.stats?.def),
    },
    spirit: gear.spirit,
    equipment: gear.equipment,
    suits: gear.suits,
    equippedCount,
  }
}
