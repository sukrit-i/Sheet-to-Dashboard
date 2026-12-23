import type {
  HealthResponse,
  InspectResponse,
  ProcessOptions,
  ProcessResponse,
} from '../types'

const DEFAULT_API_URL = 'http://127.0.0.1:8000'

function apiBaseUrl(): string {
  const raw = import.meta.env.VITE_API_URL?.trim() || DEFAULT_API_URL
  return raw.replace(/\/+$/, '')
}

function friendlyNetworkError(): Error {
  return new Error(
    'Cannot reach the Python analyzer. Check that the API is running and try again.',
  )
}

function detailFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const detail = (payload as { detail?: unknown }).detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        if (typeof item === 'string') return item
        if (item && typeof item === 'object' && 'msg' in item) {
          return String((item as { msg: unknown }).msg)
        }
        return null
      })
      .filter((item): item is string => Boolean(item))
    if (parts.length) return parts.join(' ')
  }
  return null
}

async function readErrorMessage(response: Response): Promise<string> {
  let detail: string | null = null
  try {
    detail = detailFromPayload(await response.json())
  } catch {
    detail = null
  }

  if (response.status === 413) {
    return detail || 'This file is too large or has too many rows. Max 10 MB and 50,000 rows.'
  }
  if (response.status === 422) {
    return (
      detail ||
      'The file could not be read. Scanned or non-tabular PDFs are unsupported — export CSV or XLSX instead.'
    )
  }
  if (response.status === 415 || response.status === 400) {
    return detail || 'Unsupported file type. Please upload a .csv, .xlsx, or digital .pdf file.'
  }
  return detail || `Request failed (${response.status}).`
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, init)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    throw friendlyNetworkError()
  }

  if (!response.ok) {
    throw new Error(await readErrorMessage(response))
  }

  try {
    return (await response.json()) as T
  } catch {
    throw new Error('The analyzer returned an unreadable response.')
  }
}

export async function checkHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return request<HealthResponse>('/api/health', { signal })
}

export async function fetchSampleData(): Promise<ProcessResponse> {
  return request<ProcessResponse>('/api/sample')
}

export async function inspectFile(file: File, sheet?: string): Promise<InspectResponse> {
  const body = new FormData()
  body.append('file', file)
  if (sheet) body.append('sheet', sheet)
  return request<InspectResponse>('/api/inspect', { method: 'POST', body })
}

export async function processFile(
  file: File,
  options: ProcessOptions,
): Promise<ProcessResponse> {
  const body = new FormData()
  body.append('file', file)
  body.append(
    'options',
    JSON.stringify({
      selectedSheet: options.selectedSheet ?? null,
      enabledIssues: options.enabledIssues ?? null,
      dropEmptyRows: options.dropEmptyRows ?? true,
    }),
  )
  return request<ProcessResponse>('/api/process', { method: 'POST', body })
}
