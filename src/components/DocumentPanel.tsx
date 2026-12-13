import { useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { uploadDocument } from '../api'
import type { UploadResult } from '../types'

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024
const ALLOWED_EXTENSIONS = ['.pdf', '.txt', '.docx'] as const
const ACCEPT_ATTR = ALLOWED_EXTENSIONS.join(',')

interface DocumentPanelProps {
  docId: string
  onDocIdChange: (value: string) => void
  searchAll: boolean
  onSearchAllChange: (value: boolean) => void
  topK: number
  onTopKChange: (value: number) => void
  documents: UploadResult[]
  onDocumentUploaded: (result: UploadResult) => void
}

function isAllowedFile(file: File): boolean {
  const lowerName = file.name.toLowerCase()
  return ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function DocumentPanel({
  docId,
  onDocIdChange,
  searchAll,
  onSearchAllChange,
  topK,
  onTopKChange,
  documents,
  onDocumentUploaded,
}: DocumentPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [lastUpload, setLastUpload] = useState<UploadResult | null>(null)

  async function handleFile(file: File) {
    setUploadError(null)
    setLastUpload(null)

    if (!isAllowedFile(file)) {
      setUploadError('Unsupported file type. Please upload a .pdf, .txt, or .docx file.')
      return
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setUploadError(
        `File is too large (${formatBytes(file.size)}). Maximum allowed size is 10 MB.`,
      )
      return
    }

    setUploading(true)
    try {
      const result = await uploadDocument(file, docId)
      setLastUpload(result)
      onDocumentUploaded(result)
      onDocIdChange(result.doc_id)
      onSearchAllChange(false)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.'
      setUploadError(message)
    } finally {
      setUploading(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (file) {
      void handleFile(file)
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setIsDragging(false)
    if (uploading) return

    const file = event.dataTransfer.files[0]
    if (file) {
      void handleFile(file)
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    if (!uploading && !isDragging) {
      setIsDragging(true)
    }
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDragging(false)
    }
  }

  function handleTopKChange(event: ChangeEvent<HTMLInputElement>) {
    const parsed = Number.parseInt(event.target.value, 10)
    if (Number.isNaN(parsed)) return
    const clamped = Math.min(10, Math.max(1, parsed))
    onTopKChange(clamped)
  }

  return (
    <aside className="sidebar" aria-label="Documents">
      <div className="sidebar-header">
        <h1 className="brand-title">DocChat</h1>
        <p className="brand-subtitle">Upload &amp; query your documents</p>
      </div>

      <section className="panel-section">
        <h2 className="section-label">Upload document</h2>
        <div
          className={`dropzone${isDragging ? ' dropzone--active' : ''}${
            uploading ? ' dropzone--busy' : ''
          }`}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          role="region"
          aria-label="File upload dropzone"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT_ATTR}
            onChange={handleFileChange}
            disabled={uploading}
            className="file-input"
            aria-label="Choose document file"
          />

          {uploading ? (
            <div className="upload-status">
              <span className="spinner" aria-hidden="true" />
              <p className="upload-status-title">Uploading &amp; embedding…</p>
              <p className="upload-status-note">
                Large files can take a while because embedding is slow.
              </p>
            </div>
          ) : (
            <div className="dropzone-content">
              <p className="dropzone-text">Drag &amp; drop a file here</p>
              <p className="dropzone-hint">.pdf, .txt, .docx · Max 10 MB</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                Choose file
              </button>
            </div>
          )}
        </div>

        {lastUpload && (
          <div className="notice notice--success" role="status">
            <strong>{lastUpload.filename}</strong> uploaded ({lastUpload.chunks}{' '}
            {lastUpload.chunks === 1 ? 'chunk' : 'chunks'})
          </div>
        )}

        {uploadError && (
          <div className="notice notice--error" role="alert">
            {uploadError}
          </div>
        )}
      </section>

      <section className="panel-section">
        <h2 className="section-label">Search settings</h2>

        <div className="field">
          <label htmlFor="doc-id-input" className="field-label">
            doc_id
          </label>
          <input
            id="doc-id-input"
            type="text"
            className="input"
            value={docId}
            onChange={(e) => onDocIdChange(e.target.value)}
            disabled={searchAll}
            placeholder="Optional (leave empty for server default)"
          />
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={searchAll}
            onChange={(e) => onSearchAllChange(e.target.checked)}
          />
          <span>Search all documents</span>
        </label>

        <div className="field field--inline">
          <label htmlFor="top-k-input" className="field-label">
            top_k
          </label>
          <input
            id="top-k-input"
            type="number"
            className="input input--small"
            min={1}
            max={10}
            step={1}
            value={topK}
            onChange={handleTopKChange}
          />
        </div>
      </section>

      <section className="panel-section panel-section--grow">
        <div className="section-header-row">
          <h2 className="section-label">Uploaded documents</h2>
          <span className="count-badge">{documents.length}</span>
        </div>

        {documents.length === 0 ? (
          <p className="empty-list">No documents uploaded this session.</p>
        ) : (
          <ul className="doc-list">
            {documents.map((doc) => {
              const isActive = !searchAll && doc.doc_id === docId
              return (
                <li key={`${doc.doc_id}-${doc.filename}`}>
                  <button
                    type="button"
                    className={`doc-item${isActive ? ' doc-item--active' : ''}`}
                    onClick={() => {
                      onDocIdChange(doc.doc_id)
                      onSearchAllChange(false)
                    }}
                    title={`Select doc_id "${doc.doc_id}"`}
                  >
                    <span className="doc-item-name">{doc.filename}</span>
                    <span className="doc-item-meta">
                      <span>{doc.doc_id}</span>
                      <span>
                        {doc.chunks} {doc.chunks === 1 ? 'chunk' : 'chunks'}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </aside>
  )
}
