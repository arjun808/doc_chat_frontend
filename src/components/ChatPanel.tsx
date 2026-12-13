import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { streamAnswer } from '../api'
import type { ChatMessage, Source } from '../types'
import { MessageBubble } from './MessageBubble'

interface ChatPanelProps {
  docId: string
  searchAll: boolean
  topK: number
}

function createId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function isSource(value: unknown): value is Source {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.filename === 'string' &&
    (typeof record.page === 'number' || record.page === null) &&
    typeof record.snippet === 'string'
  )
}

function isSourceArray(value: unknown): value is Source[] {
  return Array.isArray(value) && value.every(isSource)
}

export function ChatPanel({ docId, searchAll, topK }: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const abortControllerRef = useRef<AbortController | null>(null)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  function updateAssistant(
    id: string,
    updater: (message: ChatMessage) => ChatMessage,
  ) {
    setMessages((prev) => prev.map((msg) => (msg.id === id ? updater(msg) : msg)))
  }

  async function sendQuestion() {
    const question = input.trim()
    if (!question || isStreaming) return

    const effectiveDocId = searchAll ? null : docId.trim() || null
    const userMessage: ChatMessage = {
      id: createId(),
      role: 'user',
      content: question,
    }
    const assistantId = createId()
    const assistantMessage: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      streaming: true,
    }

    const controller = new AbortController()
    abortControllerRef.current = controller
    const startedAt = performance.now()
    let ttftMs: number | undefined

    setInput('')
    setIsStreaming(true)
    setMessages((prev) => [...prev, userMessage, assistantMessage])

    try {
      for await (const event of streamAnswer({
        question,
        doc_id: effectiveDocId,
        top_k: topK,
        signal: controller.signal,
      })) {
        if (event.event === 'sources') {
          if (isSourceArray(event.data)) {
            const sources = event.data
            updateAssistant(assistantId, (msg) => ({ ...msg, sources }))
          }
        } else if (event.event === 'token') {
          const token = typeof event.data === 'string' ? event.data : String(event.data ?? '')
          if (ttftMs === undefined && token.length > 0) {
            ttftMs = performance.now() - startedAt
          }
          const currentTtft = ttftMs
          updateAssistant(assistantId, (msg) => ({
            ...msg,
            content: msg.content + token,
            ttftMs: msg.ttftMs ?? currentTtft,
          }))
        } else if (event.event === 'error') {
          const errorText =
            typeof event.data === 'string'
              ? event.data
              : 'An error occurred while generating the answer.'
          updateAssistant(assistantId, (msg) => ({
            ...msg,
            error: errorText,
          }))
        } else if (event.event === 'done') {
          break
        }
      }

      const totalMs = performance.now() - startedAt
      updateAssistant(assistantId, (msg) => ({
        ...msg,
        streaming: false,
        ttftMs: msg.ttftMs ?? ttftMs,
        totalMs,
      }))
    } catch (err) {
      const totalMs = performance.now() - startedAt
      if (err instanceof DOMException && err.name === 'AbortError') {
        updateAssistant(assistantId, (msg) => ({
          ...msg,
          streaming: false,
          ttftMs: msg.ttftMs ?? ttftMs,
          totalMs,
          error: msg.content ? undefined : 'Generation stopped.',
        }))
      } else {
        const message =
          err instanceof Error ? err.message : 'Failed to stream answer.'
        updateAssistant(assistantId, (msg) => ({
          ...msg,
          streaming: false,
          ttftMs: msg.ttftMs ?? ttftMs,
          totalMs,
          error: message,
        }))
      }
    } finally {
      abortControllerRef.current = null
      setIsStreaming(false)
    }
  }

  function handleStop() {
    abortControllerRef.current?.abort()
  }

  function handleClear() {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setIsStreaming(false)
    setMessages([])
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void sendQuestion()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void sendQuestion()
    }
  }

  const scopeLabel = searchAll
    ? 'All documents'
    : docId.trim() || 'Default document'

  return (
    <main className="chat-panel" aria-label="Chat">
      <header className="chat-header">
        <div className="chat-scope">
          <span className="scope-label">Scope:</span>
          <span className="scope-pill">{scopeLabel}</span>
          <span className="scope-meta">top_k={topK}</span>
        </div>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={handleClear}
          disabled={messages.length === 0 && !isStreaming}
        >
          Clear chat
        </button>
      </header>

      <div className="messages-container" role="log" aria-live="polite">
        {messages.length === 0 ? (
          <div className="empty-chat">
            <h2>Ask a question about your documents</h2>
            <p>
              Upload a PDF, TXT, or DOCX file in the sidebar, then ask anything
              below. Answers stream in real time with source snippets.
            </p>
          </div>
        ) : (
          <div className="messages-list">
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      <form className="composer" onSubmit={handleSubmit}>
        <textarea
          className="composer-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask a question… (Enter to send, Shift+Enter for new line)"
          rows={2}
          aria-label="Question input"
        />
        <div className="composer-actions">
          {isStreaming ? (
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleStop}
            >
              Stop
            </button>
          ) : (
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!input.trim() || isStreaming}
            >
              Send
            </button>
          )}
        </div>
      </form>
    </main>
  )
}
