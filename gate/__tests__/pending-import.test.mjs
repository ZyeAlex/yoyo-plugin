import test from 'node:test'
import assert from 'node:assert/strict'
import {
  rememberImportRequest,
  takeImportRequest,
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
