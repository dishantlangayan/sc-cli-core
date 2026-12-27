import {Command, Flags, Interfaces} from '@oclif/core'

import {BrokerAuthManager} from './auth/broker-auth-manager.js'
import {OrgManager} from './auth/org-manager.js'
import {EnvironmentVariable} from './config/env-vars.js'
import {DEFAULT_LOG_LEVEL, describeError, logger} from './util/logger.js'

export type Flags<T extends typeof Command> = Interfaces.InferredFlags<(typeof ScCommand)['baseFlags'] & T['flags']>
export type Args<T extends typeof Command> = Interfaces.InferredArgs<T['args']>

/**
 * oclif implements this.exit(0) by throwing, so not every error is a failure
 */
function isCleanExit(err: Error): boolean {
  return (err as {oclif?: {exit?: number}}).oclif?.exit === 0
}

/**
 * A base command that provided common functionality for all sc commands.
 *
 * All implementations of this class need to implement the run() method.
 *
 */
export abstract class ScCommand<T extends typeof Command> extends Command {
  // define flags that can be inherited by any command that extends BaseCommand
  static baseFlags = {
    'log-level': Flags.option({
      default: DEFAULT_LOG_LEVEL,
      env: EnvironmentVariable.SC_LOG_LEVEL,
      helpGroup: 'GLOBAL',
      options: ['debug', 'warn', 'error', 'info', 'trace'] as const,
      summary: 'Specify level for logging.',
    })(),
  }
  // add the --json flag
  static enableJsonFlag = true
  protected args!: Args<T>
  protected flags!: Flags<T>
  private _brokerAuthManager?: BrokerAuthManager
  private _orgManager?: OrgManager
  private readonly startTime = Date.now()

  protected async catch(err: Error & {exitCode?: number}): Promise<unknown> {
    if (!isCleanExit(err)) {
      logger.debug('Command error', describeError(err))
      logger.trace('Command error stack', err.stack)
    }

    return super.catch(err)
  }

  protected async finally(err: Error | undefined): Promise<unknown> {
    // called after run and catch regardless of whether or not the command errored
    logger.debug('Command finished', {
      durationMs: Date.now() - this.startTime,
      success: !err || isCleanExit(err),
    })
    return super.finally(err)
  }

  /**
   * Get BrokerAuthManager instance with lazy initialization
   * @returns Initialized BrokerAuthManager instance
   */
  protected async getBrokerAuthManager(): Promise<BrokerAuthManager> {
    if (!this._brokerAuthManager) {
      this._brokerAuthManager = BrokerAuthManager.getInstance()
      await this._brokerAuthManager.initialize()
    }

    return this._brokerAuthManager
  }

  /**
   * Get OrgManager instance with lazy initialization
   * @returns Initialized OrgManager instance
   */
  protected async getOrgManager(): Promise<OrgManager> {
    if (!this._orgManager) {
      this._orgManager = OrgManager.getInstance()
      await this._orgManager.initialize()
    }

    return this._orgManager
  }

  public async init(): Promise<void> {
    await super.init()
    const {args, flags} = await this.parse({
      args: this.ctor.args,
      baseFlags: (super.ctor as typeof ScCommand).baseFlags,
      enableJsonFlag: this.ctor.enableJsonFlag,
      flags: this.ctor.flags,
      strict: this.ctor.strict,
    })
    this.flags = flags as Flags<T>
    this.args = args as Args<T>

    logger.setLevel(this.flags['log-level'])
    logger.debug('Command started', {
      args,
      command: this.id,
      flags,
      node: process.version,
      platform: `${process.platform}-${process.arch}`,
      version: this.config.version,
    })
  }
}
