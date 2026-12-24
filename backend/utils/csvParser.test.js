const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ExcelJS = require('exceljs');
const { parseCsv, parseDate, parseMappedFile } = require('./csvParser');
const { runMatching } = require('./matchingEngine');

test('parses transaction data and infers debit from a negative amount', () => {
  const rows = parseCsv(
    Buffer.from('Date,Description,Amount,Reference\n2026-01-02,Office supplies,-25.50,INV-1\n'),
    'transaction',
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].amount, 25.5);
  assert.equal(rows[0].type, 'debit');
  assert.equal(rows[0].reference, 'INV-1');
});

test('parses invoice-specific optional columns', () => {
  const rows = parseCsv(
    Buffer.from('date,description,amount,invoice number\n2026-01-03,Consulting,100,INV-2\n'),
    'invoice',
  );

  assert.equal(rows[0].invoiceNumber, 'INV-2');
  assert.equal(rows[0].amount, 100);
});

test('rejects CSVs missing required columns', () => {
  assert.throws(
    () => parseCsv(Buffer.from('date,description\n2026-01-02,Item\n'), 'invoice'),
    /Missing required CSV columns: amount/,
  );
});

test('rejects invalid rows with row numbers before returning data', () => {
  assert.throws(
    () => parseCsv(Buffer.from('date,description,amount\nnot-a-date, ,nope\n'), 'invoice'),
    (error) => {
      assert.equal(error.statusCode, 400);
      assert.deepEqual(error.details, [
        'Row 2: date must be a valid date',
        'Row 2: description is required',
        'Row 2: amount must be a valid number',
      ]);
      return true;
    },
  );
});

test('rejects malformed CSV column counts', () => {
  assert.throws(
    () => parseCsv(Buffer.from('date,description,amount\n2026-01-02,Item,2,extra\n'), 'invoice'),
    /Invalid CSV format/,
  );
});

test('parses signed amounts, parentheses, grouping separators, and direction codes', async () => {
  const csv = Buffer.from(
    'posted,details,value,dr_cr\n2026-01-01,Debit row,"(1,234.50)",DR\n2026-01-02,Credit row,"1,234.50",CR\n',
  );
  const rows = await parseMappedFile(csv, 'scenario.csv', 'transaction', {
    date: 'posted', description: 'details', amount: 'value', transactionDirection: 'dr_cr',
  });
  assert.deepEqual(rows.map(({ amount, type }) => ({ amount, type })), [
    { amount: 1234.5, type: 'debit' },
    { amount: 1234.5, type: 'credit' },
  ]);
});

test('rejects malformed split debit or credit values instead of silently dropping them', async () => {
  const csv = Buffer.from('date,description,debit,credit\n2026-01-01,Office,not-money,25.00\n');
  await assert.rejects(
    parseMappedFile(csv, 'split.csv', 'transaction', {
      date: 'date', description: 'description', debit: 'debit', credit: 'credit',
    }),
    (error) => {
      assert.equal(error.statusCode, 400);
      assert.ok(error.details.some((item) => item.field === 'debit'));
      return true;
    },
  );
});

test('accepts blank or zero on one side of split amounts but requires exactly one non-zero side', async () => {
  const csv = Buffer.from('date,description,debit,credit\n2026-01-01,Debit,25.00,0\n2026-01-02,Credit,,30.00\n');
  const rows = await parseMappedFile(csv, 'split.csv', 'transaction', {
    date: 'date', description: 'description', debit: 'debit', credit: 'credit',
  });
  assert.deepEqual(rows.map(({ amount, type }) => ({ amount, type })), [
    { amount: 25, type: 'debit' },
    { amount: 30, type: 'credit' },
  ]);
});

test('rejects ambiguous dates, zero amounts, and malformed direction codes with row details', async () => {
  const csv = Buffer.from('date,description,amount,dr_cr\n01/02/2026,Ambiguous,10,DR\n2026-01-03,Zero,0,CR\n2026-01-04,Bad direction,20,OUT\n');
  await assert.rejects(
    parseMappedFile(csv, 'edge-cases.csv', 'transaction', {
      date: 'date', description: 'description', amount: 'amount', transactionDirection: 'dr_cr',
    }),
    (error) => {
      assert.equal(error.dateFormatRequired, true);
      assert.ok(error.details.some((item) => item.row === 2 && item.field === 'date'));
      assert.ok(error.details.some((item) => item.row === 3 && item.field === 'amount'));
      assert.ok(error.details.some((item) => item.row === 4 && item.field === 'transactionDirection'));
      return true;
    },
  );
});

test('imports the larger valid bank and invoice scenario fixtures without changing totals', async () => {
  const fixtureDirectory = path.join(__dirname, '..', 'test-fixtures');
  const bank = parseCsv(readFileSync(path.join(fixtureDirectory, 'bank-statement-scenarios.csv')), 'transaction');
  const invoices = parseCsv(readFileSync(path.join(fixtureDirectory, 'invoice-payment-scenarios.csv')), 'invoice');
  assert.equal(bank.length, 10);
  assert.equal(invoices.length, 10);
  assert.equal(bank.reduce((sum, row) => sum + row.amount, 0), 1013509.73);
  assert.equal(invoices.reduce((sum, row) => sum + row.amount, 0), 1013509.73);
  assert.equal(bank.filter((row) => row.type === 'debit').length, 5);
  assert.equal(bank.filter((row) => row.type === 'credit').length, 5);
  const result = runMatching(
    bank.map((row, index) => ({ ...row, _id: `bank-${index}` })),
    invoices.map((row, index) => ({ ...row, _id: `invoice-${index}` })),
  );
  assert.equal(result.matches.length, 10);
});

test('rejects malformed thousands grouping instead of changing the amount', () => {
  assert.throws(
    () => parseCsv(readFileSync(path.join(__dirname, '..', 'test-fixtures', 'invalid-import-scenarios.csv')), 'invoice'),
    (error) => error.statusCode === 400 && error.details.some((detail) => detail.includes('Row 5: amount')),
  );
});

test('handles date formats, leap days, impossible dates, and ambiguous numeric dates', () => {
  assert.equal(parseDate('2024-02-29').toISOString(), '2024-02-29T00:00:00.000Z');
  assert.equal(parseDate('2023-02-29'), null);
  assert.equal(parseDate('31/01/2026').toISOString(), '2026-01-31T00:00:00.000Z');
  assert.equal(parseDate('01/02/2026'), 'ambiguous');
  assert.equal(parseDate('01/02/2026', 'DD/MM/YYYY').toISOString(), '2026-02-01T00:00:00.000Z');
  assert.equal(parseDate('01/02/2026', 'MM/DD/YYYY').toISOString(), '2026-01-02T00:00:00.000Z');
  assert.equal(parseDate('13/02/2026', 'MM/DD/YYYY'), null);
});

test('accepts common fractional amount notation and rejects unsupported grouping', async () => {
  const csv = Buffer.from('date,description,amount\n2026-01-01,Small,.50\n2026-01-02,Grouped,"1,234,567.89"\n');
  const rows = await parseMappedFile(csv, 'amounts.csv', 'invoice', {
    date: 'date', description: 'description', amount: 'amount',
  });
  assert.deepEqual(rows.map((row) => row.amount), [0.5, 1234567.89]);
});

test('imports XLSX date cells and formula results from the first worksheet', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Statement');
  worksheet.addRow(['Posting date', 'Memo', 'Amount']);
  worksheet.addRow([new Date('2026-05-14T00:00:00.000Z'), 'Office supplies', -42.75]);
  worksheet.getCell('C2').value = { formula: '-40-2.75', result: -42.75 };
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const rows = await parseMappedFile(buffer, 'statement.xlsx', 'transaction', {
    date: 'Posting date', description: 'Memo', amount: 'Amount',
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].date.toISOString(), '2026-05-14T00:00:00.000Z');
  assert.equal(rows[0].amount, 42.75);
  assert.equal(rows[0].type, 'debit');
});
