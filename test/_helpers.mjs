export function makeHost(options = {}) {
  const provided = []
  const listeners = new Map()
  const cleanups = []
  const registrations = []
  const restartCalls = []
  const connectorRegistrations = []
  const warnings = []
  const errors = []
  const servers = options.servers || []
  const officialTools = options.officialTools || []
  const connectorAccounts = options.connectorAccounts === false
    ? undefined
    : {
      register(registration) {
        connectorRegistrations.push(registration)
        return () => {}
      },
    }
  const ctx = {
    mcpManager: {
      list: () => servers,
      register(name, entry) {
        const record = { name, entry, disposed: false }
        registrations.push(record)
        return () => { record.disposed = true }
      },
      async restart(name) {
        restartCalls.push(name)
      },
    },
    connectorAccounts,
    tools: {
      getAll: () => officialTools,
    },
    provide(serviceName, value) {
      provided.push({ serviceName, value })
    },
    logger: {
      error(...args) { errors.push(args) },
      warn(...args) { warnings.push(args) },
    },
    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(listener)
      return () => {
        const current = listeners.get(event) || []
        const at = current.indexOf(listener)
        if (at >= 0) current.splice(at, 1)
      }
    },
    inject(deps, callback) {
      const scope = { ...ctx, effect: ctx.effect }
      for (const dep of deps) {
        if (ctx[dep] === undefined) return { dispose() {} }
        scope[dep] = ctx[dep]
      }
      return callback(scope)
    },
    effect(setup) {
      const cleanup = setup()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
      return () => {
        if (typeof cleanup === 'function') cleanup()
      }
    },
  }
  return {
    ctx,
    provided,
    listeners,
    cleanups,
    registrations,
    restartCalls,
    connectorRegistrations,
    connectorAccounts,
    warnings,
    errors,
    emit(event, payload) {
      for (const listener of listeners.get(event) || []) listener(payload)
    },
    cleanup() {
      for (const cleanup of cleanups.splice(0)) cleanup()
    },
  }
}
