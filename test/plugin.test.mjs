import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { test } from 'node:test'

import { Config, apply, inject, name } from '../index.js'
import { PACKAGE_NAME, TOOL_PREFIX } from '../src/constants.js'
import { DEFAULTS } from '../src/connection-config.js'
import { makeHost } from './_helpers.mjs'

const root = new URL('../', import.meta.url)
const ENDPOINT = 'https://203.0.113.10/mcp'

function read(relative) {
  return readFileSync(new URL(relative, root), 'utf8')
}

function officialTools(rawNames) {
  return rawNames.map(toolName => ({
    name: `${TOOL_PREFIX}${toolName}`,
    description: toolName,
    parameters: {},
  }))
}

test('bundle manifest points at Host/Client entries, types and supported DSH range', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.name, '@local/pump-kb-mcp-connection')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.exports['.'].default, './index.js')
  assert.equal(pkg.exports['.'].types, './types/index.d.ts')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.exports['./package.json'], './package.json')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.deepEqual(pkg.dsh.client.inject, [
    '@deepseek-ai/dsh-client-ui-plugin-manager',
    '@deepseek-ai/dsh-client-ui-settings',
    '@deepseek-ai/dsh-api-remotes',
  ])
  assert.equal(pkg.dependencies['@deepseek-ai/schemastery'], '~3.21.0')
  assert.equal(pkg.engines.dsh, '^0.4.0-rc.1')
  for (const required of ['index.js', 'client.js', 'src', 'types', 'cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg', 'README.md']) {
    assert.ok(pkg.files.includes(required), `files must include ${required}`)
  }
})

test('bundle inserts only the plugin row, like the built-in DingTalk plugin', () => {
  const patch = read('cordis.patch.yml')
  assert.match(patch, /id:\s*pump-kb-mcp\b/)
  assert.match(patch, /name:\s*'@local\/pump-kb-mcp-connection'/)
  assert.doesNotMatch(patch, /dsh-mcp-manager\/server/)
  assert.match(patch, /config:\s*\{\}/)
})

test('metadata files, detail document and original SVG icon are present and valid', () => {
  const zh = JSON.parse(read('locale/zh.json'))
  const en = JSON.parse(read('locale/en.json'))
  assert.ok(zh.meta.title && zh.meta.description && zh.meta.detail === 'docs/DETAIL.md')
  assert.ok(en.meta.title && en.meta.description && en.meta.detail === 'docs/DETAIL.md')
  assert.ok(read('docs/DETAIL.md').length > 500)
  const icon = read('icon.svg')
  assert.match(icon, /^<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  assert.ok(statSync(new URL('icon.svg', root)).size < 256 * 1024)
})

test('Host Config schema exposes volatile connection defaults and no tool switches', () => {
  assert.ok(Config, 'schemastery is imported as a normal package dependency')
  const resolved = Config({})
  assert.equal(typeof resolved.url.get, 'function')
  assert.equal(resolved.url.get(), DEFAULTS.url)
  assert.equal(typeof resolved.tokenRef.get, 'function')
  assert.equal(resolved.tokenRef.get(), DEFAULTS.tokenRef)
  assert.equal(typeof resolved.startupTimeoutMs.get, 'function')
  assert.equal(resolved.startupTimeoutMs.get(), DEFAULTS.startupTimeoutMs)
  assert.equal(typeof resolved.toolCallTimeoutMs.get, 'function')
  assert.equal(resolved.toolCallTimeoutMs.get(), DEFAULTS.toolCallTimeoutMs)
  assert.equal(resolved.tools, undefined)
  assert.equal('tools' in resolved, false)
})

test('Config rejects invalid values instead of silently coercing them', () => {
  assert.throws(() => Config({ startupTimeoutMs: 10 }))
  assert.throws(() => Config({ startupTimeoutMs: 600001 }))
  assert.throws(() => Config({ toolCallTimeoutMs: '120000' }))
  assert.throws(() => Config({ toolCallTimeoutMs: 3600001 }))
  assert.throws(() => Config({ url: 42 }))
  assert.throws(() => Config({ url: 'not-a-url' }))
  assert.throws(() => Config({ tokenRef: 42 }))
  assert.equal(Config({ url: '' }).url.get(), '')
  assert.equal(Config({ url: 'http://localhost:8848/mcp' }).url.get(), 'http://localhost:8848/mcp')
})

test('Host entry registers the MCP server itself and publishes the developer service', () => {
  const host = makeHost({ officialTools: officialTools(['search_book', 'get_figure']) })
  apply(host.ctx, { url: ENDPOINT })

  assert.equal(name, 'pump-kb-mcp')
  assert.deepEqual(inject, ['mcpManager', 'tools'])
  assert.equal(host.registrations.length, 1)
  assert.equal(host.registrations[0].name, 'pump')
  assert.deepEqual(host.registrations[0].entry, {
    transport: 'streamable-http',
    url: ENDPOINT,
    headers: { Authorization: 'Bearer ${credential:PUMP_KB_TOKEN}' },
    startupTimeoutMs: DEFAULTS.startupTimeoutMs,
    toolCallTimeoutMs: DEFAULTS.toolCallTimeoutMs,
  })

  const provided = host.provided.find(entry => entry.serviceName === 'pump')
  assert.ok(provided)
  assert.equal(provided.value.apiVersion, 1)
  assert.deepEqual(provided.value.listTools().map(tool => tool.name), ['search_book', 'get_figure'])
})

test('Host entry registers the live connection on the plugin page through connectorAccounts', () => {
  const servers = [{
    name: 'pump',
    configured: false,
    status: { state: 'connected', toolCount: 8, connectedAt: 1 },
  }]
  const host = makeHost({ servers })
  apply(host.ctx, { url: ENDPOINT })

  assert.equal(host.connectorRegistrations.length, 1)
  const registration = host.connectorRegistrations[0]
  assert.equal(registration.key, PACKAGE_NAME)
  assert.equal(registration.packageName, PACKAGE_NAME)
  assert.deepEqual(registration.operations.map(operation => operation.kind), ['retry'])
  assert.equal(registration.copy.title.en, 'Pump knowledge base MCP')
  const display = registration.present(registration.source.snapshot())
  assert.equal(display.phase, 'connected')
  assert.equal(display.status.en, 'Connected')
  assert.match(display.detail.en, /8 MCP tools loaded upstream/)
})

test('a Host without connectorAccounts still registers the MCP connection', () => {
  const host = makeHost({ connectorAccounts: false })
  apply(host.ctx, { url: ENDPOINT })
  assert.equal(host.registrations.length, 1)
  assert.equal(host.connectorRegistrations.length, 0)
})

test('a blank endpoint leaves the server unregistered and warns once', () => {
  const host = makeHost({})
  apply(host.ctx, {})
  assert.equal(host.registrations.length, 0)
  assert.equal(host.warnings.length, 1)
  host.emit('loader/volatile-update')
  assert.equal(host.warnings.length, 1)
  assert.equal(host.connectorRegistrations.length, 1)
  const display = host.connectorRegistrations[0].present(host.connectorRegistrations[0].source.snapshot())
  assert.equal(display.phase, 'unavailable')
  assert.equal(display.status.zh, '未配置')
})

test('connection overrides from Config are passed unchanged to mcpManager.register', () => {
  const host = makeHost({})
  apply(host.ctx, {
    url: ENDPOINT,
    tokenRef: 'CUSTOM_TOKEN',
    startupTimeoutMs: 45000,
    toolCallTimeoutMs: 90000,
  })
  assert.deepEqual(host.registrations[0].entry, {
    transport: 'streamable-http',
    url: ENDPOINT,
    headers: { Authorization: 'Bearer ${credential:CUSTOM_TOKEN}' },
    startupTimeoutMs: 45000,
    toolCallTimeoutMs: 90000,
  })
})

test('volatile connection changes rebuild the MCP registration', () => {
  let url = ENDPOINT
  let timeout = DEFAULTS.startupTimeoutMs
  const host = makeHost({})
  apply(host.ctx, {
    url: { get: () => url },
    tokenRef: { get: () => DEFAULTS.tokenRef },
    startupTimeoutMs: { get: () => timeout },
    toolCallTimeoutMs: { get: () => DEFAULTS.toolCallTimeoutMs },
  })
  assert.equal(host.registrations.length, 1)

  host.emit('loader/volatile-update')
  assert.equal(host.registrations.length, 1)

  timeout = 45000
  host.emit('loader/volatile-update')
  assert.equal(host.registrations.length, 2)
  assert.equal(host.registrations[0].disposed, true)
  assert.equal(host.registrations[1].entry.startupTimeoutMs, 45000)

  url = 'https://kb2.example/mcp'
  host.emit('loader/volatile-update')
  assert.equal(host.registrations.length, 3)
  assert.equal(host.registrations[1].disposed, true)
  assert.equal(host.registrations[2].entry.url, 'https://kb2.example/mcp')
})

test('clearing the endpoint withdraws the previous registration without registering a new one', () => {
  let url = ENDPOINT
  const host = makeHost({})
  apply(host.ctx, { url: { get: () => url } })
  assert.equal(host.registrations.length, 1)

  url = ''
  host.emit('loader/volatile-update')
  assert.equal(host.registrations.length, 1)
  assert.equal(host.registrations[0].disposed, true)

  url = ENDPOINT
  host.emit('loader/volatile-update')
  assert.equal(host.registrations.length, 2)
  assert.equal(host.registrations[1].disposed, false)
})

test('a rejected connection hot update restores the previous registration', () => {
  const host = makeHost({})
  const register = host.ctx.mcpManager.register
  let rejectNext = false
  host.ctx.mcpManager.register = (serverName, entry) => {
    if (rejectNext) {
      rejectNext = false
      throw new Error('simulated name conflict')
    }
    return register(serverName, entry)
  }
  const config = { url: ENDPOINT }
  apply(host.ctx, config)
  assert.equal(host.registrations.length, 1)

  config.url = 'https://kb2.example/mcp'
  rejectNext = true
  host.emit('loader/volatile-update')
  assert.equal(host.registrations.length, 2)
  assert.equal(host.registrations[1].entry.url, ENDPOINT)
  assert.equal(host.registrations[0].disposed, true)
  host.cleanup()
})

test('a failed registration withdrawal keeps the old handles so a later update can retry', () => {
  const host = makeHost({})
  const register = host.ctx.mcpManager.register
  let failDispose = true
  host.ctx.mcpManager.register = (serverName, entry) => {
    const dispose = register(serverName, entry)
    return () => {
      if (failDispose) {
        failDispose = false
        throw new Error('simulated cleanup failure')
      }
      dispose()
    }
  }
  const config = { url: ENDPOINT }
  apply(host.ctx, config)
  assert.equal(host.registrations.length, 1)

  config.url = 'https://kb2.example/mcp'
  host.emit('loader/volatile-update')
  assert.equal(host.registrations.length, 1)
  assert.equal(host.registrations[0].disposed, false)
  assert.equal(host.errors.length, 1, 'the loader listener reports the withdrawal failure')

  host.emit('loader/volatile-update')
  assert.equal(host.registrations.length, 2)
  assert.equal(host.registrations[0].disposed, true)
  assert.equal(host.registrations[1].entry.url, 'https://kb2.example/mcp')
  host.cleanup()
})
