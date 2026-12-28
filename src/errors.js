/** Error thrown by the public pump knowledge-base service when a call cannot complete. */
export class PumpKbError extends Error {
  /**
   * @param {string} message
   * @param {'INVALID_ARGUMENT' | 'INVALID_RESULT' | 'UPSTREAM_ERROR'} code
   * @param {{ cause?: unknown }} [options]
   */
  constructor(message, code, options) {
    super(message, options)
    this.name = 'PumpKbError'
    this.code = code
  }
}
