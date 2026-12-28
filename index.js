/**
 * Pump knowledge-base MCP connector and developer service.
 *
 * Like the built-in DingTalk and Designcenter plugins, the bundle inserts only
 * this plugin. The plugin owns its external capability: it registers the remote
 * pump knowledge-base server with ctx.mcpManager, shows live connection status
 * in the official Plugins-page connector section, and publishes ctx.pump for
 * native tool authors. Every tool the server advertises is exposed unchanged;
 * there is no per-tool switch configuration.
 */
import Schema from '@deepseek-ai/schemastery'

import { PLUGIN_NAME, SERVER_NAME } from './src/constants.js'
import {
  CONNECTION_COPY,
  CONNECTION_KEY,
  CONNECTION_OPERATIONS,
  CONNECTION_PACKAGE,
  createConnectionSource,
  presentConnection,
} from './src/connection-account.js'
import { DEFAULTS, LIMITS, buildRegistration } from './src/connection-config.js'
import { createPumpKbService } from './src/service.js'

export { API_VERSION } from './src/constants.js'
export { PumpKbError } from './src/errors.js'

export const name = PLUGIN_NAME

/** The manager owns the live connection; tools execute the published service calls. */
export const inject = ['mcpManager', 'tools']

/**
 * Host Config schema. Every field is volatile so the plugin page can edit it
 * through ctx.configForms; changes arrive live through loader/volatile-update.
 * Connection changes rebuild the managed MCP registration.
 */
export const Config = Schema.object({
  url: Schema.string().pattern(/^(?:https?:\/\/\S+)?$/).default(DEFAULTS.url).volatile()
    .description('MCP 服务地址，例如 https://203.0.113.10/mcp；留空表示不登记连接'),
  tokenRef: Schema.string().default(DEFAULTS.tokenRef).volatile()
    .description('存放访问令牌的 DSH 凭据名；界面只读写这条凭据，不在配置中保存明文'),
  startupTimeoutMs: Schema.number().step(1).min(LIMITS.startupTimeoutMs.min).max(LIMITS.startupTimeoutMs.max)
    .default(DEFAULTS.startupTimeoutMs).volatile()
    .description('连接并完成首次工具发现的超时（毫秒）'),
  toolCallTimeoutMs: Schema.number().step(1).min(LIMITS.toolCallTimeoutMs.min).max(LIMITS.toolCallTimeoutMs.max)
    .default(DEFAULTS.toolCallTimeoutMs).volatile()
    .description('单次工具调用的超时（毫秒）；get_figure 会回传整张插图，别调太小'),
})

/**
 * Publish the developer-facing service and keep the managed connection alive
 * for this plugin's lifetime.
 *
 * @param {object} ctx DSH Host plugin context.
 * @param {object} [config] Plugin row configuration.
 */
export function apply(ctx, config = {}) {
  const logger = ctx.logger ?? console
  // The source is created before mounting so connection changes can notify the
  // official Plugins-page section even when the last registration is withdrawn.
  const connection = createConnectionSource(ctx, SERVER_NAME)

  // The registration belongs to this plugin's lifetime: disabling or
  // uninstalling the plugin unmounts the server and withdraws its tools.
  // Connection fields are volatile; a change rebuilds this one registration.
  let disposeRegistration
  let mountedSnapshot = ''
  let mountedRegistration
  let warnedUnconfigured = false

  const withdraw = () => {
    if (!disposeRegistration) return
    const previousDispose = disposeRegistration
    try {
      previousDispose()
    } catch (error) {
      throw new Error(`pump-kb: cannot dispose the previous MCP server "${SERVER_NAME}"`, { cause: error })
    }
    // Clear the handles only after the manager confirmed the withdrawal.
    // A failed cleanup must keep the old registration addressable for a retry
    // or for the rollback path of a rejected hot update.
    disposeRegistration = undefined
    mountedSnapshot = ''
    mountedRegistration = undefined
    connection.refresh()
  }

  const mountConnection = () => {
    const entry = buildRegistration(config)
    if (entry === null) {
      withdraw()
      if (!warnedUnconfigured) {
        logger.warn('[pump-kb] 还没填服务地址，MCP 服务未登记——去插件页「设置」的「连接设置」填写')
        warnedUnconfigured = true
      }
      return
    }
    warnedUnconfigured = false

    const snapshot = JSON.stringify(entry)
    if (disposeRegistration && snapshot === mountedSnapshot) return

    const previousEntry = mountedRegistration
    withdraw()

    try {
      disposeRegistration = ctx.mcpManager.register(SERVER_NAME, entry)
      mountedSnapshot = snapshot
      mountedRegistration = entry
      connection.refresh()
    } catch (error) {
      // The previous registration has already been withdrawn. Restore it before
      // reporting the failure so a rejected hot update does not leave this
      // active plugin without a managed server.
      if (previousEntry !== undefined) {
        try {
          disposeRegistration = ctx.mcpManager.register(SERVER_NAME, previousEntry)
          mountedSnapshot = JSON.stringify(previousEntry)
          mountedRegistration = previousEntry
          connection.refresh()
        } catch (rollbackError) {
          logger.error('[pump-kb] failed to restore the previous MCP registration', rollbackError)
        }
      }
      throw new Error(`pump-kb: cannot register MCP server "${SERVER_NAME}"`, { cause: error })
    }
  }
  mountConnection()

  // Show live connection status and a Reconnect/Retry action on the plugin's
  // own page through the official connector-account registry. The Host keeps
  // the connection; the browser only receives the display and sends actions.
  ctx.inject(['connectorAccounts'], (scope) => {
    scope.effect(() => scope.connectorAccounts.register({
      key: CONNECTION_KEY,
      packageName: CONNECTION_PACKAGE,
      source: connection,
      operations: CONNECTION_OPERATIONS,
      copy: CONNECTION_COPY,
      present: presentConnection,
    }), 'pump-kb: Plugins page connection')
  })

  ctx.on('loader/volatile-update', () => {
    try {
      mountConnection()
    } catch (error) {
      logger.error('[pump-kb] failed to apply a connection setting change', error)
    }
  })

  // ctx.provide registers a Cordis service owned by the current plugin fiber.
  // Consumers declare inject: ['pump'] and receive this object as ctx.pump.
  ctx.provide('pump', createPumpKbService(ctx))
}
