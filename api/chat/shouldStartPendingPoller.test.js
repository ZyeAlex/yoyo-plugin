import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { shouldStartPendingPoller } from './shouldStartPendingPoller.js'

describe('shouldStartPendingPoller', () => {
  it('starts when busy.tools present (hold speak)', () => {
    assert.equal(
      shouldStartPendingPoller({
        reason: 'hold',
        busy: { tools: [{ id: 'speak', name: '准备开口' }] },
      }),
      true,
    )
  })

  it('does not start on bare hold without busy', () => {
    assert.equal(shouldStartPendingPoller({ reason: 'hold', action: 'skip' }), false)
  })

  it('starts for tool_started even without busy', () => {
    assert.equal(shouldStartPendingPoller({ reason: 'tool_started' }), true)
  })

  it('starts for tool_running_listen', () => {
    assert.equal(shouldStartPendingPoller({ reason: 'tool_running_listen' }), true)
  })

  it('skips glance_wait / heat_silent', () => {
    assert.equal(shouldStartPendingPoller({ reason: 'glance_wait' }), false)
    assert.equal(shouldStartPendingPoller({ reason: 'heat_silent' }), false)
  })
})
