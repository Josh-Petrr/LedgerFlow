import { createContext, useCallback, useContext, useMemo, useState } from 'react'

const UploadDraftContext = createContext(null)

function emptyDraft() {
  return {
    file: null,
    preview: null,
    mapping: {},
    selectedTemplateId: '',
    templateName: '',
    dateFormat: '',
    errors: [],
    duplicateWarnings: [],
    dateFormatRequired: false,
    validated: false,
  }
}

export function UploadDraftProvider({ children }) {
  const [drafts, setDrafts] = useState({})
  const updateDraft = useCallback((kind, update) => {
    setDrafts((current) => {
      const draft = current[kind] || emptyDraft()
      const changes = typeof update === 'function' ? update(draft) : update
      return { ...current, [kind]: { ...draft, ...changes } }
    })
  }, [])
  const value = useMemo(() => ({ drafts, updateDraft }), [drafts, updateDraft])

  return <UploadDraftContext.Provider value={value}>{children}</UploadDraftContext.Provider>
}

// eslint-disable-next-line react/only-export-components -- the hook must share this context module with its provider.
export function useUploadDraft(kind) {
  const context = useContext(UploadDraftContext)
  if (!context) throw new Error('useUploadDraft must be used inside UploadDraftProvider')
  return [context.drafts[kind] || emptyDraft(), (update) => context.updateDraft(kind, update)]
}
