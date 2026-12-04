import test from 'node:test'
import assert from 'node:assert/strict'
import { buildUidList, buildUidPanel, formatPanelTime } from '../uid-panel.js'

const heroMap = {
  108001: {
    id: 108001,
    name: '西芙',
    rarityStars: 5,
    profession: '输出',
    element: '冰',
    elementData: { name: '冰', petElem: 'tex_icon_petelem_ice.png', elementColor: '#7dd3fc' },
    headIcon: 'tex_icon_hero_l_108001.png',
  },
  199008: {
    id: 199008,
    name: '枫糖',
    rarityStars: 4,
    profession: '辅助',
    element: '火',
    elementData: { name: '火', petElem: 'tex_icon_petelem_fire.png', elementColor: '#d25556' },
    headIcon: 'tex_icon_hero_l_199008.png',
  },
}

test('formatPanelTime renders Shanghai time from unix seconds', () => {
  assert.equal(formatPanelTime(1796021690), '2026-11-30 14:54')
  assert.equal(formatPanelTime(''), '')
})

test('buildUidPanel features the highest level and lists five stars first', () => {
  const spirits = {
    190: { id: 190, name: '今日风平浪静', rarityStars: 4 },
  }
  const view = buildUidPanel({
    updated_at: '2026-11-30T07:45:02.942Z',
    account: {
      uid: 14923061903,
      nickname: '御坂1379号',
      level: 41,
      last_login_ts: 1796021690,
    },
    characters: [
      {
        id: 108001,
        name: '108001',
        level: 1,
        stars: null,
        hp: 200,
        hero_grade: 0,
        item: null,
      },
      {
        id: 199008,
        name: '199008',
        level: 27,
        stars: null,
        hp: 1876,
        hero_grade: 3,
        item: { item_id: 190, name: '190', stars: null },
      },
    ],
  }, { heroMap, spirits })

  assert.equal(view.nickname, '御坂1379号')
  assert.equal(view.uid, '14923061903')
  assert.equal(view.level, 41)
  assert.equal(view.featured.name, '枫糖')
  assert.equal(view.featured.level, 27)
  assert.equal(view.featured.grade, 3)
  assert.equal(view.featured.weapon, '今日风平浪静')
  assert.equal(view.featured.element, '火')
  assert.equal(view.pageTitle, '枫糖')
  assert.equal(view.characters[0].name, '西芙')
  assert.equal(view.characters[0].isFive, true)
  assert.equal(view.characters[0].grade, 0)
  assert.equal(view.characters[1].name, '枫糖')
  assert.equal(view.characters[1].grade, 3)
  assert.equal(view.fiveStarCount, 1)
  assert.equal(view.fourStarCount, 1)
  assert.equal(view.avgLevel, 14)
  assert.equal(view.maxLevel, 27)
  assert.match(view.updatedAt, /^2026-11-30 /)
})

test('buildUidPanel resolves names from id via wiki and ignores collected name field', () => {
  const view = buildUidPanel({
    account: { uid: '14431157335', nickname: '星八客P', level: 33 },
    characters: [
      // 即使 name 写了别的字，也只认 id → Wiki
      { id: 108001, name: '错误名字', level: 60, stars: null, hp: 5125 },
      { id: 199008, name: '199008', level: 1, stars: null, hp: 100 },
    ],
  }, { heroMap })

  assert.equal(view.featured.name, '西芙')
  assert.equal(view.pageTitle, '西芙')
  assert.equal(view.characters[0].name, '西芙')
  assert.equal(view.characters[0].stars, 5)
  assert.equal(view.characters[0].isFive, true)
  assert.equal(view.characters[1].name, '枫糖')
  assert.equal(view.fiveStarCount, 1)
})

test('buildUidPanel reads spirit from character.item only', () => {
  const spirits = {
    8: { id: 8, name: '苍鹰图腾', rarityStars: 3 },
  }
  const view = buildUidPanel({
    account: { uid: '1', nickname: '旅者', level: 2 },
    characters: [{
      id: 199008,
      name: '199008',
      level: 3,
      stars: null,
      item: { item_id: 8, name: '8', stars: null },
    }],
  }, { heroMap, spirits })

  assert.equal(view.featured.name, '枫糖')
  assert.equal(view.featured.weapon, '苍鹰图腾')
  assert.equal(view.featured.weaponStars, 3)
})

test('buildUidPanel enriches weapon name from spirits when item has only item_id', () => {
  const spirits = {
    10122: { id: 10122, name: 'wiki灵子名', rarityStars: 5 },
  }
  const view = buildUidPanel({
    account: { uid: '1', nickname: '旅者', level: 10 },
    characters: [{
      id: 199008,
      level: 20,
      stars: 4,
      item: { item_id: 10122 },
    }],
  }, { heroMap, spirits })

  assert.equal(view.featured.weapon, 'wiki灵子名')
  assert.equal(view.featured.weaponStars, 5)
})

test('buildUidList marks the active account and keeps missing data visible', () => {
  const view = buildUidList({
    qq: '10001',
    uids: ['11', '22'],
    active: 1,
    rulePrefix: '~',
  }, {
    22: {
      hasData: true,
      nickname: '御坂',
      level: 41,
      characterCount: 16,
      fiveStarCount: 5,
      updatedAt: '2026-11-30 14:55',
      headIcon: 'tex_icon_hero_l_1.png',
      featuredName: '夏儿',
    },
  })

  assert.equal(view.count, 2)
  assert.equal(view.accounts[0].index, 1)
  assert.equal(view.accounts[0].hasData, false)
  assert.equal(view.accounts[0].nickname, '尚未采集')
  assert.equal(view.current.uid, '22')
  assert.equal(view.current.active, true)
  assert.equal(view.pageTitle, '御坂')
  assert.match(view.hint, /~uid 序号/)
  assert.deepEqual(view.commands.map((item) => item.cmd), [
    '~面板',
    '~抽卡记录',
  ])
})

test('buildUidPanel keeps an empty roster readable', () => {
  const view = buildUidPanel({
    account: { uid: '9', nickname: '', level: 1 },
    characters: [],
  })
  assert.equal(view.hasCharacters, false)
  assert.equal(view.featured, null)
  assert.equal(view.pageTitle, '星临者')
  assert.equal(view.characterCount, 0)
})
