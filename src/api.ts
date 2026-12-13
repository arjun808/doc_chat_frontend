import type { UploadResult } from './types'

const rawApiUrl = import.meta.env.VITE_API_URL?.trim()
export const API_BASE_URL = (rawApiUrl || 'http://127.0.0.1:8000').replace(/\/+$/, '')

export interface SseEvent {
  event: string
  data: unknown
}

export interface StreamAnswerParams {
  question: string
  doc_id: string | null
  top_k: number
  signal?: AbortSignal
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

async function readErrorDetail(response: Response): Promise<string> {
  const fallback = `Request failed (${response.status} ${response.statusText || 'Error'})`
  const contentType = response.headers.get('content-type') ?? ''

  if (contentType.includes('application/json')) {
    try {
      const body: unknown = await response.json()
      if (isRecord(body) && typeof body.detail === 'string' && body.detail.trim()) {
        return body.detail
      }
      if (isRecord(body) && typeof body.error === 'string' && body.error.trim()) {
        return body.error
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

function parseSseBlock(block: string): SseEvent | null {
  let event = 'message'
  const dataLines: string[] = []

  for (const line of block.split('\n')) {
    if (!line || line.startsWith(':')) continue

    const colonIndex = line.indexOf(':')
    const field = colonIndex === -1 ? line : line.slice(0, colonIndex)
    const rawValue = colonIndex === -1 ? '' : line.slice(colonIndex + 1)
    const value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue

    if (field === 'event') {
      event = value.trim() || 'message'
    } else if (field === 'data') {
      dataLines.push(value)
    }
  }

  if (dataLines.length === 0) return null

  const joined = dataLines.join('\n')
  let data: unknown = joined
  try {
    data = JSON.parse(joined) as unknown
  } catch {
    // Keep non-JSON payloads (e.g. plain text "done") as raw strings.
  }

  return { event, data }
}

export async function* parseSseStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<SseEvent, void, void> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) {
        buffer += decoder.decode()
        break
      }

      buffer += decoder.decode(value, { stream: true })
      // Normalize CRLF so chunked SSE boundaries always match "\n\n".
      buffer = buffer.replace(/\r\n/g, '\n')

      let separatorIndex = buffer.indexOf('\n\n')
      while (separatorIndex !== -1) {
        const block = buffer.slice(0, separatorIndex)
        buffer = buffer.slice(separatorIndex + 2)

        const parsed = parseSseBlock(block)
        if (parsed) yield parsed

        separatorIndex = buffer.indexOf('\n\n')
      }
    }

    const trailing = buffer.replace(/\r\n/g, '\n').trim()
    if (trailing) {
      const parsed = parseSseBlock(trailing)
      if (parsed) yield parsed
    }
  } finally {
    reader.releaseLock()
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
  }
}

export async function* streamAnswer(
  params: StreamAnswerParams,
): AsyncGenerator<SseEvent, void, void> {
  const response = await fetch(`${API_BASE_URL}/chat/ask/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question: params.question,
      doc_id: params.doc_id,
      top_k: params.top_k,
    }),
    signal: params.signal,
  })

  if (!response.ok) {
    throw new Error(await readErrorDetail(response))
  }

  if (!response.body) {
    throw new Error('Server returned an empty response body.')
  }

  yield* parseSseStream(response.body)
}
