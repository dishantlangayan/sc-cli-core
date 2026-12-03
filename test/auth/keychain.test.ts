import {beforeEach, describe, it} from 'mocha'

import {KeychainService} from '../../src/auth/keychain.js'
import {expect} from '../setup.js'

type KeyringModule = Awaited<ReturnType<KeychainService['loadKeyring']>>

/**
 * Fake @napi-rs/keyring backed by in-memory maps instead of the OS keychain
 */
function createFakeKeyring(store: Map<string, string>, windowsCredentials: Map<string, {account: string; password: string}>) {
  class AsyncEntry {
    private readonly key: string

    constructor(service: string, account: string) {
      this.key = `${service}:${account}`
    }

    async deletePassword() {
      return store.delete(this.key)
    }

    async getPassword() {
      return store.get(this.key) ?? null
    }

    async setPassword(password: string) {
      store.set(this.key, password)
    }
  }

  return {
    AsyncEntry,
    async findCredentialsAsync(_service: string, target: string) {
      const prefix = target.replace(/\*$/, '')
      return [...windowsCredentials].filter(([name]) => name.startsWith(prefix)).map(([, credential]) => credential)
    },
  } as unknown as KeyringModule
}

class TestKeychainService extends KeychainService {
  public legacyPassword: null | string = null

  constructor(private readonly keyring: KeyringModule) {
    super()
  }

  protected async getLegacyPassword(): Promise<null | string> {
    return this.legacyPassword
  }

  protected async loadKeyring(): Promise<KeyringModule> {
    return this.keyring
  }

  public readLegacy(service: string, account: string, platform: NodeJS.Platform) {
    return super.getLegacyPassword(service, account, platform)
  }
}

describe('KeychainService', () => {
  let store: Map<string, string>
  let windowsCredentials: Map<string, {account: string; password: string}>
  let service: TestKeychainService

  beforeEach(() => {
    store = new Map()
    windowsCredentials = new Map()
    service = new TestKeychainService(createFakeKeyring(store, windowsCredentials))
  })

  it('returns the stored password without a legacy lookup', async () => {
    await service.setPassword('sc-cli', 'local', 'current-key')
    service.legacyPassword = 'legacy-key'

    expect(await service.getPassword('sc-cli', 'local')).to.equal('current-key')
  })

  it('migrates a legacy keytar password into the keyring', async () => {
    service.legacyPassword = 'legacy-key'

    expect(await service.getPassword('sc-cli', 'local')).to.equal('legacy-key')
    expect(store.get('sc-cli:local')).to.equal('legacy-key')
  })

  it('returns null when no password exists', async () => {
    expect(await service.getPassword('sc-cli', 'local')).to.be.null
    expect(store.size).to.equal(0)
  })

  it('decodes a keytar Windows credential that keyring read as UTF-16LE', async () => {
    const masterKey = service.generateMasterKey()
    // keytar wrote UTF-8 bytes; keyring decodes the blob as UTF-16LE
    const misread = Buffer.from(masterKey, 'utf8').toString('utf16le')
    windowsCredentials.set('sc-cli/local', {account: 'local', password: misread})
    windowsCredentials.set('sc-cli/other', {account: 'other', password: 'ignored'})

    expect(await service.readLegacy('sc-cli', 'local', 'win32')).to.equal(masterKey)
    expect(await service.readLegacy('sc-cli', 'missing', 'win32')).to.be.null
  })

  it('has no separate legacy credential outside Windows', async () => {
    expect(await service.readLegacy('sc-cli', 'local', 'darwin')).to.be.null
    expect(await service.readLegacy('sc-cli', 'local', 'linux')).to.be.null
  })
})
