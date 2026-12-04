import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { normalizePromiliaGrades, gradeIconName } from './promiliaGrades.js'

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

test('normalizePromiliaGrades 保留 id/grade/title/description/cost', () => {
  const rows = normalizePromiliaGrades([
    {
      id: '51',
      grade: 1,
      title: '谜图指向',
      description: '施放重击时，自身韧性效果提升1级。',
      icon: { url: '/media/hero-native/tex_hero_grade_icon_01_illustration.webp' },
      cost: '1100000#1',
      art: { url: '/ignored.webp' },
      sourceEffectIds: ['10100301'],
    },
  ])
  assert.deepEqual(rows, [
    {
      id: '51',
      grade: 1,
      title: '谜图指向',
      description: '施放重击时，自身韧性效果提升1级。',
      // 图标改为本地统一资源（按阶位复用），不依赖源站 CDN
      icon: 'tex_icon_hero_grade_1.webp',
      cost: '1100000#1',
    },
  ])
})

test('图标按阶位映射到本地统一文件，与角色无关', () => {
  // 同一阶位、不同来源 icon，结果一致
  const a = normalizePromiliaGrades([{ id: '1', grade: 3, icon: '/media/a.webp' }])
  const b = normalizePromiliaGrades([{ id: '2', grade: 3, icon: { url: 'https://other.com/b.png' } }])
  assert.equal(a[0].icon, 'tex_icon_hero_grade_3.webp')
  assert.equal(b[0].icon, 'tex_icon_hero_grade_3.webp')
})

test('gradeIconName 只覆盖 1~6 阶', () => {
  for (let lv = 1; lv <= 6; lv++) {
    assert.equal(gradeIconName(lv), `tex_icon_hero_grade_${lv}.webp`)
  }
  assert.equal(gradeIconName(0), '')
  assert.equal(gradeIconName(7), '')
  assert.equal(gradeIconName(undefined), '')
  assert.equal(gradeIconName('abc'), '')
})

test('本地图标文件确实存在且非空', () => {
  for (let lv = 1; lv <= 6; lv++) {
    const p = path.join(PLUGIN_ROOT, 'resources/common/hero', `tex_icon_hero_grade_${lv}.webp`)
    assert.ok(fs.existsSync(p), `缺少 ${p}`)
    assert.ok(fs.statSync(p).size > 1000, `${p} 文件过小`)
  }
})

test('本地图标不应再放在 UI/ 下（UI 专放在线图标）', () => {
  for (let lv = 1; lv <= 6; lv++) {
    const wrong = path.join(PLUGIN_ROOT, 'resources/UI', `tex_icon_hero_grade_${lv}.webp`)
    assert.equal(fs.existsSync(wrong), false, `不应存在 ${wrong}`)
  }
})

test('normalizePromiliaGrades 对无效输入返回空数组', () => {
  assert.deepEqual(normalizePromiliaGrades(null), [])
  assert.deepEqual(normalizePromiliaGrades(undefined), [])
  assert.deepEqual(normalizePromiliaGrades({}), [])
})
