const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const ActivityLog = require('../models/ActivityLog');
const Company = require('../models/Company');
const Invoice = require('../models/Invoice');
const Match = require('../models/Match');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const { app } = require('../server');

test('CSV upload routes persist company-scoped rows and audit logs in MongoDB', async (t) => {
  if (!process.env.MONGO_URI || process.env.MONGO_URI.startsWith('replace_with_')) {
    t.skip('MONGO_URI is not configured');
    return;
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.startsWith('replace_with_')) {
    t.skip('JWT_SECRET is not configured');
    return;
  }

  const runId = randomUUID();
  let company;
  let user;
  let server;

  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
    const userId = new mongoose.Types.ObjectId();
    company = await Company.create({
      name: `Upload integration ${runId}`,
      currency: 'USD',
      createdBy: userId,
    });
    user = await User.create({
      _id: userId,
      name: 'Upload Integration',
      email: `upload-${runId}@example.test`,
      password: `Test-${runId}-Password`,
      role: 'admin',
      company: company._id,
    });

    const token = jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, {
      expiresIn: '5m',
    });
    server = app.listen(0);
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    const apiUrl = `http://127.0.0.1:${address.port}/api`;
    const baseUrl = `${apiUrl}/upload`;
    const authHeaders = { Authorization: `Bearer ${token}` };

    const unauthenticated = await fetch(`${baseUrl}/bank-statement`, {
      method: 'POST',
      body: createUpload('statement.csv', 'date,description,amount\n2026-03-01,Unauthenticated,3\n'),
    });
    assert.equal(unauthenticated.status, 401);

    const bankResponse = await fetch(`${baseUrl}/bank-statement`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: createUpload(
        'statement.csv',
        `date,description,amount,reference\n2026-03-01,Integration bank ${runId},-12.50,bank-${runId}\n`,
      ),
    });
    await assertSuccessfulUpload(bankResponse);
    const bankResult = await bankResponse.json();
    assert.equal(bankResult.count, 1);
    const transaction = await Transaction.findOne({ company: company._id }).lean();
    assert.ok(transaction);
    assert.equal(transaction.amount, 12.5);
    assert.equal(transaction.type, 'debit');
    assert.equal(transaction.uploadedBy.toString(), user._id.toString());

    const invoiceResponse = await fetch(`${baseUrl}/invoices`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: createUpload(
        'invoices.csv',
        `date,description,amount,invoice_number,reference,direction\n2026-03-02,Integration invoice ${runId},12.50,inv-${runId},invoice-${runId},payable\n`,
      ),
    });
    await assertSuccessfulUpload(invoiceResponse);
    const invoiceResult = await invoiceResponse.json();
    assert.equal(invoiceResult.count, 1);
    const invoice = await Invoice.findOne({ company: company._id }).lean();
    assert.ok(invoice);
    assert.equal(invoice.invoiceNumber, `inv-${runId}`);
    assert.equal(invoice.uploadedBy.toString(), user._id.toString());

    const matchResponse = await fetch(`${apiUrl}/match/run`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(matchResponse.status, 200);
    const matchResult = await matchResponse.json();
    assert.equal(matchResult.matchedCount, 1);
    assert.equal(matchResult.matches[0].transaction.toString(), transaction._id.toString());
    assert.equal(matchResult.matches[0].invoice.toString(), invoice._id.toString());

    const exportResponse = await fetch(`${apiUrl}/match/export`, { headers: authHeaders });
    assert.equal(exportResponse.status, 200);
    const exportCsv = await exportResponse.text();
    assert.match(exportCsv, new RegExp(`Integration bank ${runId}`));
    assert.match(exportCsv, new RegExp(`inv-${runId}`));

    const logs = await ActivityLog.find({ company: company._id }).lean();
    assert.equal(logs.length, 3);
    assert.deepEqual(
      logs.map((log) => log.action).sort(),
      ['matching_run', 'uploaded_bank_statement', 'uploaded_invoices'],
    );
    assert.ok(logs.every((log) => log.user.toString() === user._id.toString()));
  } finally {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
    if (company) {
      await Promise.all([
        Transaction.deleteMany({ company: company._id }),
        Invoice.deleteMany({ company: company._id }),
        Match.deleteMany({ company: company._id }),
        ActivityLog.deleteMany({ company: company._id }),
      ]);
    }
    if (user) await User.deleteOne({ _id: user._id });
    if (company) await Company.deleteOne({ _id: company._id });
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }
});

test('dummy bank and invoice scenarios run through the full upload, matching, dashboard, and export API flow', async (t) => {
  if (!process.env.MONGO_URI || process.env.MONGO_URI.startsWith('replace_with_')) {
    t.skip('MONGO_URI is not configured');
    return;
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.startsWith('replace_with_')) {
    t.skip('JWT_SECRET is not configured');
    return;
  }

  const runId = randomUUID();
  const fixtureDirectory = path.join(__dirname, '..', 'test-fixtures');
  const bankCsv = readFileSync(path.join(fixtureDirectory, 'bank-statement-scenarios.csv'));
  const invoiceCsv = readFileSync(path.join(fixtureDirectory, 'invoice-payment-scenarios.csv'));
  const invalidCsv = readFileSync(path.join(fixtureDirectory, 'invalid-import-scenarios.csv'));
  const bankMapping = {
    date: 'Date', description: 'Description', amount: 'Amount', reference: 'Reference', counterparty: 'Counterparty',
  };
  const invoiceMapping = {
    date: 'Date', description: 'Description', amount: 'Amount', reference: 'Reference',
    invoiceNumber: 'Invoice Number', counterparty: 'Counterparty', direction: 'Direction',
  };
  let company;
  let user;
  let server;

  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
    const userId = new mongoose.Types.ObjectId();
    company = await Company.create({
      name: `Dummy scenario integration ${runId}`,
      currency: 'USD',
      createdBy: userId,
    });
    user = await User.create({
      _id: userId,
      name: 'Dummy Scenario Integration',
      email: `dummy-scenarios-${runId}@example.test`,
      password: `Test-${runId}-Password`,
      role: 'admin',
      company: company._id,
    });

    const token = jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: '5m' });
    const headers = { Authorization: `Bearer ${token}` };
    server = app.listen(0);
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const apiUrl = `http://127.0.0.1:${server.address().port}/api`;

    const previewResponse = await fetch(`${apiUrl}/upload/preview/bank-statement`, {
      method: 'POST', headers,
      body: createUpload('bank-statement-scenarios.csv', bankCsv),
    });
    assert.equal(previewResponse.status, 200);
    const preview = await previewResponse.json();
    assert.equal(preview.rowCount, 10);
    assert.equal(preview.sampleRows.length, 5);

    const invalidResponse = await fetch(`${apiUrl}/upload/validate/bank-statement`, {
      method: 'POST', headers,
      body: createMappedUpload('invalid-import-scenarios.csv', invalidCsv, bankMapping),
    });
    assert.equal(invalidResponse.status, 400);
    assert.equal((await Transaction.countDocuments({ company: company._id })), 0);

    const bankValidation = await fetch(`${apiUrl}/upload/validate/bank-statement`, {
      method: 'POST', headers,
      body: createMappedUpload('bank-statement-scenarios.csv', bankCsv, bankMapping),
    });
    assert.equal(bankValidation.status, 200);
    assert.equal((await bankValidation.json()).rowCount, 10);

    const invoiceValidation = await fetch(`${apiUrl}/upload/validate/invoices`, {
      method: 'POST', headers,
      body: createMappedUpload('invoice-payment-scenarios.csv', invoiceCsv, invoiceMapping),
    });
    assert.equal(invoiceValidation.status, 200);
    assert.equal((await invoiceValidation.json()).rowCount, 10);

    const templateResponse = await fetch(`${apiUrl}/upload/templates`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `Bank mapping ${runId}`, kind: 'transaction', mapping: bankMapping }),
    });
    assert.equal(templateResponse.status, 201);
    const templateList = await fetch(`${apiUrl}/upload/templates?kind=transaction`, { headers });
    assert.equal(templateList.status, 200);
    assert.equal((await templateList.json()).count, 1);

    const bankImport = await fetch(`${apiUrl}/upload/confirm/bank-statement`, {
      method: 'POST', headers,
      body: createMappedUpload('bank-statement-scenarios.csv', bankCsv, bankMapping),
    });
    assert.equal(bankImport.status, 201);
    assert.equal((await bankImport.json()).count, 10);

    const invoiceImport = await fetch(`${apiUrl}/upload/confirm/invoices`, {
      method: 'POST', headers,
      body: createMappedUpload('invoice-payment-scenarios.csv', invoiceCsv, invoiceMapping),
    });
    assert.equal(invoiceImport.status, 201);
    assert.equal((await invoiceImport.json()).count, 10);

    const duplicateImport = await fetch(`${apiUrl}/upload/confirm/bank-statement`, {
      method: 'POST', headers,
      body: createMappedUpload('bank-statement-scenarios.csv', bankCsv, bankMapping),
    });
    assert.equal(duplicateImport.status, 201);
    assert.equal((await duplicateImport.json()).duplicateWarnings.length, 10);

    const matchResponse = await fetch(`${apiUrl}/match/run`, { method: 'POST', headers });
    assert.equal(matchResponse.status, 200);
    const matchResult = await matchResponse.json();
    assert.equal(matchResult.matchedCount, 10);
    assert.equal(matchResult.unmatchedTransactionCount, 10);
    assert.equal(matchResult.unmatchedInvoiceCount, 0);

    const statsResponse = await fetch(
      `${apiUrl}/dashboard/stats?startDate=2026-04-01&endDate=2026-04-30`,
      { headers },
    );
    assert.equal(statsResponse.status, 200);
    const stats = await statsResponse.json();
    assert.equal(stats.totalTransactions, 20);
    assert.equal(stats.autoMatchRate, 50);
    assert.equal(stats.openExceptions, 10);
    assert.equal(stats.periodTotals.creditAmount, 2024090.48);
    assert.equal(stats.periodTotals.debitAmount, 2928.98);
    assert.equal(stats.periodTotals.matchedAmount, 1013509.73);
    assert.equal(stats.periodTotals.unmatchedAmount, 1013509.73);

    const exceptionsResponse = await fetch(`${apiUrl}/exceptions?status=unmatched`, { headers });
    assert.equal(exceptionsResponse.status, 200);
    assert.equal((await exceptionsResponse.json()).count, 10);

    const exportResponse = await fetch(`${apiUrl}/match/export`, { headers });
    assert.equal(exportResponse.status, 200);
    assert.match(exportResponse.headers.get('content-type'), /text\/csv/);
    const exportCsv = await exportResponse.text();
    assert.equal(exportCsv.trim().split('\r\n').length, 11);
    assert.match(exportCsv, /ACM-100/);
    assert.match(exportCsv, /INV-010/);
    assert.ok((await ActivityLog.countDocuments({ company: company._id })) >= 4);
  } finally {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
    if (company) {
      await Promise.all([
        Transaction.deleteMany({ company: company._id }),
        Invoice.deleteMany({ company: company._id }),
        Match.deleteMany({ company: company._id }),
        ActivityLog.deleteMany({ company: company._id }),
      ]);
    }
    if (user) await User.deleteOne({ _id: user._id });
    if (company) await Company.deleteOne({ _id: company._id });
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }
});

function createUpload(filename, contents) {
  const form = new FormData();
  form.append('file', new Blob([contents], { type: 'text/csv' }), filename);
  return form;
}

function createMappedUpload(filename, contents, mapping) {
  const form = createUpload(filename, contents);
  form.append('mapping', JSON.stringify(mapping));
  return form;
}

async function assertSuccessfulUpload(response) {
  if (response.status !== 201) {
    assert.fail(`Expected successful upload; received ${response.status}: ${await response.text()}`);
  }
}
