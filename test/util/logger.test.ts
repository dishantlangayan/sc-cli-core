import {afterEach, beforeEach, describe, it} from 'mocha'
import sinon from 'sinon'

import {DEFAULT_LOG_LEVEL, describeError, logger, redact} from '../../src/util/logger.js'
import {expect, sandbox} from '../setup.js'

describe('logger', () => {
  let errorStub: sinon.SinonStub

  beforeEach(() => {
    errorStub = sandbox.stub(console, 'error')
  })

  afterEach(() => {
    sandbox.restore()
    logger.setLevel(DEFAULT_LOG_LEVEL)
  })

  it('writes only messages at or above the configured level', () => {
    logger.debug('hidden')
    logger.warn('shown')
    logger.setLevel('debug')
    logger.trace('hidden')
    logger.debug('also shown', {id: 1})

    const lines = errorStub.args.flat()
    expect(lines).to.have.length(2)
    expect(lines[0]).to.match(/^\S+Z WARN {2}shown$/)
    expect(lines[1]).to.match(/^\S+Z DEBUG also shown {"id":1}$/)
  })

  it('redacts nested secrets without modifying the original', () => {
    const data = {
      allowPasswordChange: true,
      list: [{accessToken: 'abc', name: 'n'}],
      loginCredential: {password: 'pw', username: 'u'},
      secret: {value: 'nested'},
    }
    const copy = structuredClone(data)

    expect(redact(data)).to.deep.equal({
      allowPasswordChange: true,
      list: [{accessToken: '[REDACTED]', name: 'n'}],
      loginCredential: {password: '[REDACTED]', username: 'u'},
      secret: {value: '[REDACTED]'},
    })
    expect(data).to.deep.equal(copy)
  })

  it('does not throw on circular data', () => {
    const data: Record<string, unknown> = {name: 'loop'}
    data.self = data
    logger.setLevel('debug')

    expect(() => logger.debug('circular', data)).to.not.throw()
    expect(errorStub.firstCall.args[0]).to.include('"self":"[Circular]"')
  })

  it('describes an error and its causes without the request config', () => {
    const cause = Object.assign(new Error('connect ECONNREFUSED'), {
      code: 'ECONNREFUSED',
      config: {headers: {Authorization: 'Bearer abc'}},
    })

    expect(describeError(new Error('Failed to load', {cause}))).to.deep.equal({
      cause: {code: 'ECONNREFUSED', message: 'connect ECONNREFUSED', name: 'Error'},
      message: 'Failed to load',
      name: 'Error',
    })
  })
})
