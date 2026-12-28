/**
 * Developer-facing contract exported by @local/pump-kb-mcp-connection.
 *
 * Tool plugins normally consume this through ctx.pump after declaring
 * `inject: ['pump']`; importing the package is only needed for types.
 */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue }

export type PumpKbServerState =
  | 'unregistered'
  | 'disabled'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'waiting-credentials'
  | 'waiting-authorization'
  | 'closed'
  | 'failed'

export interface PumpKbStatus {
  readonly serverName: 'pump'
  readonly state: PumpKbServerState
  readonly ready: boolean
  /** Live tool count while connected; zero in other states. */
  readonly toolCount: number
  readonly lastError?: string
}

export interface PumpKbToolInfo {
  /** Upstream raw name, for example search_book. */
  readonly name: string
  /** Exact DSH-registered name, for example mcp__pump__search_book. */
  readonly registeredName: string
  readonly description: string
  readonly parameters: Record<string, unknown>
}

export interface PumpKbCallOptions {
  /** The calling tool's execution agent. Pass exec.agent when available. */
  readonly agent?: object
  /** The calling tool's cancellation signal. Pass exec.signal. */
  readonly signal?: AbortSignal
}

/** Canonical MCP tool value returned by the DSH MCP adapter. */
export interface PumpKbToolResult {
  readonly content: readonly JsonValue[]
  readonly structuredContent?: JsonValue
  readonly [key: string]: unknown
}

export type PumpKbErrorCode =
  | 'INVALID_ARGUMENT'
  | 'INVALID_RESULT'
  | 'UPSTREAM_ERROR'

export declare class PumpKbError extends Error {
  readonly code: PumpKbErrorCode
  constructor(message: string, code: PumpKbErrorCode, options?: { cause?: unknown })
}

export interface PumpKbService {
  readonly apiVersion: 1
  status(): PumpKbStatus
  /** Pump tools currently visible in the DSH tool registry. */
  listTools(scope?: object): readonly PumpKbToolInfo[]
  /** Calls a pump tool through DSH's public tool execution pipeline. */
  callTool(
    name: string,
    args?: Record<string, unknown>,
    options?: PumpKbCallOptions,
  ): Promise<PumpKbToolResult>
}

export declare const API_VERSION: 1

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Available when the pump-kb-mcp core plugin is active. */
    pump: PumpKbService
  }
}
