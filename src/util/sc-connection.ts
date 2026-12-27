import axios, {AxiosInstance, AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig} from 'axios'

import {logger} from './logger.js'

export type HttpAuthType = 'basic' | 'bearer'
export type ApiType = 'cloud' | 'semp'

export interface ScConnectionOptions {
  apiType?: ApiType
  apiVersion?: string
  authType?: HttpAuthType
  timeout?: number
}

export class ScConnection {
  private axiosInstance: AxiosInstance
  private endpointUrl: string = ''
  private readonly requestStartTimes = new WeakMap<object, number>()

  constructor(baseURL: string, accessToken: string, options?: ScConnectionOptions) {
    // Validate required parameters
    if (!baseURL || baseURL.trim() === '') {
      throw new Error('baseURL is required and cannot be empty')
    }

    if (!accessToken || accessToken.trim() === '') {
      throw new Error('accessToken is required and cannot be empty')
    }

    // Extract options with defaults
    const {apiType = 'cloud', apiVersion = 'v2', authType = 'bearer', timeout = 10_000} = options ?? {}

    // Build endpoint URL based on apiType
    // For SEMP: use baseURL directly (version specified in actual API calls)
    // For cloud: append /api/{version}
    const apiPath = apiType === 'semp' ? '' : `/api/${apiVersion}`
    this.endpointUrl = apiPath ? this.joinPaths(baseURL, apiPath) : baseURL

    // Build authorization header based on authType
    const authHeader = authType === 'basic' ? `Basic ${accessToken}` : `Bearer ${accessToken}`

    // Use the default export's create() so tests can stub it (named ESM exports can't be stubbed)
    // eslint-disable-next-line import/no-named-as-default-member
    this.axiosInstance = axios.create({
      baseURL: this.endpointUrl,
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      timeout,
    })

    // Add interceptors
    this.axiosInstance.interceptors.request.use((config) => {
      this.logRequest(config)
      return config
    })
    this.axiosInstance.interceptors.response.use(
      (response) => {
        this.logResponse(response)
        return response
      },
      (error) => {
        this.logFailure(error)
        console.error('API Error:', error.response?.data || error.message)
        return Promise.reject(error)
      },
    )
  }

  // DELETE request
  async delete<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const response: AxiosResponse<T> = await this.axiosInstance.delete(url, config)
    return response.data
  }

  // GET request
  async get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const response: AxiosResponse<T> = await this.axiosInstance.get(url, config)
    return response.data
  }

  // PATCH request
  async patch<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    const response: AxiosResponse<T> = await this.axiosInstance.patch(url, data, config)
    return response.data
  }

  // POST request
  async post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    const response: AxiosResponse<T> = await this.axiosInstance.post(url, data, config)
    return response.data
  }

  // PUT request
  async put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    const response: AxiosResponse<T> = await this.axiosInstance.put(url, data, config)
    return response.data
  }

  /**
   * Describes a request for logging. Headers are left out because they contain the credentials.
   */
  private describeRequest(config?: InternalAxiosRequestConfig): Record<string, unknown> {
    const startTime = config && this.requestStartTimes.get(config)
    return {
      method: config?.method?.toUpperCase(),
      url: config?.url === undefined ? undefined : this.joinPaths(this.endpointUrl, config.url),
      ...(startTime !== undefined && {durationMs: Date.now() - startTime}),
    }
  }

  private joinPaths(base: string, path: string): string {
    return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
  }

  private logFailure(error: {
    code?: string
    config?: InternalAxiosRequestConfig
    message?: string
    response?: AxiosResponse
  }): void {
    // The response body is already printed by the error interceptor
    logger.debug('API request failed', {
      ...this.describeRequest(error.config),
      code: error.code,
      message: error.message,
      status: error.response?.status,
    })
  }

  private logRequest(config: InternalAxiosRequestConfig): void {
    logger.debug('API request', {...this.describeRequest(config), body: config.data, params: config.params})
    this.requestStartTimes.set(config, Date.now())
  }

  private logResponse(response: AxiosResponse): void {
    logger.debug('API response', {...this.describeRequest(response.config), status: response.status})
    logger.trace('API response body', response.data)
  }
}

export default ScConnection
