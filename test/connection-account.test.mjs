import assert from 'node:assert/strict'
import { test } from 'node:test'

import { PACKAGE_NAME, SERVER_NAME } from '../src/constants.js'
import { CONNECTION_OPERATIONS, createConnectionSource, presentConnection } from '../src/connection-account.js'
import { makeHost } from './_helpers.mjs'

function server(status) {
  return { name: SERVER_NAME, configured: false, status }
}

test('presentConnection maps an unregistered server to an actionable not-configured state', () => {
  const display = presentConnection({ account: undefined })
  // "disconnected" would open the official activation modal, whose Connect
  // button can only replay a registered operation that does not exist yet.
  assert.equal(display.phase, 'unavailable')
  assert.equal(display.status.zh, '未配置')
  assert.match(display.detail.zh, /连接设置/)
  assert.match(display.detail.en, /Connection settings/)
  assert.equal(display.buttons.length, 0)
  assert.equal(display.connect, undefined)
})

test('presentConnection maps the manager status onto the connector account phases', () => {
  const connected = presentConnection({ account: server({ state: 'connected', toolCount: 1, connectedAt: 1 }) })
  assert.equal(connected.phase, 'connected')
  assert.equal(connected.badge.zh, '已连接')
  assert.equal(connected.detail.en, '1 MCP tool loaded upstream; the model sees all of them.')
  assert.equal(connected.buttons[0].command.operation, 'retry')

  assert.equal(presentConnection({ account: server({ state: 'connecting', attempt: 0 }) }).phase, 'connecting')
  assert.equal(
    presentConnection({ account: server({ state: 'reconnecting', attempt: 1, maxAttempts: 10, nextRetryAtMs: 2, lastError: 'x' }) }).phase,
    'connecting',
  )

  const closed = presentConnection({ account: server({ state: 'closed', result: { closeConfirmed: true } }) })
  assert.equal(closed.phase, 'disconnected')
  assert.deepEqual(closed.connect, { kind: 'start', operation: 'retry' })
  assert.equal(closed.buttons[0].variant, 'primary')
})

test('presentConnection separates recoverable failures from unavailable states', () => {
  for (const reason of ['gave-up', 'reconnect-disabled']) {
    const display = presentConnection({
      account: server({ state: 'failed', reason, lastError: 'server unreachable' }),
    })
    assert.equal(display.phase, 'disconnected')
    assert.deepEqual(display.failure.details, ['server unreachable'])
  }

  const loadFailure = presentConnection({
    account: server({ state: 'failed', reason: 'load', lastError: 'bad url' }),
  })
  assert.equal(loadFailure.phase, 'unavailable')
  assert.equal(loadFailure.buttons.length, 1)
  assert.deepEqual(loadFailure.failure.details, ['bad url'])

  const unclosed = presentConnection({
    account: server({ state: 'failed', reason: 'unclosed-generation' }),
  })
  assert.equal(unclosed.phase, 'unavailable')
  assert.equal(unclosed.buttons.length, 0)

  const cleanup = presentConnection({
    account: server({ state: 'failed', reason: 'cleanup', result: { closeConfirmed: false, cleanupError: 'stuck' } }),
  })
  assert.equal(cleanup.phase, 'unavailable')
  assert.equal(cleanup.buttons.length, 0)
  assert.deepEqual(cleanup.failure.details, ['stuck'])

  const credentials = presentConnection({
    account: server({ state: 'waiting-credentials', lastError: 'missing token' }),
  })
  assert.equal(credentials.phase, 'unavailable')
  assert.equal(credentials.buttons.length, 0)
  assert.match(credentials.detail.zh, /访问令牌/)
  assert.match(credentials.detail.zh, /自动重试/)

  const authorization = presentConnection({
    account: server({ state: 'waiting-authorization', lastError: 'login required' }),
  })
  assert.equal(authorization.phase, 'unavailable')
  assert.equal(authorization.buttons.length, 1)

  const disabled = presentConnection({ account: server({ state: 'disabled' }) })
  assert.equal(disabled.phase, 'unavailable')
  assert.equal(disabled.buttons.length, 0)
})

test('connection source snapshots the live manager view and observes status events', () => {
  const servers = [server({ state: 'connecting', attempt: 0 })]
  const host = makeHost({ servers })
  const source = createConnectionSource(host.ctx)

  assert.equal(source.snapshot().account.status.state, 'connecting')

  let calls = 0
  const stop = source.observe(() => { calls += 1 })
  host.emit('mcp-manager/status', 'other')
  assert.equal(calls, 0)
  host.emit('mcp-manager/status', SERVER_NAME)
  assert.equal(calls, 1)
  source.refresh()
  assert.equal(calls, 2)
  stop()
  host.emit('mcp-manager/status', SERVER_NAME)
  assert.equal(calls, 2)

  servers[0] = server({ state: 'connected', toolCount: 8, connectedAt: 1 })
  assert.equal(source.snapshot().account.status.state, 'connected')
})

test('the retry operation restarts the managed server and publishes a matching result', async () => {
  const host = makeHost({ servers: [] })
  const source = createConnectionSource(host.ctx)
  let notified = 0
  const stop = source.observe(() => { notified += 1 })

  const id = await source.start('retry')
  assert.deepEqual(host.restartCalls, [SERVER_NAME])
  const view = source.snapshot()
  assert.equal(view.result.id, id)
  assert.equal(view.result.kind, 'retry')
  assert.equal(view.result.outcome, 'succeeded')
  assert.equal(notified, 1)

  await assert.rejects(source.start('connect'), /unknown page operation/)
  await source.cancel(id)
  stop()
})

test('the retry notice describes a requested reconnect instead of a completed connection', () => {
  const notice = CONNECTION_OPERATIONS.find(operation => operation.kind === 'retry').notice
  assert.equal(notice.zh.includes('已发起重连'), true)
  assert.equal(notice.zh.includes('已重新连接'), false)
  assert.match(notice.en, /Reconnect requested/)
  assert.match(notice.en, /status above reports the result/)
})

test('the connector account key is the bundle package name', () => {
  const host = makeHost({ servers: [] })
  const source = createConnectionSource(host.ctx)
  assert.equal(typeof source.snapshot, 'function')
  assert.equal(PACKAGE_NAME, '@local/pump-kb-mcp-connection')
})
