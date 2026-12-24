import { useState } from 'react'
import { toast } from 'react-hot-toast'
import api, { getErrorMessage } from '../services/api'

export default function RunMatchesButton({ onComplete, className = '' }) {
  const [busy, setBusy] = useState(false)

  async function runMatches() {
    setBusy(true)
    try {
      const { data } = await api.post('/match/run')
      toast.success(
        `Matching complete: ${data.matchedCount} matched, ${data.unmatchedTransactionCount} bank transactions and ${data.unmatchedInvoiceCount} invoices unmatched`,
        { duration: 6000 },
      )
      onComplete?.()
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      onClick={runMatches}
      disabled={busy}
      className={className}
    >
      {busy ? 'Matching…' : 'Run matches'}
    </button>
  )
}
