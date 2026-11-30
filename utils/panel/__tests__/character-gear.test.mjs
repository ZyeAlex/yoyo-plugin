import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCharacterGear, enrichSpirit, enrichEquipment } from '../character-gear.js'

const spirits = {
  10122: {
    id: '10122',
    name: '花之舞',
    rarityStars: 5,
    rarityClass: 4,
    profession: '猛攻',
    image: 'tex_icon_soulessenceb_101010_122.png',
    image2: 'tex_icon_soulessences_101010_122.png',
    portraitIcon: 'tex_icon_soulessences_101010_122.png',
    attrs: [
      { name: '基础攻击', lv1: '78', lv100: '650', max: '650' },
      { name: '基础生命', lv1: '430', lv100: '3600', max: '3600' },
      { name: '基础防御', lv1: '18', lv100: '148', max: '148' },
      { name: '超限强度', lv1: '38', lv100: '315', max: '315' },
    ],
    skillName: '花之舞',
    skillDesc: '携带者造成风或光超限伤害时，使自身超限强度增加11.00%。',
  },
}

const accessories = [
  {
    id: '1466011',
    name: '朝露之嬉',
    rarity: 5,
    rarityClass: 4,
    type: 3,
    typeName: '下装',
    maxEnhance: 15,
    suitId: 15,
    suitName: '愈伤的慈悲',
    suitEffect2: '造成的治疗效果提高24.0%',
    suitEffect4: '受治疗角色攻击力提高12%',
    image: 'tex_icon_equipment_item_yushangdecibei_bottoms_4_1.png',
    mainAttrs: [
      { name: '防御', base: '36', max: '148', raw0: 18, rawMax: 74, isPercent: false },
    ],
  },
  {
    id: '1467111',
    name: '青之生',
    rarity: 5,
    rarityClass: 4,
    type: 5,
    typeName: '戒指',
    maxEnhance: 15,
    suitId: 16,
    suitName: '复奏之章',
    suitEffect2: '星决蓄能恢复速度提高5%',
    image: 'tex_icon_equipment_item_fuzouzhizhang_ring_4_1.png',
    mainAttrs: [
      { name: '充能效率', base: '5.0%', max: '20.0%', raw0: 250, rawMax: 1000, isPercent: true },
      { name: '木属性伤害', base: '9.0%', max: '36.0%', raw0: 450, rawMax: 1800, isPercent: true },
    ],
  },
  {
    id: '1466411',
    name: '涟漪不息',
    rarity: 5,
    rarityClass: 4,
    type: 5,
    typeName: '戒指',
    maxEnhance: 15,
    suitId: 15,
    suitName: '愈伤的慈悲',
    suitEffect2: '造成的治疗效果提高24.0%',
    image: 'tex_icon_equipment_item_yushangdecibei_ring_4_1.png',
    mainAttrs: [
      { name: '充能效率', base: '5.0%', max: '20.0%', raw0: 250, rawMax: 1000, isPercent: true },
    ],
  },
]

test('enrichSpirit computes interpolated stats and preserves full skillDesc', () => {
  const view = enrichSpirit(
    { index: 207, item_id: 10122, name: '花之舞', stars: 5, level: 50 },
    spirits,
  )
  assert.equal(view.empty, false)
  assert.equal(view.name, '花之舞')
  assert.equal(view.stars, 5)
  assert.equal(view.level, 50)
  assert.equal(view.icon, 'tex_icon_soulessences_101010_122.png')
  assert.equal(view.mainAttrs.length, 4)
  assert.equal(view.mainAttrs[0].name, '攻击')
  assert.match(view.mainAttrs[0].value, /^\+\d+$/)
  assert.match(view.skillDesc, /超限强度增加11\.00%/)
})

test('enrichSpirit null yields empty spirit slot', () => {
  const view = enrichSpirit(null, spirits)
  assert.equal(view.empty, true)
  assert.equal(view.kind, 'spirit')
  assert.equal(view.slotLabel, '灵子')
})

test('enrichEquipment computes mainAttrs range or exact enhance value', () => {
  const unenhanced = enrichEquipment({ item_id: 1466011 }, accessories)
  assert.equal(unenhanced.name, '朝露之嬉')
  assert.equal(unenhanced.mainAttrs[0].value, '+36 ~ 148')
  assert.equal(unenhanced.suitName, '愈伤的慈悲')

  const maxLv = enrichEquipment({ item_id: 1466011, level: 15 }, accessories)
  assert.equal(maxLv.mainAttrs[0].value, '+148')

  const dualAttr = enrichEquipment({ item_id: 1467111, level: 0 }, accessories)
  assert.equal(dualAttr.mainAttrs.length, 2)
  assert.equal(dualAttr.mainAttrs[0].value, '+5.0%')
  assert.equal(dualAttr.mainAttrs[1].value, '+9.0%')
})

test('buildCharacterGear places equipment into 6 slots including dual rings', () => {
  const gear = buildCharacterGear({
    item: { item_id: 10122, level: 50 },
    equipment: [
      { item_id: 1466011, level: 15 },
      { item_id: 1467111, level: 12 },
      { item_id: 1466411, level: 15 },
    ],
  }, { spirits, accessories })

  assert.equal(gear.equipment.length, 6)
  assert.equal(gear.equipment[0].empty, true) // 武器空
  assert.equal(gear.equipment[2].name, '朝露之嬉') // 下装 type=3 → idx 2
  assert.equal(gear.equipment[4].name, '青之生') // 戒指·Ⅰ → idx 4
  assert.equal(gear.equipment[5].name, '涟漪不息') // 戒指·Ⅱ → idx 5
  assert.equal(gear.suits.length, 2)
  assert.equal(gear.suits[0].count, 2)
  assert.equal(gear.suits[0].active2, true)
})

test('missing wiki falls back to 装备#id string', () => {
  const view = enrichEquipment({ item_id: 9999999 }, accessories)
  assert.equal(view.empty, false)
  assert.equal(view.name, '装备#9999999')
  assert.equal(view.icon, '')
})

test('enrichEquipment reads wiki fixed subAttrs and skips dash placeholders', () => {
  const view = enrichEquipment(
    { item_id: 1130111 },
    [
      {
        id: '1130111',
        name: '游历者之裳',
        rarity: 2,
        rarityClass: 1,
        type: 3,
        typeName: '下装',
        maxEnhance: 5,
        image: 'tex_icon_equipment_item_suit3_5.png',
        mainAttrs: [{ name: '防御', base: '10', max: '44', raw0: 5, rawMax: 22, isPercent: false }],
        subAttrs: [
          { name: '攻击', value: '37' },
          { name: '-', value: '3.0%' },
        ],
      },
    ],
  )
  assert.deepEqual(view.subAttrs, [{ name: '攻击', value: '+37' }])
})

test('buildCharacterGear reads legacy equipped spirit without polluting equipment slots with spirit IDs', () => {
  const itemsByIndex = new Map([
    [6, { index: 6, item_id: 10059, name: '禁呪', stars: 3 }],
    [2, { index: 2, item_id: 10015, name: '黯星花', stars: 3 }],
  ])
  const gear = buildCharacterGear({
    instance_id: 7788,
    equipped: [{ index: 2, item_id: 10015, name: '黯星花', stars: 3 }],
    equip_slots: [6, 0, 0, 0, 2],
  }, {
    spirits: {
      10015: { id: '10015', name: '黯星花', rarityStars: 3, image: 'tex_s.png' },
      10059: { id: '10059', name: '禁呪', rarityStars: 3, image: 'tex_a.png' },
    },
    accessories,
    itemsByIndex,
    allEquipment: [
      { item_id: 1466011, equipped_on: 7788, level: 10 },
    ],
  })

  assert.equal(gear.spirit.name, '黯星花')
  assert.equal(gear.equipment.length, 6)
  assert.equal(gear.equipment[0].empty, true)
  assert.equal(gear.equipment[2].name, '朝露之嬉')
})
