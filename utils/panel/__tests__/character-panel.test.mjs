import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCharacterPanel, findOwnedCharacter } from '../character-panel.js'

const heroMap = {
  101003: {
    id: 101003,
    name: '寒悠悠',
    englishName: 'HAN YOUYOU',
    rarityStars: 5,
    rarityClass: 4,
    profession: '辅助',
    element: '冰',
    elementData: { name: '冰', petElem: 'tex_icon_petelem_ice.png', elementColor: '#7dd3fc' },
    headIcon: 'tex_icon_hero_l_101003.png',
    portraitIcon: 'tex_icon_hero_get_101003.png',
  },
}

const spirits = {
  10122: { id: '10122', name: '花之舞', rarityStars: 5, rarityClass: 4, image: 'tex_a.png' },
}

const accessories = [
  {
    id: '1466011',
    name: '朝露之嬉',
    rarity: 5,
    rarityClass: 4,
    type: 3,
    typeName: '下装',
    image: 'tex_b.png',
    mainAttrs: [{ name: '防御', base: '36', max: '148', raw0: 18, rawMax: 74 }],
  },
]

const uidData = {
  updated_at: '2026-11-30T07:45:02.942Z',
  account: { uid: 14923061903, nickname: '御坂', level: 41 },
  characters: [{
    id: 101003,
    name: '寒悠悠',
    level: 24,
    stars: 5,
    hp: 3235,
    slots: [2, 3, 2, 1, 1],
    item: { item_id: 10122, name: '花之舞', stars: 5, level: 50 },
    equipment: [{ item_id: 1466011, level: 15 }],
  }],
}

test('findOwnedCharacter matches by id', () => {
  assert.equal(findOwnedCharacter(uidData, 101003)?.name, '寒悠悠')
  assert.equal(findOwnedCharacter(uidData, '999'), null)
})

test('buildCharacterPanel builds official-portrait + 10-stat + spirit + 5-equipment view', () => {
  const view = buildCharacterPanel(uidData, 101003, { heroMap, spirits, accessories })
  assert.equal(view.nickname, '御坂')
  assert.equal(view.uid, '14923061903')
  assert.equal(view.hero.name, '寒悠悠')
  assert.equal(view.hero.portraitIcon, 'tex_icon_hero_get_101003.png')
  assert.equal(view.statList.length, 10)
  assert.equal(view.statList[0].value, '3235')
  assert.equal(view.statList[1].value, '—')
  assert.equal(view.statList[3].value, '—')
  assert.equal(view.spirit.name, '花之舞')
  assert.equal(view.equipment.length, 5)
  assert.equal(view.equipment[2].name, '朝露之嬉')
  assert.equal(view.stats.hp, 3235)
  assert.equal(view.stats.atk, null)
  assert.equal(view.stats.def, null)
})

test('buildCharacterPanel returns null when not owned', () => {
  assert.equal(buildCharacterPanel(uidData, 108001, { heroMap, spirits, accessories }), null)
})

test('buildCharacterPanel preserves both canonical elements ahead of legacy element data', () => {
  const wiki = {
    ...heroMap[101003],
    elements: [
      { name: '火', petElem: 'fire.png', elementColor: '#ff6666' },
      { name: '木', petElem: 'wood.png', elementColor: '#33cc88' },
    ],
    elementsData: [{ name: '冰', petElem: 'ice.png' }],
  }
  const view = buildCharacterPanel(uidData, 101003, { heroMap: { 101003: wiki } })
  assert.deepEqual(view.hero.elements.map(e => e.name), ['火', '木'])
  assert.deepEqual(view.hero.elements.map(e => e.icon), ['fire.png', 'wood.png'])
  assert.equal(view.hero.element, '火')
  assert.equal(view.hero.elementColor, '#ff6666')
})

test('buildCharacterPanel retains legacy elementsData and single-element fallbacks', () => {
  const base = heroMap[101003]
  const legacy = buildCharacterPanel(uidData, 101003, { heroMap: {
    101003: { ...base, elements: [], elementsData: [{ name: '光', petElem: 'light.png' }, { name: '风', petElem: 'wind.png' }] },
  } })
  assert.deepEqual(legacy.hero.elements.map(e => e.name), ['光', '风'])
  const single = buildCharacterPanel(uidData, 101003, { heroMap })
  assert.deepEqual(single.hero.elements.map(e => e.name), ['冰'])
})

test('buildCharacterPanel replaces retired head names in cached wiki data', () => {
  const wiki = { ...heroMap[101003], headIcon: 'tex_hero_head_big_101003.png' }
  const view = buildCharacterPanel(uidData, 101003, { heroMap: { 101003: wiki } })
  assert.equal(view.hero.headIcon, 'tex_icon_hero_l_101003.png')
})
