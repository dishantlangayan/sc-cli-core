import {randomBytes} from 'node:crypto'
import {createRequire} from 'node:module'

import {describeError, logger} from '../util/logger.js'

const require = createRequire(import.meta.url)

type KeyringModule = typeof import('@napi-rs/keyring')

/**
 * Keychain service for storing and retrieving encryption keys
 * This abstraction allows for easier testing and mocking
 */
export class KeychainService {
  /**
   * Delete a password from the keychain
   * @param service - Service name
   * @param account - Account name
   * @returns True if deleted, false if not found
   */
  public async deletePassword(service: string, account: string): Promise<boolean> {
    const {AsyncEntry} = await this.loadKeyring()
    return new AsyncEntry(service, account).deletePassword()
  }

  /**
   * Generate a random master key
   * @returns Base64-encoded random key
   */
  public generateMasterKey(): string {
    return randomBytes(32).toString('base64')
  }

  /**
   * Read a credential written by keytar, which CLI versions before the move to @napi-rs/keyring used.
   * Only Windows needs this: on macOS both libraries share the same Keychain item, and the
   * CLI had no Linux users before the move.
   * @param service - Service name
   * @param account - Account name
   * @param platform - OS platform, overridable for testing
   * @returns Password string or null if not found
   */
  protected async getLegacyPassword(
    service: string,
    account: string,
    platform: NodeJS.Platform = process.platform,
  ): Promise<null | string> {
    if (platform !== 'win32') {
      return null
    }

    try {
      // keytar stored the password as UTF-8 under target "service/account"; keyring decodes
      // credential blobs as UTF-16LE, so re-encode to recover the original bytes
      const {findCredentialsAsync} = await this.loadKeyring()
      const credentials = await findCredentialsAsync(service, `${service}/*`)
      const legacy = credentials.find((credential) => credential.account === account)
      return legacy ? Buffer.from(legacy.password, 'utf16le').toString('utf8') : null
    } catch (error) {
      // Legacy credential is unreadable
      logger.debug('Could not read the keychain entry of an older CLI version', describeError(error))
      return null
    }
  }

  /**
   * Get unique machine identifier
   * @returns Machine ID string
   */
  public getMachineId(): string {
    const machineIdPkg = this.loadMachineId()
    return machineIdPkg.machineIdSync()
  }

  /**
   * Get a password from the keychain.
   * Falls back to a credential written by an older CLI version (keytar) and migrates it.
   * @param service - Service name
   * @param account - Account name
   * @returns Password string or null if not found
   */
  public async getPassword(service: string, account: string): Promise<null | string> {
    const {AsyncEntry} = await this.loadKeyring()
    const entry = new AsyncEntry(service, account)
    const password = await entry.getPassword()
    if (password !== null) {
      return password
    }

    // The legacy entry is left in place so an older CLI version can still read it
    const legacyPassword = await this.getLegacyPassword(service, account)
    if (legacyPassword !== null) {
      logger.debug('Migrating the keychain entry of an older CLI version')
      await entry.setPassword(legacyPassword)
    }

    return legacyPassword
  }

  /**
   * Lazy load @napi-rs/keyring module
   * @returns keyring module
   */
  protected async loadKeyring(): Promise<KeyringModule> {
    try {
      return await import('@napi-rs/keyring')
    } catch (error) {
      throw new Error(
        `Could not load the OS keychain module (@napi-rs/keyring) for ${process.platform}-${process.arch}. ` +
          'Reinstall the CLI without --omit=optional so its platform binary is installed.',
        {cause: error},
      )
    }
  }

  /**
   * Set a password in the keychain
   * @param service - Service name
   * @param account - Account name
   * @param password - Password to store
   */
  public async setPassword(service: string, account: string, password: string): Promise<void> {
    const {AsyncEntry} = await this.loadKeyring()
    return new AsyncEntry(service, account).setPassword(password)
  }

  /**
   * Lazy load node-machine-id module
   * @returns node-machine-id module
   */
  private loadMachineId(): {machineIdSync: () => string} {
    // Use require for CommonJS module (node-machine-id)
    return require('node-machine-id')
  }
}
