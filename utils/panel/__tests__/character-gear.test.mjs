// utils/panel/__tests__/character-gear.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCharacterGear, enrichSpirit, enrichEquipment } from '../character-gear.js'

const spirits = {
  10122: { id: '10122', name: '花之舞', rarityStars: 5, image: 'tex_icon_soulessences_10122.png' },
}

const accessories = [
  {
    id: '1210111',
    name: '测试下装',
    rarity: 4,
    typeName: '下装',
    image: 'tex_icon_equipment_item_pants_1.png',
  },
]

test('enrichSpirit prefers inline name/stars then wiki icon', () => {
  const view = enrichSpirit(
    { index: 207, item_id: 10122, name: '花之舞', stars: 5, level: 50 },
    spirits,
  )
  assert.equal(view.empty, false)
  assert.equal(view.name, '花之舞')
  assert.equal(view.stars, 5)
  assert.equal(view.level, 50)
  assert.equal(view.icon, 'tex_icon_soulessences_10122.png')
})

test('enrichSpirit null yields empty slot', () => {
  const view = enrichSpirit(null, spirits)
  assert.equal(view.empty, true)
  assert.equal(view.name, '')
  assert.equal(view.icon, '')
})

test('enrichEquipment looks up accessory by item_id', () => {
  const view = enrichEquipment(
    { index: 189, item_id: 1210111, set_id: 1270111 },
    accessories,
  )
  assert.equal(view.empty, false)
  assert.equal(view.name, '测试下装')
  assert.equal(view.stars, 4)
  assert.equal(view.typeName, '下装')
  assert.equal(view.icon, 'tex_icon_equipment_item_pants_1.png')
  assert.equal(view.setId, '1270111')
})

test('buildCharacterGear pads equipment to 5 slots', () => {
  const gear = buildCharacterGear({
    item: { item_id: 10122, name: '花之舞', stars: 5 },
    equipment: [{ item_id: 1210111 }],
  }, { spirits, accessories })

  assert.equal(gear.spirit.name, '花之舞')
  assert.equal(gear.equipment.length, 5)
  assert.equal(gear.equipment[0].empty, false)
  assert.equal(gear.equipment[1].empty, true)
  assert.equal(gear.equipment[4].empty, true)
})

test('missing wiki falls back to item_id string', () => {
  const view = enrichEquipment({ item_id: 9999999 }, accessories)
  assert.equal(view.empty, false)
  assert.equal(view.name, '9999999')
  assert.equal(view.icon, '')
})