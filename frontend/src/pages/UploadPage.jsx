import { useEffect, useMemo, useState } from 'react'
import { toast } from 'react-hot-toast'
import api, { getErrorMessage } from '../services/api'
import RunMatchesButton from '../components/RunMatchesButton'
import { useUploadDraft } from '../context/UploadDraftContext'

const DATE_FORMATS = ['YYYY-MM-DD', 'DD-MM-YYYY', 'MM-DD-YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY']
const BANK_FIELDS = [
  ['date', 'Date'],
  ['description', 'Description / remarks'],
  ['amount', 'Signed amount (optional when using debit/credit)'],
  ['debit', 'Debit amount'],
  ['credit', 'Credit amount'],
  ['transactionDirection', 'Debit / credit code (DR / CR)'],
  ['reference', 'Reference'],
  ['counterparty', 'Counterparty'],
]
const INVOICE_FIELDS = [
  ['date', 'Invoice / payment date'],
  ['description', 'Description'],
  ['amount', 'Amount'],
  ['invoiceNumber', 'Invoice number'],
  ['reference', 'Reference'],
  ['counterparty', 'Counterparty'],
  ['direction', 'Payment direction (receivable / payable)'],
]

function initialMapping(headers, kind) {
  const canonical = headers.map((header) => [header.trim().toLowerCase().replace(/[\s-]+/g, '_'), header])
  const choose = (...names) => names.map((name) => canonical.find(([key]) => key === name)?.[1]).find(Boolean) || ''
  if (kind === 'transaction') {
    return {
      date: choose('date', 'transaction_date', 'posting_date', 'value_date'),
      description: choose('description', 'details', 'narration', 'remarks', 'memo'),
      amount: choose('amount', 'transaction_amount'),
      debit: choose('debit', 'debit_amount', 'withdrawal'),
      credit: choose('credit', 'credit_amount', 'deposit'),
      transactionDirection: choose('dr_cr', 'transaction_type', 'debit_credit'),
      reference: choose('reference', 'reference_number', 'ref'),
      counterparty: choose('counterparty', 'party', 'vendor', 'customer', 'name'),
    }
  }
  return {
    date: choose('date', 'invoice_date', 'payment_date'),
    description: choose('description', 'details', 'narration', 'remarks', 'memo'),
    amount: choose('amount', 'invoice_amount', 'total'),
    invoiceNumber: choose('invoice_number', 'invoice_no', 'invoice'),
    reference: choose('reference', 'reference_number', 'ref'),
    counterparty: choose('counterparty', 'party', 'vendor', 'customer', 'name'),
    direction: choose('direction', 'invoice_direction', 'payment_direction'),
  }
}

function fileForm(file, mapping, dateFormat) {
  const form = new FormData()
  form.append('file', file)
  if (mapping) form.append('mapping', JSON.stringify(mapping))
  if (dateFormat) form.append('dateFormat', dateFormat)
  return form
}

function ImportWizard({ title, description, kind }) {
  const [draft, setDraft] = useUploadDraft(kind)
  const { file, preview, mapping, selectedTemplateId, templateName, dateFormat, errors, duplicateWarnings, dateFormatRequired, validated } = draft
  const [templates, setTemplates] = useState([])
  const [busy, setBusy] = useState('')
  const fields = kind === 'transaction' ? BANK_FIELDS : INVOICE_FIELDS
  const routeKind = kind === 'transaction' ? 'bank-statement' : 'invoices'
  const requiredFields = useMemo(
    () => kind === 'transaction' ? ['date', 'description'] : ['date', 'description', 'amount'],
    [kind],
  )

  useEffect(() => {
    api.get(`/upload/templates?kind=${kind}`)
      .then(({ data }) => setTemplates(data.templates))
      .catch((error) => toast.error(getErrorMessage(error)))
  }, [kind])

  async function selectFile(event) {
    const selected = event.target.files?.[0]
    if (!selected) return
    if (!/\.(csv|xlsx)$/i.test(selected.name)) {
      toast.error('Choose a CSV or XLSX file')
      event.target.value = ''
      return
    }
    if (selected.size > 5 * 1024 * 1024) {
      toast.error('Files must be 5 MB or smaller')
      event.target.value = ''
      return
    }

    setDraft({ file: selected, preview: null, mapping: {}, selectedTemplateId: '', errors: [], duplicateWarnings: [], validated: false, dateFormat: '', dateFormatRequired: false })
    setBusy('preview')
    try {
      const { data } = await api.post(`/upload/preview/${routeKind}`, fileForm(selected))
      setDraft({ preview: data, mapping: initialMapping(data.headers, kind) })
    } catch (error) {
      toast.error(getErrorMessage(error))
      setDraft({ file: null, preview: null })
      event.target.value = ''
    } finally {
      setBusy('')
    }
  }

  function removeFile() {
    if (busy) return
    setDraft({ file: null, preview: null, mapping: {}, selectedTemplateId: '', errors: [], duplicateWarnings: [], validated: false, dateFormat: '', dateFormatRequired: false })
    const input = document.getElementById(`file-${kind}`)
    if (input) input.value = ''
  }

  function changeMapping(field, value) {
    setDraft((current) => {
      const next = { ...current.mapping, [field]: value }
      if (kind === 'transaction' && value && field === 'amount') {
        next.debit = ''
        next.credit = ''
      } else if (kind === 'transaction' && value && ['debit', 'credit'].includes(field)) {
        next.amount = ''
        next.transactionDirection = ''
      } else if (kind === 'transaction' && value && field === 'transactionDirection') {
        next.debit = ''
        next.credit = ''
      }
      return { mapping: next, selectedTemplateId: '', validated: false, errors: [], duplicateWarnings: [] }
    })
  }

  function applyTemplate(templateId) {
    const template = templates.find((item) => item._id === templateId)
    if (!template) return
    setDraft({ mapping: template.mapping, dateFormat: template.dateFormat || '', selectedTemplateId: templateId, validated: false, errors: [], duplicateWarnings: [], dateFormatRequired: false })
  }

  async function validate() {
    if (!file) return
    setBusy('validate')
    setDraft({ errors: [], validated: false, duplicateWarnings: [] })
    try {
      const { data } = await api.post(`/upload/validate/${routeKind}`, fileForm(file, mapping, dateFormat))
      setDraft({ validated: data.valid, dateFormatRequired: false, errors: data.errors || [], duplicateWarnings: data.duplicateWarnings || [] })
      if (data.valid) toast.success(`${data.rowCount} rows are valid`)
    } catch (error) {
      const response = error.response?.data
      setDraft({ errors: response?.errors || [{ row: 0, field: 'file', message: getErrorMessage(error) }], duplicateWarnings: [], dateFormatRequired: Boolean(response?.dateFormatRequired) })
    } finally {
      setBusy('')
    }
  }

  async function confirmImport() {
    if (!file || !validated) return
    setBusy('confirm')
    try {
      const { data } = await api.post(`/upload/confirm/${routeKind}`, fileForm(file, mapping, dateFormat))
      if (data.duplicateWarnings?.length) {
        toast(`${data.count} rows imported; ${data.duplicateWarnings.length} duplicate row warning(s)`, { icon: '⚠️' })
      } else {
        toast.success(`${data.count} rows imported successfully`)
      }
      setDraft({ file: null, preview: null, mapping: {}, selectedTemplateId: '', validated: false, errors: [], duplicateWarnings: [], dateFormat: '', dateFormatRequired: false })
      const input = document.getElementById(`file-${kind}`)
      if (input) input.value = ''
    } catch (error) {
      const response = error.response?.data
      setDraft({ validated: false, errors: response?.errors || [{ row: 0, field: 'file', message: getErrorMessage(error) }], duplicateWarnings: [], dateFormatRequired: Boolean(response?.dateFormatRequired) })
    } finally {
      setBusy('')
    }
  }

  async function saveTemplate() {
    if (!templateName.trim()) {
      toast.error('Enter a name for this mapping template')
      return
    }
    setBusy('template')
    try {
      const { data } = await api.post('/upload/templates', {
        name: templateName.trim(),
        kind,
        mapping,
        dateFormat,
      })
      setTemplates((current) => [...current, data.template].sort((a, b) => a.name.localeCompare(b.name)))
      setDraft({ templateName: '' })
      toast.success('Mapping template saved')
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setBusy('')
    }
  }

  const signedAmountSelected = kind === 'transaction' && Boolean(mapping.amount)
  const directionMissing = kind === 'invoice' && !mapping.direction

  return <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div>
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
    </div>
    <label htmlFor={`file-${kind}`} className="mt-5 flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center transition hover:border-indigo-400 hover:bg-indigo-50/40">
      <span className="mb-3 grid size-11 place-items-center rounded-full bg-indigo-100 text-xl text-indigo-700">⇧</span>
      <span className="text-sm font-semibold text-slate-800">{file ? file.name : 'Choose a CSV or Excel file'}</span>
      <span className="mt-1 text-xs text-slate-500">CSV or XLSX · up to 5 MB</span>
      <input id={`file-${kind}`} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" disabled={Boolean(busy)} onChange={selectFile} />
    </label>
    {file && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600"><span className="truncate">Selected: {file.name}</span><button type="button" disabled={Boolean(busy)} onClick={removeFile} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50">Remove file</button></div>}

    {busy === 'preview' && <p className="mt-4 text-sm text-slate-500">Reading file preview…</p>}
    {preview && <div className="mt-5 space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div><h3 className="text-sm font-semibold">Map columns</h3><p className="mt-1 text-xs text-slate-500">{preview.rowCount} data rows · showing up to {preview.sampleRows.length} sample rows</p></div>
        <label className="text-xs font-semibold text-slate-600">Reuse saved mapping
          <select value={selectedTemplateId} onChange={(event) => event.target.value ? applyTemplate(event.target.value) : setDraft({ selectedTemplateId: '' })} className="mt-1 block min-w-52 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
            <option value="">Choose a template…</option>
            {templates.map((template) => <option key={template._id} value={template._id}>{template.name}</option>)}
          </select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(([field, label]) => {
          const optional = !requiredFields.includes(field) && !(kind === 'transaction' && ['amount', 'debit', 'credit'].includes(field))
          const splitAmountSelected = kind === 'transaction' && Boolean(mapping.debit || mapping.credit)
          const disabled = kind === 'transaction' && ((field === 'amount' && splitAmountSelected) || (['debit', 'credit', 'transactionDirection'].includes(field) && signedAmountSelected && field !== 'transactionDirection') || (field === 'transactionDirection' && splitAmountSelected))
          return <label key={field} className="text-xs font-semibold text-slate-600">{label}{optional ? ' · optional' : ''}
            <select disabled={disabled} value={mapping[field] || ''} onChange={(event) => changeMapping(field, event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal disabled:bg-slate-100">
              <option value="">Do not map</option>
              {preview.headers.map((header) => <option key={header} value={header}>{header}</option>)}
            </select>
          </label>
        })}
      </div>
      {kind === 'transaction' && <p className="rounded-lg bg-indigo-50 p-3 text-xs text-indigo-800">Choose a signed amount column, or map both debit and credit columns. If amounts are positive for both directions, also map a DR/CR code column. For separate debit and credit columns, each row must contain exactly one non-zero amount.</p>}
      {directionMissing && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">No direction column is mapped. These invoices can be imported, but won’t be auto-matched until direction is available; review them manually.</p>}

      <div>
        <h4 className="mb-2 text-xs font-semibold text-slate-600">Sample rows</h4>
        {preview.sampleRows.length ? <div className="overflow-x-auto rounded-lg border border-slate-200"><table className="w-full min-w-max text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{preview.headers.map((header) => <th key={header} className="px-3 py-2 font-semibold">{header}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{preview.sampleRows.map((row, index) => <tr key={index}>{preview.headers.map((header) => <td key={header} className="max-w-40 truncate px-3 py-2 text-slate-600">{String(row[header] ?? '')}</td>)}</tr>)}</tbody></table></div> : <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Headers found, but there are no data rows.</p>}
      </div>

      {dateFormatRequired && <label className="block rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">The file contains ambiguous dates. Choose how numeric dates are written.
        <select value={dateFormat} onChange={(event) => setDraft({ dateFormat: event.target.value, validated: false, errors: [], duplicateWarnings: [] })} className="mt-2 block w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-normal text-slate-800">
          <option value="">Choose date format…</option>
          {DATE_FORMATS.map((format) => <option key={format} value={format}>{format}</option>)}
        </select>
      </label>}

      {errors.length > 0 && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3">
        <p className="text-sm font-semibold text-rose-800">Fix these import issues before confirming</p>
        <ul className="mt-2 space-y-1 text-xs text-rose-700">{errors.map((error, index) => <li key={`${error.row}-${error.field}-${index}`}>{error.row ? `Row ${error.row}: ` : ''}{error.message}</li>)}</ul>
      </div>}
      {duplicateWarnings.length > 0 && <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">
        <p className="text-sm font-semibold">Possible duplicate rows detected</p>
        <p className="mt-1 text-xs">These rows match existing records or repeat within this file. They will still be imported if you confirm.</p>
        <ul className="mt-2 space-y-1 text-xs">{duplicateWarnings.map((warning) => <li key={`${warning.row}-${warning.occurrence}`}>Row {warning.row}: {warning.reason}</li>)}</ul>
      </div>}

      <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row">
        <button type="button" disabled={busy !== ''} onClick={validate} className="rounded-lg border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-60">{busy === 'validate' ? 'Validating…' : 'Validate rows'}</button>
        <button type="button" disabled={busy !== '' || !validated} onClick={confirmImport} className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">{busy === 'confirm' ? 'Importing…' : 'Confirm and import'}</button>
        <div className="flex flex-1 gap-2">
          <input value={templateName} onChange={(event) => setDraft({ templateName: event.target.value })} maxLength={100} placeholder="Template name" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <button type="button" disabled={busy !== ''} onClick={saveTemplate} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">{busy === 'template' ? 'Saving…' : 'Save mapping'}</button>
        </div>
      </div>
    </div>}
  </section>
}

export default function UploadPage() {
  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><h1 className="text-2xl font-semibold tracking-tight">Upload data</h1><p className="mt-1 text-sm text-slate-500">Map and validate statement or invoice exports before importing.</p></div>
      <RunMatchesButton className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60" />
    </div>
    <div className="grid gap-5 xl:grid-cols-2">
      <ImportWizard title="Bank statement" description="Import statement rows using a signed amount or separate debit and credit columns." kind="transaction" />
      <ImportWizard title="Invoices and payments" description="Map your invoice data, including receivable or payable direction." kind="invoice" />
    </div>
    <div className="rounded-xl border border-slate-200 bg-slate-100 p-5 opacity-75"><p className="text-sm font-semibold text-slate-600">Image or PDF upload</p><p className="mt-1 text-xs text-slate-500">Document processing will be available in a future release.</p></div>
  </div>
}
