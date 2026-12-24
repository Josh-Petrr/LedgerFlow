const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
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

test('matching API persists deterministic company-scoped matches and audit log', async (t) => {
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
  let otherCompany;
  let user;
  let otherUser;
  let server;

  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
    const userId = new mongoose.Types.ObjectId();
    const otherUserId = new mongoose.Types.ObjectId();
    company = await Company.create({
      name: `Match integration ${runId}`,
      currency: 'USD',
      createdBy: userId,
    });
    user = await User.create({
      _id: userId,
      name: 'Match Integration',
      email: `match-${runId}@example.test`,
      password: `Test-${runId}-Password`,
      role: 'admin',
      company: company._id,
    });
    otherCompany = await Company.create({
      name: `Other match integration ${runId}`,
      currency: 'USD',
      createdBy: otherUserId,
    });
    otherUser = await User.create({
      _id: otherUserId,
      name: 'Other Match Integration',
      email: `other-match-${runId}@example.test`,
      password: `Test-${runId}-Password`,
      role: 'admin',
      company: otherCompany._id,
    });

    const transaction = await Transaction.create({
      company: company._id,
      date: new Date('2026-03-01'),
      description: `Acme subscription ${runId}`,
      amount: 125,
      reference: `bank-${runId}`,
      type: 'debit',
      uploadedBy: user._id,
    });
    const invoice = await Invoice.create({
      company: company._id,
      date: new Date('2026-03-02'),
      description: `Acme subscription ${runId}`,
      amount: 125,
      reference: `invoice-${runId}`,
      invoiceNumber: `inv-${runId}`,
      direction: 'payable',
      uploadedBy: user._id,
    });
    const unrelatedTransaction = await Transaction.create({
      company: otherCompany._id,
      date: new Date('2026-03-01'),
      description: `Acme subscription ${runId}`,
      amount: 125,
      reference: `other-${runId}`,
      type: 'debit',
      uploadedBy: otherUser._id,
    });
    await Invoice.create({
      company: otherCompany._id,
      date: new Date('2026-03-02'),
      description: `Acme subscription ${runId}`,
      amount: 125,
      reference: `other-invoice-${runId}`,
      uploadedBy: otherUser._id,
    });

    server = app.listen(0);
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/match`;
    const token = jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, {
      expiresIn: '5m',
    });
    const headers = { Authorization: `Bearer ${token}` };

    const unauthorized = await fetch(`${baseUrl}/run`, { method: 'POST' });
    assert.equal(unauthorized.status, 401);

    const runResponse = await fetch(`${baseUrl}/run`, { method: 'POST', headers });
    assert.equal(runResponse.status, 200);
    const runResult = await runResponse.json();
    assert.equal(runResult.matchedCount, 1);
    assert.equal(runResult.unmatchedTransactionCount, 0);
    assert.equal(runResult.unmatchedInvoiceCount, 0);
    assert.equal(runResult.matches[0].confidence, 'High');
    assert.equal(runResult.matches[0].transaction.toString(), transaction._id.toString());
    assert.equal(runResult.matches[0].invoice.toString(), invoice._id.toString());

    const [updatedTransaction, updatedInvoice, matches, logs] = await Promise.all([
      Transaction.findById(transaction._id).lean(),
      Invoice.findById(invoice._id).lean(),
      Match.find({ company: company._id }).lean(),
      ActivityLog.find({ company: company._id, action: 'matching_run' }).lean(),
    ]);
    assert.equal(updatedTransaction.status, 'matched');
    assert.equal(updatedInvoice.status, 'matched');
    assert.equal(updatedTransaction.matchId.toString(), updatedInvoice.matchId.toString());
    assert.equal(matches.length, 1);
    assert.equal(logs.length, 1);

    const resultsResponse = await fetch(`${baseUrl}/results`, { headers });
    assert.equal(resultsResponse.status, 200);
    const results = await resultsResponse.json();
    assert.equal(results.count, 1);
    assert.equal(results.matches[0].transaction._id.toString(), transaction._id.toString());

    const exportResponse = await fetch(`${baseUrl}/export`, { headers });
    assert.equal(exportResponse.status, 200);
    assert.match(exportResponse.headers.get('content-type'), /text\/csv/);
    assert.match(exportResponse.headers.get('content-disposition'), /ledgerflow-reconciled\.csv/);
    const exportCsv = await exportResponse.text();
    assert.match(exportCsv, new RegExp(`Acme subscription ${runId}`));
    assert.match(exportCsv, new RegExp(`inv-${runId}`));
    assert.doesNotMatch(exportCsv, new RegExp(`other-invoice-${runId}`));
    const unauthorizedExport = await fetch(`${baseUrl}/export`);
    assert.equal(unauthorizedExport.status, 401);

    const repeatResponse = await fetch(`${baseUrl}/run`, { method: 'POST', headers });
    assert.equal(repeatResponse.status, 200);
    const repeatResult = await repeatResponse.json();
    assert.equal(repeatResult.matchedCount, 0);
    assert.equal(await Match.countDocuments({ company: company._id }), 1);
    assert.equal(await Match.countDocuments({ company: otherCompany._id }), 0);
    assert.equal((await Transaction.findById(unrelatedTransaction._id).lean()).status, 'unmatched');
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
    if (otherCompany) {
      await Promise.all([
        Transaction.deleteMany({ company: otherCompany._id }),
        Invoice.deleteMany({ company: otherCompany._id }),
        Match.deleteMany({ company: otherCompany._id }),
        ActivityLog.deleteMany({ company: otherCompany._id }),
      ]);
    }
    if (user) await User.deleteOne({ _id: user._id });
    if (otherUser) await User.deleteOne({ _id: otherUser._id });
    if (company) await Company.deleteOne({ _id: company._id });
    if (otherCompany) await Company.deleteOne({ _id: otherCompany._id });
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }
});
