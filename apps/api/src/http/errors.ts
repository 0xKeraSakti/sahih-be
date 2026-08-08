export const STATUS_OK = 200
export const STATUS_CREATED = 201
export const STATUS_ACCEPTED = 202
export const STATUS_NO_CONTENT = 204
export const STATUS_BAD_REQUEST = 400
export const STATUS_UNAUTHORIZED = 401
export const STATUS_FORBIDDEN = 403
export const STATUS_NOT_FOUND = 404
export const STATUS_CONFLICT = 409
export const STATUS_PAYLOAD_TOO_LARGE = 413
export const STATUS_UNPROCESSABLE = 422
export const STATUS_TOO_MANY_REQUESTS = 429
export const STATUS_SERVER_ERROR = 500

export class ApiError extends Error {
  public readonly status: number
  public readonly code: string
  public readonly details: Record<string, unknown> | null

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown> | null = null,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export function badRequest(code: string, message: string, details?: Record<string, unknown>) {
  return new ApiError(STATUS_BAD_REQUEST, code, message, details ?? null)
}

export function unauthorized(message = 'Sesi tidak ditemukan atau sudah kadaluarsa.') {
  return new ApiError(STATUS_UNAUTHORIZED, 'unauthorized', message)
}

export function forbidden(message = 'Kamu tidak punya akses ke resource ini.') {
  return new ApiError(STATUS_FORBIDDEN, 'forbidden', message)
}

export function notFound(code: string, message: string) {
  return new ApiError(STATUS_NOT_FOUND, code, message)
}

export function conflict(code: string, message: string, details?: Record<string, unknown>) {
  return new ApiError(STATUS_CONFLICT, code, message, details ?? null)
}

export function unprocessable(code: string, message: string, details?: Record<string, unknown>) {
  return new ApiError(STATUS_UNPROCESSABLE, code, message, details ?? null)
}

export function payloadTooLarge(code: string, message: string, details?: Record<string, unknown>) {
  return new ApiError(STATUS_PAYLOAD_TOO_LARGE, code, message, details ?? null)
}

export function tooManyRequests(message = 'Terlalu banyak permintaan, coba lagi nanti.') {
  return new ApiError(STATUS_TOO_MANY_REQUESTS, 'rate_limited', message)
}
