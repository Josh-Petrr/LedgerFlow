const assert = require('node:assert/strict');
const test = require('node:test');
const { runMatching, textSimilarity } = require('./matchingEngine');

function transaction(id, date, amount, description = 'Office supply') {
  return { _id: id, date, amount, description, reference: '', type: 'credit', counterparty: '' };
}

function invoice(id, date, amount, description = 'Office supply') {
  return { _id: id, date, amount, description, reference: '', direction: 'receivable', counterparty: '' };
}

test('auto-matches exact amounts with compatible direction and strong supporting evidence', () => {
  const result = runMatching(
    [transaction('t1', '2026-01-01', 100), transaction('t2', '2026-01-01', 99)],
    [invoice('i1', '2026-01-04', 100), invoice('i2', '2026-01-02', 99.01)],
  );
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].transaction._id, 't1');
  assert.deepEqual(result.unmatchedTransactionIds, ['t2']);
  assert.deepEqual(result.unmatchedInvoiceIds, ['i2']);
});

test('assigns High and auto-matches when exact amounts and descriptions support each other', () => {
  const result = runMatching(
    [transaction('t1', '2026-01-01', 100, 'Acme software subscription')],
    [invoice('i1', '2026-01-02', 100, 'Acme software subscription')],
  );
  assert.equal(result.matches[0].confidence, 'High');
  assert.equal(result.matches[0].descriptionSimilarity, 1);
});

test('keeps weakly supported exact amount candidates at Medium for manual review', () => {
  const result = runMatching(
    [transaction('t1', '2026-01-01', 100, 'Unrelated bank memo')],
    [invoice('i1', '2026-01-03', 100, 'Customer account')],
  );
  assert.equal(result.matches.length, 0);
  assert.equal(result.suggestions[0].candidates[0].confidence, 'Medium');
});

test('uses nearest date, then text similarity, then invoice id for deterministic ties', () => {
  const transactions = [transaction('t1', '2026-01-01', 100, 'Acme subscription')];
  const invoices = [
    invoice('i3', '2026-01-02', 100, 'Acme subscription'),
    invoice('i2', '2026-01-02', 100, 'Acme subscription'),
    invoice('i1', '2026-01-03', 100, 'Acme subscription'),
  ];

  assert.equal(runMatching(transactions, invoices).matches[0].invoice._id, 'i2');
  assert.equal(runMatching(transactions, invoices).matches[0].invoice._id, 'i2');
});

test('assigns an invoice once to the strongest candidate and leaves the other transaction open', () => {
  const result = runMatching(
    [transaction('t2', '2026-01-02', 100), transaction('t1', '2026-01-01', 100)],
    [invoice('i1', '2026-01-02', 100)],
  );
  assert.deepEqual(result.matches.map((match) => match.transaction._id), ['t2']);
  assert.deepEqual(result.unmatchedTransactionIds, ['t1']);
});

test('maximizes valid matches when one transaction can use an invoice another needs', () => {
  const t1 = transaction('t1', '2026-01-01', 100, 'Acme software subscription');
  t1.reference = 'REF-A';
  const t2 = transaction('t2', '2026-01-01', 100, 'zzzzzzzzzz');
  t2.reference = 'REF-A';
  const i1 = invoice('i1', '2026-01-02', 100, 'Unrelated customer payment');
  i1.reference = 'REF-A';
  const i2 = invoice('i2', '2026-01-02', 100, 'Acme software subscription');

  const result = runMatching([t1, t2], [i1, i2]);
  assert.deepEqual(result.matches.map(({ transaction: matchedTransaction, invoice: matchedInvoice }) => [
    matchedTransaction._id,
    matchedInvoice._id,
  ]).sort(), [['t1', 'i2'], ['t2', 'i1']]);
});

test('honors the exact three-day window and blocks direction conflicts', () => {
  const withinWindow = invoice('i1', '2026-01-04', 100, 'Acme software subscription');
  const beyondWindow = invoice('i2', '2026-01-05', 100, 'Acme software subscription');
  const transactionRecord = transaction('t1', '2026-01-01', 100, 'Acme software subscription');
  assert.equal(runMatching([transactionRecord], [withinWindow]).matches.length, 1);
  assert.equal(runMatching([transactionRecord], [beyondWindow]).matches.length, 0);

  withinWindow.direction = 'payable';
  transactionRecord.type = 'credit';
  const conflict = runMatching([transactionRecord], [withinWindow]);
  assert.equal(conflict.matches.length, 0);
  assert.equal(conflict.suggestions[0].candidates[0].confidence, 'Low');
});

test('matches a larger mixed debit and credit dataset once each and deterministically', () => {
  const transactions = Array.from({ length: 40 }, (_, index) => {
    const record = transaction(`t${String(index).padStart(2, '0')}`, '2026-01-01', index + 1, `Scenario ${index}`);
    record.reference = `REF-${index}`;
    record.type = index % 2 ? 'credit' : 'debit';
    return record;
  });
  const invoices = Array.from({ length: 40 }, (_, index) => {
    const record = invoice(`i${String(index).padStart(2, '0')}`, '2026-01-04', index + 1, `Scenario ${index}`);
    record.reference = `REF-${index}`;
    record.direction = index % 2 ? 'receivable' : 'payable';
    return record;
  });
  const first = runMatching(transactions, invoices);
  const second = runMatching(transactions, invoices);
  assert.equal(first.matches.length, 40);
  assert.equal(new Set(first.matches.map(({ transaction: matchedTransaction }) => matchedTransaction._id)).size, 40);
  assert.equal(new Set(first.matches.map(({ invoice: matchedInvoice }) => matchedInvoice._id)).size, 40);
  assert.deepEqual(
    first.matches.map(({ transaction: matchedTransaction, invoice: matchedInvoice }) => [matchedTransaction._id, matchedInvoice._id]),
    second.matches.map(({ transaction: matchedTransaction, invoice: matchedInvoice }) => [matchedTransaction._id, matchedInvoice._id]),
  );
});

test('matches the full amount, direction, reference, evidence, and date boundary matrix', () => {
  for (const transactionType of ['debit', 'credit']) {
    for (const invoiceDirection of ['payable', 'receivable', null]) {
      for (const exactAmount of [true, false]) {
        for (const exactReference of [true, false]) {
          for (const strongText of [true, false]) {
            for (const dayDifference of [0, 1, 3, 4]) {
              const transactionRecord = transaction('t', '2026-01-01', 100, strongText ? 'Acme service fee' : 'zzzzzzzz');
              transactionRecord.type = transactionType;
              transactionRecord.reference = 'REF-A';
              const invoiceRecord = invoice(
                'i',
                new Date(Date.UTC(2026, 0, 1 + dayDifference)).toISOString(),
                exactAmount ? 100 : 101,
                strongText ? 'Acme service fee' : 'qqqqqqqq',
              );
              invoiceRecord.reference = exactReference ? 'REF-A' : 'REF-B';
              invoiceRecord.direction = invoiceDirection;
              const directionCompatible = invoiceDirection === (transactionType === 'debit' ? 'payable' : 'receivable');
              const shouldAutoMatch = dayDifference <= 3 && exactAmount && directionCompatible && (exactReference || strongText);
              const result = runMatching([transactionRecord], [invoiceRecord]);
              assert.equal(
                result.matches.length,
                shouldAutoMatch ? 1 : 0,
                JSON.stringify({ transactionType, invoiceDirection, exactAmount, exactReference, strongText, dayDifference }),
              );
            }
          }
        }
      }
    }
  }
});

test('text similarity is symmetric and handles empty text', () => {
  assert.equal(textSimilarity('same reference', 'same reference'), 1);
  assert.equal(textSimilarity('alpha beta', 'beta alpha'), textSimilarity('beta alpha', 'alpha beta'));
  assert.equal(textSimilarity('', 'something'), 0);
});
