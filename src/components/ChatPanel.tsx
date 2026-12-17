import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { askQuestion } from '../api'
import type { ChatMessage } from '../types'
import { MessageBubble } from './MessageBubble'

const MAX_QUESTION_LENGTH = 2000

interface ChatPanelProps {
  docId: string
  searchAll: boolean
  topK: number
}

function createId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function ChatPanel({ docId, searchAll, topK }: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [threadId, setThreadId] = useState(() => crypto.randomUUID())
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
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
    if (!question || isLoading) return

    const clippedQuestion = question.slice(0, MAX_QUESTION_LENGTH)
    const effectiveDocId = searchAll ? null : docId.trim() || null
    const userMessage: ChatMessage = {
      id: createId(),
      role: 'user',
      content: clippedQuestion,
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

    setInput('')
    setIsLoading(true)
    setMessages((prev) => [...prev, userMessage, assistantMessage])

    try {
      const response = await askQuestion({
        question: clippedQuestion,
        doc_id: effectiveDocId,
        top_k: topK,
        thread_id: threadId,
        signal: controller.signal,
      })

      const totalMs = performance.now() - startedAt
      updateAssistant(assistantId, (msg) => ({
        ...msg,
        content: response.answer,
        sources: response.sources,
        streaming: false,
        totalMs,
      }))
    } catch (err) {
      const totalMs = performance.now() - startedAt
      if (err instanceof DOMException && err.name === 'AbortError') {
        updateAssistant(assistantId, (msg) => ({
          ...msg,
          streaming: false,
          totalMs,
          error: 'Request cancelled.',
        }))
      } else {
        const message =
          err instanceof Error ? err.message : 'Failed to get an answer.'
        updateAssistant(assistantId, (msg) => ({
          ...msg,
          streaming: false,
          totalMs,
          error: message,
        }))
      }
    } finally {
      abortControllerRef.current = null
      setIsLoading(false)
    }
  }

  function handleStop() {
    abortControllerRef.current?.abort()
  }

  function handleClear() {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setIsLoading(false)
    setMessages([])
    setThreadId(crypto.randomUUID())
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
          disabled={messages.length === 0 && !isLoading}
        >
          Clear chat
        </button>
      </header>

      <div className="messages-container" role="log" aria-live="polite">
        {messages.length === 0 ? (
          <div className="empty-chat">
            <h2>Ask a question about your documents</h2>
            <p>
              Upload a PDF file in the sidebar, then ask anything below. Answers
              include source snippets from your indexed documents.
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
          maxLength={MAX_QUESTION_LENGTH}
          placeholder="Ask a question… (Enter to send, Shift+Enter for new line)"
          rows={2}
          aria-label="Question input"
        />
        <div className="composer-actions">
          {isLoading ? (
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
              disabled={!input.trim() || isLoading}
            >
              Send
            </button>
          )}
        </div>
      </form>
    </main>
  )
}
