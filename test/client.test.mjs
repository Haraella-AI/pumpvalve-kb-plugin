import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

/** Minimal React hook runtime: renders once per state batch and runs effects. */
function createReactRuntime() {
  let focused = null
  let dirty = false
  let inPass = false
  let deferSchedules = false
  let rootComponent = null
  let rootProps = null
  let tree = null
  let currentCtx = null
  let hookIndex = 0
  let pendingEffects = []
  const contexts = new Map()

  function schedule() {
    dirty = true
    if (!inPass && !deferSchedules) renderPass()
  }

  function renderPass() {
    let first = true
    while (first || dirty) {
      first = false
      dirty = false
      inPass = true
      pendingEffects = []
      tree = expand(React.createElement(rootComponent, rootProps))
      inPass = false
      const effects = pendingEffects
      pendingEffects = []
      deferSchedules = true
      try {
        for (const effect of effects) effect()
      } finally {
        deferSchedules = false
      }
    }
  }

  function expand(node) {
    if (Array.isArray(node)) return node.map(expand)
    if (node == null || typeof node === 'boolean') return node
    if (typeof node === 'string' || typeof node === 'number') return node
    if (typeof node.type === 'function') {
      const prevCtx = currentCtx
      const prevIndex = hookIndex
      let ctx = contexts.get(node.type)
      if (!ctx) {
        ctx = { list: [], pending: [] }
        contexts.set(node.type, ctx)
      }
      currentCtx = ctx
      hookIndex = 0
      ctx.pending = []
      const out = node.type({ ...node.props, children: node.children })
      currentCtx = prevCtx
      hookIndex = prevIndex
      pendingEffects.push(...ctx.pending)
      return expand(out)
    }
    const children = []
    for (const child of node.children || []) {
      if (Array.isArray(child)) children.push(...child.map(expand))
      else children.push(expand(child))
    }
    const expanded = { type: node.type, props: node.props, children }
    if (node.props && node.props.ref && typeof node.props.ref === 'object') {
      node.props.ref.current = {
        disabled: Boolean(node.props.disabled),
        focus() { focused = expanded },
      }
    }
    return expanded
  }

  const React = {
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat() }
    },
    useState(initial) {
      const ctx = currentCtx
      const index = hookIndex++
      if (!(index in ctx.list)) ctx.list[index] = typeof initial === 'function' ? initial() : initial
      return [ctx.list[index], (next) => {
        const value = typeof next === 'function' ? next(ctx.list[index]) : next
        if (Object.is(value, ctx.list[index])) return
        ctx.list[index] = value
        schedule()
      }]
    },
    useRef(initial) {
      const ctx = currentCtx
      const index = hookIndex++
      if (!(index in ctx.list)) ctx.list[index] = { current: initial }
      return ctx.list[index]
    },
    useEffect(effect, deps) {
      const ctx = currentCtx
      const index = hookIndex++
      const prev = ctx.list[index]
      const changed = !prev || deps === undefined
        || !prev.deps || deps.length !== prev.deps.length
        || deps.some((value, at) => !Object.is(value, prev.deps[at]))
      const hook = prev || { deps: undefined, cleanup: undefined }
      if (changed) {
        hook.deps = deps
        if (typeof hook.cleanup === 'function') ctx.pending.push(hook.cleanup)
        ctx.pending.push(() => { hook.cleanup = effect() || undefined })
      }
      ctx.list[index] = hook
    },
  }

  return {
    React,
    get tree() { return tree },
    get focused() { return focused },
    render(component, props) {
      rootComponent = component
      rootProps = props
      renderPass()
      return this
    },
    update(props) {
      rootProps = props
      renderPass()
      return this
    },
    batch(fn) {
      deferSchedules = true
      try {
        return fn()
      } finally {
        deferSchedules = false
        if (dirty) renderPass()
      }
    },
  }
}

function loadClient(React) {
  let registration
  vm.runInNewContext(source, {
    window: { __ModuleLoader__: { load(value) { registration = value } } },
  }, { filename: 'client.js' })
  const mod = registration.factory((specifier) => {
    if (specifier === 'react') return React
    throw new Error(`unexpected require: ${specifier}`)
  })
  return { registration, mod }
}

function createFormScope(initialState) {
  let snapshot = initialState
  let mutateImpl = async () => true
  const listeners = new Set()
  const calls = []
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    async mutate(ops, revision) {
      calls.push({ ops, revision })
      return await mutateImpl(ops, revision)
    },
    setMutate(next) { mutateImpl = next },
    replace(next) { snapshot = next },
    update(next) {
      snapshot = next
      for (const listener of [...listeners]) listener()
    },
    calls,
  }
}

function createCredentialApi(initial = { configured: false }) {
  let info = initial
  const calls = []
  return {
    calls,
    setInfo(next) { info = next },
    api: {
      describe(refs) {
        calls.push({ op: 'describe', refs })
        return Promise.resolve({ ok: true, value: Object.fromEntries(refs.map(ref => [ref, info])) })
      },
      set(ref, value) {
        calls.push({ op: 'set', ref, value })
        info = { configured: true, masked: '••••••••', source: 'store' }
        return Promise.resolve({ ok: true })
      },
      unset(ref) {
        calls.push({ op: 'unset', ref })
        info = { configured: false }
        return Promise.resolve({ ok: true })
      },
    },
  }
}

function mount(initialState = state(), credentialSeed) {
  const runtime = createReactRuntime()
  const { registration, mod } = loadClient(runtime.React)
  const slots = []
  const requested = []
  const scope = createFormScope(initialState)
  const credentials = credentialSeed === null ? null : createCredentialApi(credentialSeed)
  let formId
  const ctx = {
    locale: {
      register: () => () => {},
      bind: () => (key) => key,
    },
    slots: {
      inject(name, callback) {
        requested.push(name)
        return callback()
      },
      register(options, component) {
        slots.push({ options, component })
        return () => {}
      },
    },
    configForms: {
      get(id) {
        formId = id
        return scope
      },
    },
    remote: { credentials: credentials ? credentials.api : undefined },
    effect(setup) {
      return setup()
    },
  }
  mod.apply(ctx)
  return {
    registration,
    mod,
    slots,
    requested,
    runtime,
    page: slots[0].component,
    scope,
    formId,
    credentials,
  }
}

function collect(node, predicate, out = []) {
  if (typeof node === 'string') {
    if (predicate(node)) out.push(node)
  } else if (Array.isArray(node)) {
    for (const item of node) collect(item, predicate, out)
  } else if (node && typeof node === 'object') {
    if (predicate(node)) out.push(node)
    if (node.children) collect(node.children, predicate, out)
  }
  return out
}

function textOf(node) {
  return collect(node, value => typeof value === 'string').join('')
}

function findButton(tree, label) {
  return collect(tree, node => node.type === 'button' && textOf(node).includes(label))[0]
}

function state(overrides = {}) {
  const base = {
    url: 'https://kb.example/mcp',
    startupTimeoutMs: 60000,
    toolCallTimeoutMs: 180000,
    ...(overrides.base || {}),
  }
  const user = { ...(overrides.user || {}) }
  const value = { ...base, ...(overrides.value || {}) }
  return {
    status: overrides.status || 'ready',
    value,
    base,
    user,
    revision: overrides.revision ?? 7,
    writable: overrides.writable ?? true,
  }
}

const OWN_BUNDLE = {
  kind: 'bundle',
  pkg: { name: '@local/pump-kb-mcp-connection', enabled: true, rows: [] },
}

function renderPage(target, formState, mutate = async () => true) {
  if (formState !== undefined) target.scope.replace(formState)
  target.scope.setMutate(mutate)
  target.runtime.render(target.page, { subject: OWN_BUNDLE, t: key => key })
  return { scope: target.scope, calls: target.scope.calls }
}

function connectionInput(target, key) {
  return collect(target.runtime.tree, node => (node.type === 'input')
    && node.props && node.props.id === `pump-kb-connection-${key}`)[0]
}

function tokenInput(target) {
  return collect(target.runtime.tree, node => node.type === 'input'
    && node.props && node.props.id === 'pump-kb-token')[0]
}

async function settle() {
  for (let i = 0; i < 12; i++) await Promise.resolve()
}

function plain(value) {
  return JSON.parse(JSON.stringify(value))
}

test('client registers the settings section on the plugin page', () => {
  const { registration, mod, slots, requested, formId } = mount()
  assert.equal(registration.id, '@local/pump-kb-mcp-connection')
  assert.deepEqual([...mod.inject], ['slots', 'locale', 'configForms', 'remote', 'remote.credentials'])
  assert.deepEqual(requested, ['plugins.bundle.settings'])
  assert.equal(formId, 'pump-kb-mcp')
  assert.equal(slots.length, 1)
  assert.equal(slots[0].options.name, 'plugins.bundle.settings')
  assert.equal(slots[0].options.id, 'pump-kb-mcp-settings')
  assert.equal(slots[0].options.locale, 'pumpKbConfig')
  assert.equal(typeof slots[0].component, 'function')
})

test('plugin settings section renders connection fields and no tool switches', () => {
  const target = mount()
  renderPage(target, state())
  assert.equal(connectionInput(target, 'url').props.value, 'https://kb.example/mcp')
  assert.equal(connectionInput(target, 'startupTimeoutMs').props.value, '60000')
  assert.equal(connectionInput(target, 'toolCallTimeoutMs').props.value, '180000')
  assert.equal(tokenInput(target).props.type, 'password')
  assert.equal(collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-tools-toggle']).length, 0)
  assert.equal(collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-tools-section']).length, 0)
  assert.equal(collect(target.runtime.tree, node => node.type === 'input' && node.props.type === 'checkbox').length, 0)
  const styles = collect(target.runtime.tree, node => node.type === 'style')
  assert.equal(styles.length, 1)
  assert.match(styles[0].children[0], /--dsw-alias-label-primary/)
  assert.ok(textOf(findButton(target.runtime.tree, 'save')))
})

test('field headers use the built-in settings markup: grouped label, outline info icon and neutral tag', () => {
  const target = mount()
  renderPage(target, state({
    base: { url: 'https://203.0.113.10/mcp' },
    value: { url: 'https://custom.example/mcp' },
    user: { url: 'https://custom.example/mcp' },
  }))
  const field = collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-field'] === 'url')[0]
  const group = collect(field, node => node.props && node.props.className === 'pumpkb-label-group')
  assert.equal(group.length, 1)
  const help = collect(field, node => node.type === 'button' && node.props.className === 'pumpkb-help-button')[0]
  assert.ok(help)
  const icon = collect(help, node => node.type === 'svg')[0]
  assert.ok(icon)
  assert.equal(collect(icon, node => node.type === 'circle').length, 1)
  assert.equal(collect(icon, node => node.type === 'path').length, 1)
  const tag = collect(field, node => node.props && node.props.className === 'pumpkb-tag')[0]
  assert.equal(tag.props['data-tone'], 'neutral')
  assert.equal(textOf(tag), 'overridden')
  const reset = collect(field, node => node.type === 'button' && textOf(node).includes('resetField'))[0]
  assert.ok(reset)
})

test('settings section renders nothing for other bundles', () => {
  const target = mount()
  renderPage(target)
  target.runtime.render(target.page, {
    subject: { kind: 'bundle', pkg: { name: '@acme/other', enabled: true, rows: [] } },
    t: key => key,
  })
  assert.equal(target.runtime.tree, null)
})

test('settings section follows accepted Host form updates', () => {
  const target = mount()
  renderPage(target, state())
  const next = state({
    revision: 8,
    base: { url: 'https://kb2.example/mcp', startupTimeoutMs: 45000 },
    value: { url: 'https://kb2.example/mcp', startupTimeoutMs: 45000 },
  })
  target.scope.update(next)
  assert.equal(connectionInput(target, 'url').props.value, 'https://kb2.example/mcp')
  assert.equal(connectionInput(target, 'startupTimeoutMs').props.value, '45000')
})

test('connection settings render resolved values and the token credential controls', async () => {
  const target = mount()
  renderPage(target, state({
    base: { url: 'https://203.0.113.10/mcp', startupTimeoutMs: 45000, toolCallTimeoutMs: 90000 },
  }))
  assert.equal(connectionInput(target, 'url').props.value, 'https://203.0.113.10/mcp')
  assert.equal(connectionInput(target, 'startupTimeoutMs').props.value, '45000')
  assert.equal(connectionInput(target, 'toolCallTimeoutMs').props.value, '90000')
  const token = tokenInput(target)
  assert.equal(token.props.type, 'password')
  assert.equal(token.props.value, '')
  assert.ok(findButton(target.runtime.tree, 'tokenSave'))
  assert.ok(findButton(target.runtime.tree, 'tokenClear'))
  await settle()
  const credTag = collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-credential-tag'])
  assert.equal(credTag.length, 1)
  assert.equal(credTag[0].props['data-pumpkb-credential-tag'], 'missing')
  assert.match(textOf(credTag[0]), /tokenMissing/)
  const credState = collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-credential-state'])
  assert.equal(credState.length, 1)
  assert.equal(textOf(credState[0]), '')
  assert.equal(credState[0].props.role, 'status')
  assert.equal(credState[0].props['aria-live'], 'polite')
  assert.match(token.props['aria-describedby'], /pump-kb-token-hint/)
  assert.match(token.props['aria-describedby'], /pump-kb-credential-state/)
})

test('the endpoint and token field span full rows while the timeouts stay paired', () => {
  const target = mount()
  renderPage(target, state())
  const urlField = collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-field'] === 'url')[0]
  assert.ok(urlField.props.className.includes('pumpkb-field-wide'))
  for (const key of ['startupTimeoutMs', 'toolCallTimeoutMs']) {
    const field = collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-field'] === key)[0]
    assert.equal(field.props.className.includes('pumpkb-field-wide'), false)
  }
  const tokenField = collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-token'] === 'true')[0]
  assert.ok(tokenField.props.className.includes('pumpkb-token'))
})

test('saving connection settings writes only the changed scalar fields', async () => {
  const target = mount()
  const { calls } = renderPage(target, state())
  target.runtime.batch(() => connectionInput(target, 'url').props.onChange({ target: { value: 'https://203.0.113.10/mcp' } }))
  target.runtime.batch(() => connectionInput(target, 'startupTimeoutMs').props.onChange({ target: { value: '45000' } }))
  const save = findButton(target.runtime.tree, 'save')
  assert.equal(save.props.disabled, false)
  target.runtime.batch(() => save.props.onClick())
  await settle()
  assert.deepEqual(plain(calls[0].ops), [
    { op: 'set', path: ['url'], value: 'https://203.0.113.10/mcp' },
    { op: 'set', path: ['startupTimeoutMs'], value: 45000 },
  ])
  assert.equal(target.runtime.focused.props['data-kind'], 'status')
  assert.equal(textOf(target.runtime.focused), 'saved')
})

test('an empty endpoint is accepted as a save that withdraws the connection', async () => {
  const target = mount()
  const { calls } = renderPage(target, state())
  target.runtime.batch(() => connectionInput(target, 'url').props.onChange({ target: { value: '   ' } }))
  const save = findButton(target.runtime.tree, 'save')
  assert.equal(save.props.disabled, false)
  target.runtime.batch(() => save.props.onClick())
  await settle()
  assert.deepEqual(plain(calls[0].ops), [{ op: 'set', path: ['url'], value: '' }])
})

test('invalid connection values block the save without calling mutate', async () => {
  const target = mount()
  const { calls } = renderPage(target, state())
  target.runtime.batch(() => connectionInput(target, 'startupTimeoutMs').props.onChange({ target: { value: '10' } }))
  assert.equal(findButton(target.runtime.tree, 'save').props.disabled, true)
  assert.ok(textOf(target.runtime.tree).includes('invalidNumber'))
  assert.equal(calls.length, 0)

  target.runtime.batch(() => connectionInput(target, 'startupTimeoutMs').props.onChange({ target: { value: '60000' } }))
  target.runtime.batch(() => connectionInput(target, 'url').props.onChange({ target: { value: 'not-a-url' } }))
  assert.equal(findButton(target.runtime.tree, 'save').props.disabled, true)
  assert.ok(textOf(target.runtime.tree).includes('invalidUrl'))
  assert.equal(calls.length, 0)
})

test('restoring defaults clears the connection overrides together', async () => {
  const target = mount()
  const overridden = state({
    base: { url: 'https://203.0.113.10/mcp', startupTimeoutMs: 60000, toolCallTimeoutMs: 180000 },
    value: {
      url: 'https://custom.example/mcp',
      startupTimeoutMs: 45000,
      toolCallTimeoutMs: 90000,
    },
    user: {
      url: 'https://custom.example/mcp',
      startupTimeoutMs: 45000,
      toolCallTimeoutMs: 90000,
    },
  })
  const { calls } = renderPage(target, overridden)
  for (const key of ['url', 'startupTimeoutMs', 'toolCallTimeoutMs']) {
    const field = collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-field'] === key)[0]
    const reset = collect(field, node => node.type === 'button' && textOf(node).includes('resetField'))[0]
    assert.ok(reset, `field ${key} must offer a reset`)
    target.runtime.batch(() => reset.props.onClick())
  }
  target.runtime.batch(() => findButton(target.runtime.tree, 'save').props.onClick())
  await settle()
  assert.deepEqual(plain(calls[0].ops), [
    { op: 'unset', path: ['url'] },
    { op: 'unset', path: ['startupTimeoutMs'] },
    { op: 'unset', path: ['toolCallTimeoutMs'] },
  ])
})

test('saving an access token uses the credentials API and clearing removes it', async () => {
  const target = mount()
  renderPage(target, state())
  const credCalls = target.credentials.calls
  await settle()
  target.runtime.batch(() => tokenInput(target).props.onChange({ target: { value: 'secret-token' } }))
  target.runtime.batch(() => findButton(target.runtime.tree, 'tokenSave').props.onClick())
  await settle()
  const setCall = credCalls.find(call => call.op === 'set')
  assert.deepEqual(setCall, { op: 'set', ref: 'PUMP_KB_TOKEN', value: 'secret-token' })
  assert.equal(tokenInput(target).props.value, '')
  assert.equal(target.runtime.focused.props['data-kind'], 'status')
  assert.equal(textOf(target.runtime.focused), 'tokenSaved')
  const credState = collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-credential-state'])[0]
  assert.match(textOf(credState), /••••••••/)
  assert.match(textOf(credState), /store/)
  const credTag = collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-credential-tag'])[0]
  assert.equal(credTag.props['data-pumpkb-credential-tag'], 'configured')
  assert.match(textOf(credTag), /tokenConfigured/)

  target.runtime.batch(() => findButton(target.runtime.tree, 'tokenClear').props.onClick())
  await settle()
  const unsetCall = credCalls.find(call => call.op === 'unset')
  assert.deepEqual(unsetCall, { op: 'unset', ref: 'PUMP_KB_TOKEN' })
  assert.equal(textOf(target.runtime.focused), 'tokenCleared')
  const clearedTag = collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-credential-tag'])[0]
  assert.equal(clearedTag.props['data-pumpkb-credential-tag'], 'missing')
  assert.match(textOf(clearedTag), /tokenMissing/)
  assert.equal(textOf(collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-credential-state'])[0]), '')
})

test('saving an empty token is rejected before touching the credentials API', async () => {
  const target = mount()
  renderPage(target, state())
  await settle()
  target.runtime.batch(() => findButton(target.runtime.tree, 'tokenSave').props.onClick())
  await settle()
  assert.equal(target.credentials.calls.some(call => call.op === 'set'), false)
  assert.equal(textOf(target.runtime.focused), 'tokenEmpty')
})

test('a custom tokenRef is used for describe/set and shown as the credential name', async () => {
  const target = mount()
  renderPage(target, state({ value: { tokenRef: 'CUSTOM_PUMP_TOKEN' } }))
  await settle()
  const hint = collect(target.runtime.tree, node => node.props && node.props.id === 'pump-kb-token-hint')[0]
  assert.match(textOf(hint), /CUSTOM_PUMP_TOKEN/)
  assert.ok(target.credentials.calls.some(call => call.op === 'describe' && call.refs.includes('CUSTOM_PUMP_TOKEN')))
  target.runtime.batch(() => tokenInput(target).props.onChange({ target: { value: 'secret-token' } }))
  target.runtime.batch(() => findButton(target.runtime.tree, 'tokenSave').props.onClick())
  await settle()
  assert.ok(target.credentials.calls.some(call => call.op === 'set'
    && call.ref === 'CUSTOM_PUMP_TOKEN' && call.value === 'secret-token'))
})

test('an invalid legacy tokenRef is normalized when the settings page is saved', async () => {
  const target = mount()
  const leaked = 'pJgE9r8Qk1cZf2sVb6nM4tW7yH3uL0oP5iA8dF'
  const { calls } = renderPage(target, state({ value: { tokenRef: leaked } }))
  assert.ok(textOf(target.runtime.tree).includes('tokenRefRepaired'))
  const save = findButton(target.runtime.tree, 'save')
  assert.equal(save.props.disabled, false)
  target.runtime.batch(() => save.props.onClick())
  await settle()
  assert.deepEqual(plain(calls[0].ops), [{ op: 'set', path: ['tokenRef'], value: 'PUMP_KB_TOKEN' }])
})

test('the token controls report a Host without a credential service', async () => {
  const target = mount(state(), null)
  renderPage(target, state())
  await settle()
  const credState = collect(target.runtime.tree, node => node.props && node.props['data-pumpkb-credential-state'])[0]
  assert.match(textOf(credState), /credentialUnavailable/)
  target.runtime.batch(() => tokenInput(target).props.onChange({ target: { value: 'secret-token' } }))
  target.runtime.batch(() => findButton(target.runtime.tree, 'tokenSave').props.onClick())
  await settle()
  assert.equal(textOf(target.runtime.focused), 'credentialUnavailable')
})

test('settings section reports unavailable and loading Host forms', () => {
  const unavailable = mount()
  renderPage(unavailable, { ...state(), status: 'unavailable' })
  assert.ok(textOf(unavailable.runtime.tree).includes('unavailable'))

  const loading = mount()
  renderPage(loading, { ...state(), status: 'loading' })
  assert.ok(textOf(loading.runtime.tree).includes('loading'))
})

test('a rejected Host save keeps the draft and reports the rejection', async () => {
  const target = mount()
  const { calls } = renderPage(target, state(), async () => false)
  target.runtime.batch(() => connectionInput(target, 'url').props.onChange({ target: { value: 'https://203.0.113.10/mcp' } }))
  target.runtime.batch(() => findButton(target.runtime.tree, 'save').props.onClick())
  await settle()
  assert.equal(calls.length, 1)
  assert.equal(target.runtime.focused.props['data-kind'], 'alert')
  assert.equal(textOf(target.runtime.focused), 'rejected')
  assert.equal(connectionInput(target, 'url').props.value, 'https://203.0.113.10/mcp')
})
