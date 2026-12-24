const assert = require('node:assert/strict');
const test = require('node:test');
const { matchesToCsv, safeCell } = require('./csvExport');

test('safeCell quotes delimiters and embedded quotes', () => {
  assert.equal(safeCell('Acme, "monthly" service'), '"Acme, ""monthly"" service"');
});

test('safeCell neutralizes spreadsheet formulas after leading whitespace', () => {
  assert.equal(safeCell('  =HYPERLINK("https://example.test")'), '"\'  =HYPERLINK(""https://example.test"")"');
  assert.equal(safeCell('-120.50'), '"\'-120.50"');
});

test('matchesToCsv exports match and source details with CRLF rows', () => {
  const csv = matchesToCsv([{
    transaction: { date: new Date('2026-01-01'), description: 'Bank, transfer', reference: 'R-1', type: 'debit', amount: 25 },
    invoice: { date: new Date('2026-01-02'), description: 'Service', reference: 'R-1', invoiceNumber: 'I-1' },
    confidence: 'High',
    matchType: 'auto',
    notes: 'Matched',
    createdAt: new Date('2026-01-02T10:00:00.000Z'),
  }]);

  assert.match(csv, /^"transaction_date","transaction_description"/);
  assert.match(csv, /"2026-01-01T00:00:00\.000Z","Bank, transfer"/);
  assert.match(csv, /"High","auto","Matched"/);
  assert.ok(csv.endsWith('\r\n'));
});
