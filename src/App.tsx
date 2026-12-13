import { useState } from 'react'
import './App.css'
import { ChatPanel } from './components/ChatPanel'
import { DocumentPanel } from './components/DocumentPanel'
import type { UploadResult } from './types'

export function App() {
  const [docId, setDocId] = useState('test1')
  const [searchAll, setSearchAll] = useState(false)
  const [topK, setTopK] = useState(4)
  const [documents, setDocuments] = useState<UploadResult[]>([])

  function handleDocumentUploaded(result: UploadResult) {
    setDocuments((prev) => {
      const filtered = prev.filter(
        (doc) => !(doc.doc_id === result.doc_id && doc.filename === result.filename),
      )
      return [result, ...filtered]
    })
  }

  return (
    <div className="app-shell">
      <DocumentPanel
        docId={docId}
        onDocIdChange={setDocId}
        searchAll={searchAll}
        onSearchAllChange={setSearchAll}
        topK={topK}
        onTopKChange={setTopK}
        documents={documents}
        onDocumentUploaded={handleDocumentUploaded}
      />
      <ChatPanel docId={docId} searchAll={searchAll} topK={topK} />
    </div>
  )
}

export default App
