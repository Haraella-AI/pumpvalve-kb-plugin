/**
 * Plugins-page connection section for the pump knowledge-base MCP server.
 *
 * The registration follows the built-in connector-account shape: the Host owns
 * the status and the operations, and the official connector-account UI renders
 * them on the bundle's page. The view mirrors the MCP manager's live status, so
 * refreshing the page only needs to notify observers; it starts no extra work.
 */
import { randomUUID } from 'node:crypto'
import { PACKAGE_NAME, SERVER_NAME } from './constants.js'

/** Stable account key and npm package whose bundle page shows the section. */
export const CONNECTION_KEY = PACKAGE_NAME
export const CONNECTION_PACKAGE = PACKAGE_NAME

/** LocalizedText carries every shipped language plus the required English fallback. */
function text(zh, en) {
  return { en, zh }
}

export const CONNECTION_OPERATIONS = Object.freeze([
  Object.freeze({
    kind: 'retry',
    notice: text(
      '已发起重连，实际连接结果以状态区为准。',
      'Reconnect requested; the connection status above reports the result.',
    ),
  }),
])

export const CONNECTION_COPY = Object.freeze({
  title: text('泵阀知识库 MCP', 'Pump knowledge base MCP'),
  hint: text(
    '连接由 DSH 的 MCP 管理器持有；需要可达的知识库服务器与已设置的访问令牌凭据。',
    'DSH\'s MCP manager owns this connection; a reachable knowledge-base server and a configured access-token credential are required.',
  ),
  activation: {
    title: text('连接泵阀知识库', 'Connect pump knowledge base'),
    body: text(
      '在下方「连接设置」填写服务地址并保存访问令牌后连接。',
      'Enter the endpoint and save the access token under Connection settings below to connect.',
    ),
    connect: text('连接', 'Connect'),
  },
})

const RETRY = Object.freeze({
  label: text('重试', 'Retry'),
  command: Object.freeze({ kind: 'start', operation: 'retry' }),
  variant: 'primary',
})

const CONNECT = Object.freeze({
  label: text('连接', 'Connect'),
  command: Object.freeze({ kind: 'start', operation: 'retry' }),
  variant: 'primary',
})

const RECONNECT = Object.freeze({
  label: text('重新连接', 'Reconnect'),
  command: Object.freeze({ kind: 'start', operation: 'retry' }),
})

const CONNECT_COMMAND = Object.freeze({ kind: 'start', operation: 'retry' })

function failure(detail) {
  return detail === undefined
    ? undefined
    : Object.freeze({
      text: text('连接失败。', 'Connection failed.'),
      details: Object.freeze([detail]),
    })
}

/**
 * Map the MCP manager's current view of "pump" to the section the Plugins
 * page shows.
 *
 * @param {{ account?: object, result?: object }} view Current source view.
 * @returns {object} ConnectorAccountDisplay for the official registry.
 */
export function presentConnection(view) {
  const server = view && view.account
  if (!server || !server.status) {
    return {
      // "unavailable" rather than "disconnected": the official activation
      // modal is shown only for disconnected accounts and its Connect button
      // can only replay a registered operation, which does not exist before
      // an endpoint is configured. The settings page below is the right guide.
      phase: 'unavailable',
      status: text('未配置', 'Not configured'),
      badge: text('未配置', 'Not configured'),
      detail: text(
        '尚未配置服务地址：在下方「连接设置」填写服务地址并保存后才会连接。',
        'No endpoint is configured: enter the endpoint under Connection settings below and save to connect.',
      ),
      buttons: [],
      notes: [],
    }
  }

  const status = server.status
  switch (status.state) {
    case 'connected': {
      const count = status.toolCount ?? 0
      return {
        phase: 'connected',
        status: text('已连接', 'Connected'),
        badge: text('已连接', 'Connected'),
        detail: text(
          `上游已加载 ${count} 个 MCP 工具；模型侧全部直接可用。`,
          `${count} MCP tool${count === 1 ? '' : 's'} loaded upstream; the model sees all of them.`,
        ),
        buttons: [RECONNECT],
        notes: [],
      }
    }
    case 'connecting':
    case 'reconnecting':
      return {
        phase: 'connecting',
        status: text('正在连接…', 'Connecting…'),
        badge: text('连接中', 'Connecting'),
        buttons: [],
        notes: [],
      }
    case 'closed':
      return {
        phase: 'disconnected',
        status: text('未连接', 'Disconnected'),
        badge: text('未连接', 'Disconnected'),
        buttons: [CONNECT],
        connect: CONNECT_COMMAND,
        detail: text('MCP 服务已关闭，可重新连接。', 'The MCP service is closed. Connect again to restart it.'),
        notes: [],
      }
    case 'failed': {
      const recoverable = status.reason === 'gave-up' || status.reason === 'reconnect-disabled'
      const detail = status.reason === 'cleanup'
        ? status.result?.cleanupError
        : status.lastError
      if (recoverable) {
        return {
          phase: 'disconnected',
          status: text('未连接', 'Disconnected'),
          badge: text('未连接', 'Disconnected'),
          buttons: [CONNECT],
          connect: CONNECT_COMMAND,
          detail: text(
            '连接已失败，自动重试已停止，可重新连接。',
            'The connection failed and automatic retries stopped. Connect again to restart it.',
          ),
          notes: [],
          ...(failure(detail) === undefined ? {} : { failure: failure(detail) }),
        }
      }
      const retryable = status.reason === 'load'
      return {
        phase: 'unavailable',
        status: text('不可用', 'Unavailable'),
        badge: text('不可用', 'Unavailable'),
        buttons: retryable ? [RETRY] : [],
        detail: status.reason === 'unclosed-generation'
          ? text('连接清理未完成，需要重启 DSH。', 'Connection cleanup did not finish; restart DSH.')
          : status.reason === 'cleanup'
            ? text('连接清理失败，需要重启 DSH。', 'Connection cleanup failed; restart DSH.')
            : text('插件未能登记 MCP 服务。', 'The plugin could not register the MCP service.'),
        notes: [],
        ...(failure(detail) === undefined ? {} : { failure: failure(detail) }),
      }
    }
    case 'waiting-credentials':
      return {
        phase: 'unavailable',
        status: text('不可用', 'Unavailable'),
        badge: text('不可用', 'Unavailable'),
        buttons: [],
        detail: text(
          '缺少访问令牌：在下方「连接设置」保存访问令牌后会自动重试。',
          'Access token missing: save the access token under Connection settings below; the manager retries automatically.',
        ),
        notes: [],
        ...(failure(status.lastError) === undefined ? {} : { failure: failure(status.lastError) }),
      }
    case 'waiting-authorization':
      return {
        phase: 'unavailable',
        status: text('不可用', 'Unavailable'),
        badge: text('不可用', 'Unavailable'),
        buttons: [RETRY],
        detail: text('上游 MCP 服务需要授权。', 'The upstream MCP service requires authorization.'),
        notes: [],
        ...(failure(status.lastError) === undefined ? {} : { failure: failure(status.lastError) }),
      }
    case 'disabled':
      return {
        phase: 'unavailable',
        status: text('不可用', 'Unavailable'),
        badge: text('不可用', 'Unavailable'),
        buttons: [],
        detail: text('该 MCP 服务已被停用。', 'The MCP server is disabled.'),
        notes: [],
      }
    default:
      return {
        phase: 'unavailable',
        status: text('不可用', 'Unavailable'),
        badge: text('不可用', 'Unavailable'),
        buttons: [],
        notes: [],
      }
  }
}

/**
 * Create the connector-account source backed by the MCP manager.
 *
 * @param {object} ctx Host context carrying mcpManager.
 * @param {string} [serverName] Managed server name; fixed to "pump".
 */
export function createConnectionSource(ctx, serverName = SERVER_NAME) {
  let result

  const readServer = () => {
    try {
      return ctx.mcpManager.list().find(item => item.name === serverName)
    } catch {
      return undefined
    }
  }

  const listeners = new Set()
  const notify = () => {
    for (const listener of listeners) listener()
  }

  return {
    snapshot() {
      const account = readServer()
      return result === undefined ? { account } : { account, result }
    },

    observe(listener) {
      listeners.add(listener)
      const stop = ctx.on('mcp-manager/status', (name) => {
        if (name === serverName) listener()
      })
      return () => {
        listeners.delete(listener)
        if (typeof stop === 'function') stop()
      }
    },

    // The manager publishes every server status change; explicit refreshes are
    // also useful when this plugin withdraws the registration itself.
    refresh() {
      notify()
    },

    async start(kind) {
      if (kind !== 'retry') {
        throw new Error(`pump-kb: unknown page operation "${kind}"`)
      }
      result = undefined
      // restart() resolves after the manager remounts the server, before the
      // fresh transport has connected. A successful result therefore means the
      // request was accepted; the live status section remains authoritative.
      await ctx.mcpManager.restart(serverName)
      const id = randomUUID()
      result = { id, kind, outcome: 'succeeded' }
      notify()
      return id
    },

    async cancel() {},
  }
}
