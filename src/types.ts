export interface Source {
  filename: string
  page: number | null
  snippet: string
}

export interface UploadResult {
  doc_id: string
  filename: string
  chunks: number
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources?: Source[]
  error?: string
  ttftMs?: number
  totalMs?: number
  streaming?: boolean
}
