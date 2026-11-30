import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizePanelHeroQuery,
  shouldHandleCharacterPanel,
} from '../character-panel.js'

test('normalizePanelHeroQuery strips a single rule-prefix character', () => {
  assert.equal(normalizePanelHeroQuery('#刻晴'), '刻晴')
  assert.equal(normalizePanelHeroQuery('~寒悠悠'), '寒悠悠')
  assert.equal(normalizePanelHeroQuery('～测试'), '测试')
  assert.equal(normalizePanelHeroQuery('  刻晴  '), '刻晴')
  assert.equal(normalizePanelHeroQuery(''), '')
  assert.equal(normalizePanelHeroQuery('   '), '')
})

test('shouldHandleCharacterPanel returns heroId only when wiki resolves', () => {
  const getHeroId = (name) => (name === '刻晴' ? 100001 : null)
  assert.equal(shouldHandleCharacterPanel('#刻晴', getHeroId), 100001)
  assert.equal(shouldHandleCharacterPanel('未知面板', getHeroId), null)
  assert.equal(shouldHandleCharacterPanel('', getHeroId), null)
})