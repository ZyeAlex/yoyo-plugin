import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildHelpView } from '../help-view.js'

function fixture(t, files = []) {
  const resourceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yoyo-help-'))
  t.after(() => fs.rmSync(resourceDir, { recursive: true, force: true }))
  for (const file of files) {
    const target = path.join(resourceDir, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, '')
  }
  return { resourceDir }
}

test('normalizes configured prefixes without hard-coding a server prefix', t => {
  const view = buildHelpView([], { ...fixture(t), rulePrefixes: ['#?蓝原', '~', '~'] })
  assert.equal(view.helpPrefix, '蓝原')
  assert.deepEqual(view.helpPrefixes, ['蓝原', '~'])
})
test('handles missing configuration and assets without broken image paths', t => {
  const view = buildHelpView(null, fixture(t))
  assert.equal(view.helpPrefix, '~')
  assert.deepEqual(view.helpGroup, [])
  assert.ok(Object.values(view.helpAssets).every(value => value === ''))
})
test('uses existing official artwork and portable relative paths', t => {
  const view = buildHelpView([], fixture(t, ['UI/tex_icon_hero_get_101010.png']))
  assert.equal(view.helpAssets.splash, 'UI/tex_icon_hero_get_101010.png')
  assert.ok(!JSON.stringify(view).includes('/root/'))
})
test('resolves missing icons and retains direct assets when present', t => {
  const options = fixture(t, ['UI/tex_icon_pet_500001.png', 'UI/direct.png'])
  const view = buildHelpView([{ list: [{ title: '#奇波图鉴', icon: 'tex_icon_taskitem_doll.png' },
    { title: '#测试', icon: 'direct.png' }] }], options)
  assert.equal(view.helpGroup[0].list[0].iconPath, 'UI/tex_icon_pet_500001.png')
  assert.equal(view.helpGroup[0].list[1].iconPath, 'UI/direct.png')
})
test('rejects icon traversal outside the UI directory', t => {
  const view = buildHelpView([{ list: [{ icon: '../secret.png' }] }],
    fixture(t, ['secret.png']))
  assert.equal(view.helpGroup[0].list[0].iconPath, '')
})
test('uses two columns for long commands and three for short command groups', t => {
  const view = buildHelpView([
    { list: [{ title: '#上传寒悠悠图片' }] },
    { list: [{ title: '#签到' }, { title: '#抽卡' }, { title: '#UID' }] }
  ], fixture(t))
  assert.equal(view.helpGroup[0].columns, 2)
  assert.equal(view.helpGroup[1].columns, 3)
})
test('does not mutate or restore groups removed by caller permission filtering', t => {
  const source = [{ group: '普通', list: [{ title: '#签到', desc: '签到' }] }]
  const before = JSON.stringify(source)
  const view = buildHelpView(source, fixture(t))
  assert.equal(JSON.stringify(source), before)
  assert.equal(view.helpGroup.length, 1)
  assert.equal(view.helpGroup[0].list[0].command, '签到')
  assert.equal(view.helpGroup[0].list[0].hasPrefix, true)
})
test('labels master-only groups and keeps unprefixed titles', t => {
  const view = buildHelpView([{ auth: 'master', list: [{ title: '管理说明' }] }], fixture(t))
  assert.equal(view.helpGroup[0].countLabel, '主人管理 · 1 项')
  assert.equal(view.helpGroup[0].list[0].hasPrefix, false)
})
