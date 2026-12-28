/**
 * Pure translation from the plugin's resolved configuration to the entry
 * passed to ctx.mcpManager.register().
 *
 * The Config schema owns defaults and validation; this module deliberately
 * does not coerce or clamp invalid values. Invalid configuration fails at
 * load time instead of silently becoming a different connection.
 */
/**
 * Default endpoint stays empty: the repository never ships a real server
 * address. The first save in the plugin settings page fills it in.
 */
export const DEFAULT_URL = ''

/** DSH credential name holding the access token. */
export const DEFAULT_REF = 'PUMP_KB_TOKEN'

/** Connection defaults owned by the plugin. */
export const DEFAULTS = Object.freeze({
  url: DEFAULT_URL,
  tokenRef: DEFAULT_REF,
  startupTimeoutMs: 60000,
  toolCallTimeoutMs: 180000,
})

/** Bounds enforced by the Host Config schema and shared with the docs. */
export const LIMITS = Object.freeze({
  startupTimeoutMs: Object.freeze({ min: 1000, max: 600000 }),
  toolCallTimeoutMs: Object.freeze({ min: 1000, max: 3600000 }),
})

function read(value) {
  // Volatile Config fields arrive as references; plain values arrive as-is.
  if (value && typeof value.get === 'function') return value.get()
  return value
}

/**
 * Normalize a credential name, matching the Client half's refOf().
 *
 * Early versions had an editable credential-name field and users sometimes
 * pasted the token itself there. A credential name is a short identifier; a
 * long random string is a token, so fall back to the default name instead of
 * building an unresolvable `${credential:...}` template.
 *
 * @param {unknown} value Raw configured value.
 * @returns {string} Usable credential name.
 */
export function refOf(value) {
  const ref = String(value === undefined || value === null ? '' : value).trim()
  if (!ref) return DEFAULT_REF
  const looksLikeName = ref.length < 32 && /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(ref)
  return looksLikeName ? ref : DEFAULT_REF
}

/**
 * Build the Streamable HTTP entry registered as the managed server "pump".
 * The server name is owned by the plugin and is not configurable.
 *
 * An empty endpoint means "not configured": the caller must withdraw any
 * existing registration instead of registering an unusable server.
 *
 * @param {Record<string, unknown>} [input] Resolved plugin configuration.
 * @returns {{transport: 'streamable-http', url: string, headers: Record<string, string>, startupTimeoutMs: number, toolCallTimeoutMs: number} | null}
 */
export function buildRegistration(input = {}) {
  const config = input && typeof input === 'object' ? input : {}
  const url = String(read(config.url) ?? DEFAULT_URL).trim()
  if (!url) return null

  const tokenRef = refOf(read(config.tokenRef))
  const startupTimeoutMs = read(config.startupTimeoutMs) ?? DEFAULTS.startupTimeoutMs
  const toolCallTimeoutMs = read(config.toolCallTimeoutMs) ?? DEFAULTS.toolCallTimeoutMs

  return {
    transport: 'streamable-http',
    url,
    // The credential template is expanded by mcp-client when connecting;
    // plaintext tokens never enter the configuration.
    headers: { Authorization: 'Bearer ${credential:' + tokenRef + '}' },
    startupTimeoutMs,
    toolCallTimeoutMs,
  }
}
