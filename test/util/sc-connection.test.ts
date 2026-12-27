import axios from 'axios'
import {afterEach, beforeEach, describe, it} from 'mocha'
import sinon, {match} from 'sinon'

import {DefaultBaseUrl} from '../../src/config/env-vars.js'
import {DEFAULT_LOG_LEVEL, logger, type LogLevel} from '../../src/util/logger.js'
import {ScConnection} from '../../src/util/sc-connection.js'
import {expect, sandbox} from '../setup.js'

// Force ts-node recompile

// Define type for the axios instance stub
interface AxiosInstanceStub {
  delete: sinon.SinonStub;
  get: sinon.SinonStub;
  interceptors: {
    request: {
      use: sinon.SinonStub;
    };
    response: {
      use: sinon.SinonStub;
    };
  };
  patch: sinon.SinonStub;
  post: sinon.SinonStub;
  put: sinon.SinonStub;
}

describe('ScConnection', () => {
  // Stubs and mocks
  let axiosCreateStub!: sinon.SinonStub
  let axiosInstanceStub!: AxiosInstanceStub
  let consoleErrorStub!: sinon.SinonStub

  beforeEach(() => {
    // Create a stub for axios.create
    axiosInstanceStub = {
      delete: sandbox.stub(),
      get: sandbox.stub(),
      interceptors: {
        request: {
          use: sandbox.stub(),
        },
        response: {
          use: sandbox.stub(),
        },
      },
      patch: sandbox.stub(),
      post: sandbox.stub(),
      put: sandbox.stub(),
    } as unknown as AxiosInstanceStub

    // Use type assertion to satisfy TypeScript when stubbing axios.create
    // Note: We use a specific cast here instead of 'any' to maintain type safety
    axiosCreateStub = sandbox.stub(axios, 'create').returns(axiosInstanceStub as unknown as ReturnType<typeof axios.create>)

    // Stub console.error to prevent test output pollution
    consoleErrorStub = sandbox.stub(console, 'error')
  })

  afterEach(() => {
    sandbox.restore()
  })

  describe('constructor', () => {
    it('should create an instance with default options', () => {
      // Arrange
      const baseUrl = DefaultBaseUrl
      const token = 'test-token'

      // Act
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const connection = new ScConnection(baseUrl, token)

      // Assert
      expect(axiosCreateStub.calledOnce).to.be.true
      expect(axiosCreateStub.firstCall.args[0]).to.deep.include({
        baseURL: `${baseUrl}/api/v2`,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        timeout: 10_000,
      })
    })

    it('should create an instance with custom options', () => {
      // Arrange
      const customBaseUrl = 'https://custom-api.example.com'
      const customToken = 'custom-token'
      const customTimeout = 5000

      // Act
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const connection = new ScConnection(customBaseUrl, customToken, {timeout: customTimeout})

      // Assert
      expect(axiosCreateStub.calledOnce).to.be.true
      expect(axiosCreateStub.firstCall.args[0]).to.deep.include({
        baseURL: `${customBaseUrl}/api/v2`,
        headers: {
          Authorization: `Bearer ${customToken}`,
          'Content-Type': 'application/json',
        },
        timeout: customTimeout,
      })
    })

    it('should use custom API version when provided', () => {
      // Arrange
      const customApiVersion = 'v3'
      const baseUrl = DefaultBaseUrl
      const token = 'test-token'

      // Act
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const connection = new ScConnection(baseUrl, token, {apiVersion: customApiVersion})

      // Assert
      expect(axiosCreateStub.firstCall.args[0].baseURL).to.equal(`${baseUrl}/api/${customApiVersion}`)
    })

    it('should create SEMP connection with basic auth', () => {
      // Arrange
      const customBaseUrl = 'https://api.example.com'
      const customToken = 'test-token'

      // Act
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const connection = new ScConnection(customBaseUrl, customToken, {apiType: 'semp', authType: 'basic'})

      // Assert
      expect(axiosCreateStub.calledOnce).to.be.true
      expect(axiosCreateStub.firstCall.args[0]).to.deep.include({
        baseURL: customBaseUrl,
        headers: {
          Authorization: `Basic ${customToken}`,
          'Content-Type': 'application/json',
        },
        timeout: 10_000,
      })
    })

    it('should use cloud API with custom version', () => {
      // Arrange
      const customApiVersion = 'v3'
      const customBaseUrl = 'https://api.example.com'
      const customToken = 'cloud-token'

      // Act
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const connection = new ScConnection(customBaseUrl, customToken, {apiType: 'cloud', apiVersion: customApiVersion})

      // Assert
      expect(axiosCreateStub.firstCall.args[0].baseURL).to.equal(`${customBaseUrl}/api/${customApiVersion}`)
      expect(axiosCreateStub.firstCall.args[0].headers.Authorization).to.equal(`Bearer ${customToken}`)
    })

    it('should correctly join paths with and without trailing/leading slashes', () => {
      // Arrange
      const baseUrls = ['https://api.example.com', 'https://api.example.com/']
      const token = 'test-token'

      for (const baseUrl of baseUrls) {
        // Act
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const connection = new ScConnection(baseUrl, token)

        // Assert
        expect(
          axiosCreateStub.calledWith(
            match({
              baseURL: 'https://api.example.com/api/v2',
            }),
          )
        ).to.be.true

        axiosCreateStub.resetHistory()
      }
    })

    it('should throw error for empty baseURL', () => {
      expect(() => new ScConnection('', 'token')).to.throw('baseURL is required and cannot be empty')
      expect(() => new ScConnection('   ', 'token')).to.throw('baseURL is required and cannot be empty')
    })

    it('should throw error for empty accessToken', () => {
      expect(() => new ScConnection('https://api.example.com', '')).to.throw('accessToken is required and cannot be empty')
      expect(() => new ScConnection('https://api.example.com', '   ')).to.throw('accessToken is required and cannot be empty')
    })
  })

  describe('logging', () => {
    const token = 'super-secret-token'
    const url = `${DefaultBaseUrl}/api/v2/test`

    afterEach(() => {
      logger.setLevel(DEFAULT_LOG_LEVEL)
    })

    // Sends a config through the interceptors the way axios does and returns what was logged
    async function logExchange(level: LogLevel, failure?: object): Promise<string> {
      logger.setLevel(level)
      const connection = new ScConnection(DefaultBaseUrl, token)
      expect(connection).to.exist
      const [onRequest] = axiosInstanceStub.interceptors.request.use.firstCall.args
      const [onResponse, onError] = axiosInstanceStub.interceptors.response.use.firstCall.args

      const {headers} = axiosCreateStub.firstCall.args[0]
      const config = onRequest({data: {name: 'env1', password: 'hunter2'}, headers, method: 'post', url: '/test'})
      if (failure) {
        await expect(onError(Object.assign(new Error('Request failed'), {config, ...failure}))).to.be.rejectedWith(
          'Request failed',
        )
      } else {
        onResponse({config, data: {id: 'response-id', token: 'returned-token'}, status: 200})
      }

      return consoleErrorStub.args.map((args) => args.map(String).join(' ')).join('\n')
    }

    it('logs nothing at the default level', async () => {
      expect(await logExchange(DEFAULT_LOG_LEVEL)).to.equal('')
    })

    it('logs the request and response status at debug, without the response body', async () => {
      const output = await logExchange('debug')

      expect(output).to.include(`API request {"method":"POST","url":"${url}","body":{"name":"env1"`)
      expect(output).to.match(/API response .*"durationMs":\d+,"status":200/)
      expect(output).to.not.include('response-id')
    })

    it('logs the response body at trace and never logs credentials', async () => {
      const output = await logExchange('trace')

      expect(output).to.include('response-id')
      for (const secret of [token, 'hunter2', 'returned-token']) expect(output).to.not.include(secret)
    })

    it('logs failed requests without credentials', async () => {
      const output = await logExchange('trace', {code: 'ECONNREFUSED'})

      expect(output).to.match(/API request failed .*"code":"ECONNREFUSED"/)
      expect(output).to.include(url)
      for (const secret of [token, 'hunter2']) expect(output).to.not.include(secret)
    })
  })

  describe('HTTP methods', () => {
    let connection!: ScConnection
    const testUrl = '/test'
    const testData = {key: 'value'}
    const testConfig = {headers: {'X-Test': 'test'}}
    const responseData = {result: 'success'}

    beforeEach(() => {
      connection = new ScConnection(DefaultBaseUrl, 'test-token')
    })

    it('should make a GET request and return response data', async () => {
      // Arrange
      axiosInstanceStub.get.resolves({data: responseData})

      // Act
      const result = await connection.get(testUrl, testConfig)

      // Assert
      expect(axiosInstanceStub.get.calledOnceWith(testUrl, testConfig)).to.be.true
      expect(result).to.deep.equal(responseData)
    })

    it('should make a POST request and return response data', async () => {
      // Arrange
      axiosInstanceStub.post.resolves({data: responseData})

      // Act
      const result = await connection.post(testUrl, testData, testConfig)

      // Assert
      expect(axiosInstanceStub.post.calledOnceWith(testUrl, testData, testConfig)).to.be.true
      expect(result).to.deep.equal(responseData)
    })

    it('should make a PUT request and return response data', async () => {
      // Arrange
      axiosInstanceStub.put.resolves({data: responseData})

      // Act
      const result = await connection.put(testUrl, testData, testConfig)

      // Assert
      expect(axiosInstanceStub.put.calledOnceWith(testUrl, testData, testConfig)).to.be.true
      expect(result).to.deep.equal(responseData)
    })

    it('should make a PATCH request and return response data', async () => {
      // Arrange
      axiosInstanceStub.patch.resolves({data: responseData})

      // Act
      const result = await connection.patch(testUrl, testData, testConfig)

      // Assert
      expect(axiosInstanceStub.patch.calledOnceWith(testUrl, testData, testConfig)).to.be.true
      expect(result).to.deep.equal(responseData)
    })

    it('should make a DELETE request and return response data', async () => {
      // Arrange
      axiosInstanceStub.delete.resolves({data: responseData})

      // Act
      const result = await connection.delete(testUrl, testConfig)

      // Assert
      expect(axiosInstanceStub.delete.calledOnceWith(testUrl, testConfig)).to.be.true
      expect(result).to.deep.equal(responseData)
    })

    it('should handle errors in the response interceptor', async () => {
      // Find the error handler from the interceptor setup
      const interceptorUse = axiosInstanceStub.interceptors.response.use
      expect(interceptorUse.called).to.be.true

      // Get the success and error handlers
      const [, errorHandler] = interceptorUse.firstCall.args

      // Simulate an error
      const error = new Error('Test error')
      const errorWithResponse = {
        ...error,
        response: {data: 'Response error data'},
      }

      // Act
      try {
        await errorHandler(errorWithResponse)
        // Should not reach here
        expect.fail('Expected error to be thrown')
      } catch {
        // Assert
        expect(consoleErrorStub.calledOnce).to.be.true
        expect(consoleErrorStub.firstCall.args[0]).to.equal('API Error:')
        expect(consoleErrorStub.firstCall.args[1]).to.equal('Response error data')
      }

      // Test with error without response data
      try {
        await errorHandler(error)
        // Should not reach here
        expect.fail('Expected error to be thrown')
      } catch {
        // Assert
        expect(consoleErrorStub.calledTwice).to.be.true
        expect(consoleErrorStub.secondCall.args[0]).to.equal('API Error:')
        expect(consoleErrorStub.secondCall.args[1]).to.equal('Test error')
      }
    })
  })
})
