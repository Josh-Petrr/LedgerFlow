const EXPORT_HEADERS = [
  'transaction_date',
  'transaction_description',
  'transaction_reference',
  'transaction_type',
  'amount',
  'invoice_date',
  'invoice_description',
  'invoice_reference',
  'invoice_number',
  'confidence',
  'match_type',
  'match_notes',
  'matched_at',
];

function safeCell(value) {
  let text = value == null ? '' : value instanceof Date ? value.toISOString() : String(value);
  if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function matchesToCsv(matches) {
  const rows = matches.map((match) => [
    match.transaction?.date,
    match.transaction?.description,
    match.transaction?.reference,
    match.transaction?.type,
    match.transaction?.amount,
    match.invoice?.date,
    match.invoice?.description,
    match.invoice?.reference,
    match.invoice?.invoiceNumber,
    match.confidence,
    match.matchType,
    match.notes,
    match.createdAt,
  ]);
  return [EXPORT_HEADERS, ...rows].map((row) => row.map(safeCell).join(',')).join('\r\n') + '\r\n';
}

module.exports = { matchesToCsv, safeCell };
