// utils/panel/__tests__/character-panel.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCharacterPanel, findOwnedCharacter } from '../character-panel.js'

const heroMap = {
  101003: {
    id: 101003,
    name: '寒悠悠',
    rarityStars: 5,
    profession: '辅助',
    element: '冰',
    elementData: { name: '冰', petElem: 'tex_icon_petelem_ice.png', elementColor: '#7dd3fc' },
    headIcon: 'tex_icon_hero_l_101003.png',
  },
}

const spirits = {
  10122: { id: '10122', name: '花之舞', rarityStars: 5, image: 'tex_a.png' },
}

const accessories = [
  { id: '1210111', name: '测试下装', rarity: 4, typeName: '下装', image: 'tex_b.png' },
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
    item: { item_id: 10122, name: '花之舞', stars: 5, level: 50 },
    equipment: [{ item_id: 1210111, set_id: 1270111 }],
  }],
}

test('findOwnedCharacter matches by id', () => {
  assert.equal(findOwnedCharacter(uidData, 101003)?.name, '寒悠悠')
  assert.equal(findOwnedCharacter(uidData, '999'), null)
})

test('buildCharacterPanel builds info-card view', () => {
  const view = buildCharacterPanel(uidData, 101003, { heroMap, spirits, accessories })
  assert.equal(view.nickname, '御坂')
  assert.equal(view.uid, '14923061903')
  assert.equal(view.hero.name, '寒悠悠')
  assert.equal(view.hero.level, 24)
  assert.equal(view.hero.element, '冰')
  assert.equal(view.spirit.name, '花之舞')
  assert.equal(view.equipment.length, 5)
  assert.equal(view.equipment[0].name, '测试下装')
  assert.equal(view.stats.hp, 3235)
  assert.equal(view.stats.atk, '—')
  assert.equal(view.stats.def, '—')
  assert.equal(view.pageTitle, '寒悠悠')
})

test('buildCharacterPanel returns null when not owned', () => {
  assert.equal(buildCharacterPanel(uidData, 108001, { heroMap, spirits, accessories }), null)
})