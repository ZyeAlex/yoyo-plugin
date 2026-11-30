import test from 'node:test'
import assert from 'node:assert/strict'
import {
  rememberImportRequest,
  takeImportRequest,
  buildImportSuccessText,
} from '../pending-import.js'

test('rememberImportRequest + takeImportRequest is one-shot', () => {
  const e = {
    user_id: 10001,
    message_id: 'mid-1',
    group_id: 9701000,
    isGroup: true,
    self_id: 123,
  }
  assert.equal(rememberImportRequest(e), true)
  const rec = takeImportRequest(10001)
  assert.equal(rec.message_id, 'mid-1')
  assert.equal(rec.group_id, '9701000')
  assert.equal(takeImportRequest(10001), null)
})

test('takeImportRequest returns null when no pending user', () => {
  assert.equal(takeImportRequest('no-such-user'), null)
})

test('buildImportSuccessText includes nickname when present', () => {
  assert.equal(
    buildImportSuccessText({ uid: '14366704205', nickname: '子叶' }),
    '数据导入成功\nUID：14366704205（子叶）',
  )
  assert.equal(
    buildImportSuccessText({ uid: '14366704205' }),
    '数据导入成功\nUID：14366704205',
  )
})
