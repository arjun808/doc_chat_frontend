import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import type { ChatMessage } from '../types'

interface MessageBubbleProps {
  message: ChatMessage
}

function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${Math.round(ms)} ms`
  }
  return `${(ms / 1000).toFixed(2)} s`
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const isUser = message.role === 'user'
  const showTyping =
    !isUser && message.streaming && !message.content && !message.error
  const hasSources = !isUser && Array.isArray(message.sources) && message.sources.length > 0
  const hasTiming =
    !isUser && (message.ttftMs !== undefined || message.totalMs !== undefined)

  return (
    <article className={`message-row message-row--${message.role}`}>
      <div className={`message-bubble message-bubble--${message.role}`}>
        {isUser ? (
          <p className="user-text">{message.content}</p>
        ) : (
          <>
            {showTyping && (
              <div className="typing-indicator" aria-label="Generating answer">
                <span />
                <span />
                <span />
              </div>
            )}

            {message.content && (
              <div className="markdown-body">
                <ReactMarkdown>{message.content}</ReactMarkdown>
              </div>
            )}

            {message.error && (
              <p className="message-error" role="alert">
                {message.error}
              </p>
            )}

            {hasSources && message.sources && (
              <div className="sources">
                <button
                  type="button"
                  className="sources-toggle"
                  onClick={() => setSourcesOpen((prev) => !prev)}
                  aria-expanded={sourcesOpen}
                >
                  <span className="sources-chevron" aria-hidden="true">
                    {sourcesOpen ? '▾' : '▸'}
                  </span>
                  <span>
                    Sources ({message.sources.length})
                  </span>
                </button>

                {sourcesOpen && (
                  <ul className="sources-list">
                    {message.sources.map((source, index) => (
                      <li key={`${source.filename}-${source.page ?? 'na'}-${index}`} className="source-card">
                        <div className="source-header">
                          <span className="source-filename">{source.filename}</span>
                          {source.page !== null && (
                            <span className="source-page">Page {source.page}</span>
                          )}
                        </div>
                        <p className="source-snippet">{source.snippet}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {hasTiming && (
              <div className="message-metrics">
                {message.ttftMs !== undefined && (
                  <span>TTFT: {formatDuration(message.ttftMs)}</span>
                )}
                {message.totalMs !== undefined && (
                  <span>Total: {formatDuration(message.totalMs)}</span>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </article>
  )
}
