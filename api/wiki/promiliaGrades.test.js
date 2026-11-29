import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizePromiliaGrades } from './promiliaGrades.js'

test('normalizePromiliaGrades keeps id/grade/title/description/icon/cost', () => {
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
      icon: '/media/hero-native/tex_hero_grade_icon_01_illustration.webp',
      cost: '1100000#1',
    },
  ])
})

test('normalizePromiliaGrades returns [] for missing or invalid input', () => {
  assert.deepEqual(normalizePromiliaGrades(null), [])
  assert.deepEqual(normalizePromiliaGrades(undefined), [])
  assert.deepEqual(normalizePromiliaGrades({}), [])
})
