import type { FaviconResponse, ResultFileInfo, UploadedFileInfo } from './types'

export class ApiRequestError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
  }
}

async function parseError(response: Response): Promise<never> {
  let message = `Request failed (${response.status}).`
  try {
    const data = (await response.json()) as { error?: string }
    if (data?.error) message = data.error
  } catch {
    // Keep the generic message.
  }
  throw new ApiRequestError(message, response.status)
}

export async function uploadFile(
  file: File,
  kind: 'image' | 'video' | 'document',
  signal?: AbortSignal,
): Promise<UploadedFileInfo> {
  const form = new FormData()
  form.append('kind', kind)
  form.append('file', file, file.name)

  let response: Response
  try {
    response = await fetch('/api/files', { method: 'POST', body: form, signal })
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error
    throw new ApiRequestError('The upload could not reach the server. Check your connection and try again.', 0)
  }
  if (!response.ok) await parseError(response)

  const data = (await response.json()) as UploadedFileInfo & { kind: string; expiresInMinutes: number }
  return { id: data.id, name: data.name, size: data.size, mime: data.mime }
}

export async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error
    throw new ApiRequestError('The server could not be reached. Check your connection and try again.', 0)
  }
  if (!response.ok) await parseError(response)
  return (await response.json()) as T
}

export async function fetchFavicon(target: string, signal?: AbortSignal): Promise<FaviconResponse> {
  let response: Response
  try {
    response = await fetch(`/api/favicon?url=${encodeURIComponent(target)}`, { signal })
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error
    throw new ApiRequestError('The icon lookup could not reach the server.', 0)
  }
  if (!response.ok) await parseError(response)
  return (await response.json()) as FaviconResponse
}

export interface PdfResponse {
  file: ResultFileInfo
  pages: number
  expiresInMinutes: number
}

export interface CutoutResponse {
  file: ResultFileInfo
  width: number
  height: number
  background: string
  cached: boolean
  expiresInMinutes: number
}

export interface GifResponse {
  file: ResultFileInfo
  fps: number
  width: number
  height: number | null
  sourceDuration: number
  expiresInMinutes: number
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) return error.message
  if (error instanceof Error && error.message) return error.message
  return 'Something went wrong. Please try again.'
}
