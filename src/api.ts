import type { AskResponse, Source, UploadResult } from './types'

const rawApiUrl = import.meta.env.VITE_API_URL?.trim()
export const API_BASE_URL = (rawApiUrl || 'http://127.0.0.1:8000').replace(/\/+$/, '')

export interface AskQuestionParams {
  question: string
  doc_id: string | null
  top_k: number
  thread_id: string
  signal?: AbortSignal
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isSource(value: unknown): value is Source {
  return (
    isRecord(value) &&
    typeof value.filename === 'string' &&
    (typeof value.page === 'number' || value.page === null) &&
    typeof value.snippet === 'string'
  )
}

function formatFastApiDetail(detail: unknown): string | null {
  if (typeof detail === 'string' && detail.trim()) {
    return detail
  }

  // FastAPI 422 validation errors return an array of objects with `msg`.
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item
        if (isRecord(item) && typeof item.msg === 'string') return item.msg
        return null
      })
      .filter((msg): msg is string => Boolean(msg))

    if (messages.length > 0) {
      return messages.join('; ')
    }
  }

  return null
}

async function readErrorDetail(response: Response): Promise<string> {
  const fallback = `Request failed (${response.status} ${response.statusText || 'Error'})`
  const contentType = response.headers.get('content-type') ?? ''

  if (contentType.includes('application/json')) {
    try {
      const body: unknown = await response.json()
      if (isRecord(body)) {
        const detail = formatFastApiDetail(body.detail)
        if (detail) return detail
        if (typeof body.error === 'string' && body.error.trim()) {
          return body.error
        }
      }
    } catch {
      return fallback
    }
    return fallback
  }

  try {
    const text = (await response.text()).trim()
    return text || fallback
  } catch {
    return fallback
  }
}

export async function uploadDocument(
  file: File,
  docId?: string,
): Promise<UploadResult> {
  const formData = new FormData()
  formData.append('file', file)

  const trimmedDocId = docId?.trim()
  if (trimmedDocId) {
    formData.append('doc_id', trimmedDocId)
  }

  const response = await fetch(`${API_BASE_URL}/documents/upload`, {
    method: 'POST',
    body: formData,
  })

  if (!response.ok) {
    throw new Error(await readErrorDetail(response))
  }

  const payload: unknown = await response.json()
  if (
    !isRecord(payload) ||
    typeof payload.doc_id !== 'string' ||
    typeof payload.filename !== 'string' ||
    typeof payload.chunks !== 'number'
  ) {
    throw new Error('Unexpected response from server while uploading document.')
  }

  return {
    doc_id: payload.doc_id,
    filename: payload.filename,
    chunks: payload.chunks,
    status: typeof payload.status === 'string' ? payload.status : undefined,
  }
}

export async function askQuestion(
  params: AskQuestionParams,
): Promise<AskResponse> {
  const response = await fetch(`${API_BASE_URL}/chat/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question: params.question,
      doc_id: params.doc_id,
      top_k: Math.min(10, Math.max(1, Math.trunc(params.top_k))),
      thread_id: params.thread_id,
    }),
    signal: params.signal,
  })

  if (!response.ok) {
    throw new Error(await readErrorDetail(response))
  }

  const payload: unknown = await response.json()
  if (
    !isRecord(payload) ||
    typeof payload.answer !== 'string' ||
    !Array.isArray(payload.sources) ||
    !payload.sources.every(isSource)
  ) {
    throw new Error('Unexpected response from server while asking question.')
  }

  return {
    answer: payload.answer,
    sources: payload.sources,
  }
}
