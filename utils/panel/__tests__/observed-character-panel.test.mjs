import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCharacterPanel } from '../character-panel.js'
import { enrichSpirit, enrichEquipment } from '../character-gear.js'

test('observed gate values feed all ten stats with percentage points', () => {
  const character = { id: 108001, level: 60, cons: 2, ascension: 6,
    favorability_level: 3, favorability_exp: 104, fight_favorability_exp: 22,
    stats_observation: { status: 'observed', observed_at: 100 },
    stats: { hp: 1250, atk: 120, def: 25, dmg_bonus: 10, crit_rate: 5,
      crit_dmg: 150, overlimit: 120, break_val: 375, energy_regen: 4, heal_bonus: 0 },
    skills: [4, 3, 2, 4, 1].map((level) => ({ level })),
  }
  const panel = buildCharacterPanel({ characters: [character] }, 108001,
    { heroMap: { 108001: { skills: [{}, {}, {}, {}, {}] } } })
  assert.deepEqual(panel.statList.map((s) => s.value),
    ['1250', '120', '25', '10.0%', '5.0%', '150.0%', '120', '375', '4.0%', '0.0%'])
  assert.deepEqual(panel.hero.favorability, { level: 3, exp: 104, fightExp: 22 })
  assert.equal(panel.hero.cons, 2)
  assert.equal(panel.hero.rank, 2)
  assert.equal(panel.hero.ascension, 6)
  assert.deepEqual(panel.hero.skills.map((s) => s.level), [4, 3, 2, 4, 1])
})

test('partial and unsupported observations do not display stale stats', () => {
  for (const status of ['unobserved', 'partial', 'unsupported', 'stale']) {
    const panel = buildCharacterPanel({ characters: [{ id: 108001, hp: 99,
      stats: { atk: 999 }, stats_observation: { status } }] }, 108001)
    assert(panel.statList.every((s) => s.value === '—'))
    assert.equal(panel.stats.hp, null)
    assert.equal(panel.stats.atk, null)
  }
})

test('zero affection and zero grade survive without inventing a value when missing', () => {
  const panel = buildCharacterPanel({ characters: [{ id: 108001, hero_grade: 0,
    ascension: 6, favorability_level: 0, favorability_exp: 0, fight_favorability_exp: 0 }] }, 108001)
  assert.equal(panel.hero.cons, 0)
  assert.equal(panel.hero.rank, 0)
  assert.deepEqual(panel.hero.favorability, { level: 0, exp: 0, fightExp: 0 })
  const absent = buildCharacterPanel({ characters: [{ id: 108001 }] }, 108001)
  assert.equal(absent.hero.cons, null)
  assert.equal(absent.hero.favorability.level, null)
})

test('observed equipment values win over wiki interpolation and preserve percentages', () => {
  const raw = { item_id: 10001, level: 50, refine: 3,
    main_attrs: [{ attr_id: 1, name: '攻击', value: 348, display: '348' }],
    sub_attrs: [{ attr_id: 7, name: '暴击率', value: 2.6, display: '2.6%', is_percent: true }] }
  const spirit = enrichSpirit(raw, { 10001: { attrs: [{ name: '攻击', lv1: '78', max: '650' }] } })
  assert.equal(spirit.mainAttrs[0].value, '+348')
  assert.equal(spirit.affix, 3)
  const equipment = enrichEquipment(raw)
  assert.equal(equipment.mainAttrs[0].value, '+348')
  assert.equal(equipment.subAttrs[0].value, '+2.6%')
})
