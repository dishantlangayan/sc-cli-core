import {ux} from '@oclif/core'

export const LOG_LEVELS = ['error', 'warn', 'info', 'debug', 'trace'] as const
export type LogLevel = (typeof LOG_LEVELS)[number]

export const DEFAULT_LOG_LEVEL: LogLevel = 'info'

const REDACTED = '[REDACTED]'
const SENSITIVE_KEY = /password|passwd|passphrase|token|secret|authorization|api[_-]?key|private[_-]?key|cert[_-]?content/i
const MAX_CAUSE_DEPTH = 5

/**
 * Returns a copy of the value that is safe to log.
 *
 * Strings stored under a sensitive key (passwords, tokens, ...) are replaced. Booleans and numbers are
 * kept, because settings such as `allowPasswordChange: true` are useful when troubleshooting.
 *
 * @param value - The value to copy
 * @returns A redacted copy. The original is never modified.
 */
export function redact(value: unknown): unknown {
  return redactValue(value, false, [])
}

function redactValue(value: unknown, sensitive: boolean, ancestors: object[]): unknown {
  if (typeof value === 'string') return sensitive && value !== '' ? REDACTED : value
  if (typeof value === 'bigint') return value.toString()
  if (typeof value !== 'object' || value === null) return value
  if (value instanceof Date) return value
  if (value instanceof Error) return describeError(value)
  if (ancestors.includes(value)) return '[Circular]'

  const path = [...ancestors, value]
  if (Array.isArray(value)) return value.map((item) => redactValue(item, sensitive, path))

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, redactValue(item, sensitive || SENSITIVE_KEY.test(key), path)]),
  )
}

export interface ErrorDescription {
  cause?: ErrorDescription
  code?: number | string
  message: string
  name?: string
}

/**
 * Summarizes an error and its causes for logging.
 *
 * Only known-safe fields are picked. HTTP client errors also carry the request config, which contains
 * the Authorization header, so an error object must never be logged directly.
 *
 * @param error - The error to describe
 * @returns The name, code, message and cause chain of the error
 */
export function describeError(error: unknown): ErrorDescription {
  return describeErrorAtDepth(error, 0)
}

function describeErrorAtDepth(error: unknown, depth: number): ErrorDescription {
  if (!(error instanceof Error)) return {message: typeof error === 'string' ? error : `Non-error thrown (${typeof error})`}

  const {code} = error as {code?: unknown}
  return {
    name: error.name,
    ...((typeof code === 'string' || typeof code === 'number') && {code}),
    message: error.message,
    ...(error.cause !== undefined &&
      depth < MAX_CAUSE_DEPTH && {cause: describeErrorAtDepth(error.cause, depth + 1)}),
  }
}

/**
 * Leveled logger that writes to stderr, so stdout stays clean for tables and --json output.
 *
 * It uses oclif's `ux.stderr` rather than `Command.logToStderr`, which prints nothing when --json is set
 * and is only available on command instances.
 */
export class Logger {
  private level: LogLevel = DEFAULT_LOG_LEVEL

  public debug(message: string, data?: unknown): void {
    this.write('debug', message, data)
  }

  public error(message: string, data?: unknown): void {
    this.write('error', message, data)
  }

  public getLevel(): LogLevel {
    return this.level
  }

  public info(message: string, data?: unknown): void {
    this.write('info', message, data)
  }

  /**
   * Check whether messages at the given level are written
   */
  public isLevelEnabled(level: LogLevel): boolean {
    return LOG_LEVELS.indexOf(level) <= LOG_LEVELS.indexOf(this.level)
  }

  public setLevel(level: LogLevel): void {
    this.level = level
  }

  public trace(message: string, data?: unknown): void {
    this.write('trace', message, data)
  }

  public warn(message: string, data?: unknown): void {
    this.write('warn', message, data)
  }

  private write(level: LogLevel, message: string, data?: unknown): void {
    if (!this.isLevelEnabled(level)) return

    let suffix = ''
    if (data !== undefined) {
      try {
        suffix = ` ${JSON.stringify(redact(data))}`
      } catch {
        // Logging must never break a command
        suffix = ' [unserializable data]'
      }
    }

    ux.stderr(`${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${message}${suffix}`)
  }
}

/**
 * The shared logger. Its level is set from --log-level or SC_LOG_LEVEL by ScCommand.
 */
export const logger = new Logger()
