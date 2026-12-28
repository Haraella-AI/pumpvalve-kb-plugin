import assert from 'node:assert/strict'
import { test } from 'node:test'

import { SERVER_NAME, TOOL_PREFIX } from '../src/constants.js'
import { PumpKbError } from '../src/errors.js'
import { createPumpKbService } from '../src/service.js'

function connectedView(overrides = {}) {
  return {
    name: SERVER_NAME,
    configured: false,
    status: { state: 'connected', toolCount: 8, connectedAt: 1 },
    ...overrides,
  }
}

test('status summarizes only this plugin server and stays stable', () => {
  const ctx = {
    mcpManager: { list: () => [{ name: 'other', status: { state: 'closed' } }, connectedView()] },
  }
  const service = createPumpKbService(ctx)
  assert.deepEqual(service.status(), {
    serverName: 'pump',
    state: 'connected',
    ready: true,
    toolCount: 8,
  })

  ctx.mcpManager.list = () => [{
    name: SERVER_NAME,
    status: { state: 'reconnecting', attempt: 2, maxAttempts: 10, nextRetryAtMs: 2, lastError: 'server unreachable' },
  }]
  assert.deepEqual(service.status(), {
    serverName: 'pump',
    state: 'reconnecting',
    ready: false,
    toolCount: 0,
    lastError: 'server unreachable',
  })

  ctx.mcpManager.list = () => []
  assert.deepEqual(service.status(), {
    serverName: 'pump',
    state: 'unregistered',
    ready: false,
    toolCount: 0,
  })
})

test('status reports cleanup failures as the last error', () => {
  const service = createPumpKbService({
    mcpManager: {
      list: () => [{
        name: SERVER_NAME,
        status: { state: 'failed', reason: 'cleanup', result: { closeConfirmed: false, cleanupError: 'stuck' } },
      }],
    },
  })
  assert.equal(service.status().state, 'failed')
  assert.equal(service.status().ready, false)
  assert.equal(service.status().lastError, 'stuck')
})

test('service is immutable and lists every registered pump tool', () => {
  const scope = { id: 'agent-1' }
  let seenScope
  const ctx = {
    tools: {
      getAll(requestedScope) {
        seenScope = requestedScope
        return [
          { name: 'pwsh', description: 'unrelated', parameters: {} },
          {
            name: `${TOOL_PREFIX}get_figure`,
            description: 'Fetch a figure.',
            parameters: { type: 'object', properties: {} },
          },
          {
            name: `${TOOL_PREFIX}search_book`,
            description: 'Search the books.',
            parameters: { type: 'object', properties: {} },
          },
        ]
      },
    },
  }
  const service = createPumpKbService(ctx)
  assert.equal(Object.isFrozen(service), true)
  assert.deepEqual(service.listTools(scope), [
    {
      name: 'get_figure',
      registeredName: `${TOOL_PREFIX}get_figure`,
      description: 'Fetch a figure.',
      parameters: { type: 'object', properties: {} },
    },
    {
      name: 'search_book',
      registeredName: `${TOOL_PREFIX}search_book`,
      description: 'Search the books.',
      parameters: { type: 'object', properties: {} },
    },
  ])
  assert.equal(seenScope, scope)
})

test('listTools no longer filters tools by a plugin-side switch map', () => {
  const names = [
    'search_book', 'read_page', 'read_section', 'get_figure',
    'search_formulas', 'calculate', 'search_tables', 'lookup_table', 'future-tool',
  ]
  const service = createPumpKbService({
    tools: {
      getAll: () => names.map(name => ({
        name: `${TOOL_PREFIX}${name}`,
        description: name,
        parameters: {},
      })),
    },
  })
  assert.deepEqual(service.listTools().map(tool => tool.name), names)
})

test('callTool uses DSH tools.execute with the prefixed name and execution context', async () => {
  const agent = { id: 'agent-1' }
  const controller = new AbortController()
  let captured
  const value = { content: [{ type: 'text', text: 'ok' }] }
  const ctx = {
    tools: {
      async execute(input) {
        captured = input
        return {
          results: [{ callId: input.calls[0].id, result: { isError: false, value, content: [] } }],
          additionalContexts: [],
          concluded: false,
        }
      },
    },
  }
  const service = createPumpKbService(ctx)

  const result = await service.callTool(
    'search_book',
    { query: '离心泵汽蚀余量', top_k: 5 },
    { agent, signal: controller.signal },
  )

  assert.equal(result, value)
  assert.equal(captured.calls.length, 1)
  assert.equal(captured.calls[0].type, 'tool-call')
  assert.equal(captured.calls[0].name, `${TOOL_PREFIX}search_book`)
  assert.deepEqual(JSON.parse(captured.calls[0].arguments), { query: '离心泵汽蚀余量', top_k: 5 })
  assert.equal(captured.signal, controller.signal)
  assert.equal(captured.agent, agent)
  assert.equal(captured.log, undefined)
  assert.equal(captured.toolStep, undefined)
})

test('callTool accepts an already-qualified pump name and defaults omitted arguments', async () => {
  let captured
  const ctx = {
    tools: {
      async execute(input) {
        captured = input
        return {
          results: [{ callId: input.calls[0].id, result: { isError: false, value: { content: [] }, content: [] } }],
        }
      },
    },
  }
  const service = createPumpKbService(ctx)
  await service.callTool(`${TOOL_PREFIX}search_book`)
  assert.equal(captured.calls[0].name, `${TOOL_PREFIX}search_book`)
  assert.deepEqual(JSON.parse(captured.calls[0].arguments), {})
  assert.ok(captured.signal instanceof AbortSignal)
  assert.equal(captured.agent, undefined)
})

test('callTool rejects malformed names and arguments before dispatch', async () => {
  let dispatched = false
  const service = createPumpKbService({
    tools: { async execute() { dispatched = true } },
  })

  for (const name of ['', '   ', 42, `${TOOL_PREFIX}`, 'mcp__designcenter__dc_connection_status']) {
    await assert.rejects(
      service.callTool(name),
      error => error instanceof PumpKbError && error.code === 'INVALID_ARGUMENT',
    )
  }
  await assert.rejects(service.callTool('search_book', null), { code: 'INVALID_ARGUMENT' })
  await assert.rejects(service.callTool('search_book', []), { code: 'INVALID_ARGUMENT' })

  const cyclic = {}
  cyclic.self = cyclic
  await assert.rejects(service.callTool('search_book', cyclic), { code: 'INVALID_ARGUMENT' })
  assert.equal(dispatched, false)
})

test('upstream tool failures become structured PumpKbError values', async () => {
  const ctx = {
    tools: {
      async execute(input) {
        return {
          results: [{
            callId: input.calls[0].id,
            result: {
              isError: true,
              error: { message: 'MCP server unreachable', info: { name: 'McpToolError', code: 'MCP_SERVER_UNAVAILABLE' } },
              content: [{ type: 'text', text: 'MCP server unreachable' }],
            },
          }],
        }
      },
    },
  }
  const service = createPumpKbService(ctx)
  await assert.rejects(
    service.callTool('search_book'),
    error => error instanceof PumpKbError
      && error.code === 'UPSTREAM_ERROR'
      && error.message === 'MCP server unreachable'
      && error.cause?.info?.code === 'MCP_SERVER_UNAVAILABLE',
  )
})

test('a missing tool outcome is reported as an invalid result', async () => {
  const service = createPumpKbService({
    tools: { async execute() { return { results: [] } } },
  })
  await assert.rejects(service.callTool('search_book'), { code: 'INVALID_RESULT' })
})
