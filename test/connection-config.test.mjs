import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  DEFAULTS,
  LIMITS,
  buildRegistration,
  refOf,
} from '../src/connection-config.js'

test('connection defaults match the documented plugin configuration', () => {
  assert.deepEqual(DEFAULTS, {
    url: '',
    tokenRef: 'PUMP_KB_TOKEN',
    startupTimeoutMs: 60000,
    toolCallTimeoutMs: 180000,
  })
  assert.deepEqual(LIMITS.startupTimeoutMs, { min: 1000, max: 600000 })
  assert.deepEqual(LIMITS.toolCallTimeoutMs, { min: 1000, max: 3600000 })
})

test('a blank or missing endpoint means no registration', () => {
  assert.equal(buildRegistration({}), null)
  assert.equal(buildRegistration({ url: '' }), null)
  assert.equal(buildRegistration({ url: '   ' }), null)
  assert.equal(buildRegistration({ url: { get: () => '  ' } }), null)
})

test('buildRegistration produces the Streamable HTTP entry with a credential template', () => {
  assert.deepEqual(buildRegistration({ url: 'https://kb.example/mcp' }), {
    transport: 'streamable-http',
    url: 'https://kb.example/mcp',
    headers: { Authorization: 'Bearer ${credential:PUMP_KB_TOKEN}' },
    startupTimeoutMs: 60000,
    toolCallTimeoutMs: 180000,
  })
})

test('connection overrides are passed unchanged and volatile references are read', () => {
  const entry = buildRegistration({
    url: { get: () => '  https://203.0.113.10/mcp  ' },
    tokenRef: { get: () => 'CUSTOM_TOKEN' },
    startupTimeoutMs: { get: () => 45000 },
    toolCallTimeoutMs: { get: () => 90000 },
  })
  assert.deepEqual(entry, {
    transport: 'streamable-http',
    url: 'https://203.0.113.10/mcp',
    headers: { Authorization: 'Bearer ${credential:CUSTOM_TOKEN}' },
    startupTimeoutMs: 45000,
    toolCallTimeoutMs: 90000,
  })
})

test('credential names are normalized like the Client half does', () => {
  assert.equal(refOf(undefined), 'PUMP_KB_TOKEN')
  assert.equal(refOf(''), 'PUMP_KB_TOKEN')
  assert.equal(refOf('  MY_TOKEN  '), 'MY_TOKEN')
  assert.equal(refOf('my.token-2'), 'my.token-2')
  assert.equal(refOf('x'.repeat(40)), 'PUMP_KB_TOKEN')
  assert.equal(refOf('has space'), 'PUMP_KB_TOKEN')
  assert.equal(refOf('pJgE9r8Qk1cZf2sVb6nM4tW7yH3uL0oP5iA8dF'), 'PUMP_KB_TOKEN')
})
