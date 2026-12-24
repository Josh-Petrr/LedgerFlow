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

test('exception and dashboard APIs apply actions, metrics, and company scoping', async (t) => {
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
      name: `Exceptions integration ${runId}`,
      currency: 'USD',
      createdBy: userId,
    });
    user = await User.create({
      _id: userId,
      name: 'Exceptions Integration',
      email: `exceptions-${runId}@example.test`,
      password: `Test-${runId}-Password`,
      role: 'admin',
      company: company._id,
    });
    otherCompany = await Company.create({
      name: `Other exceptions integration ${runId}`,
      currency: 'USD',
      createdBy: otherUserId,
    });
    otherUser = await User.create({
      _id: otherUserId,
      name: 'Other Exceptions Integration',
      email: `other-exceptions-${runId}@example.test`,
      password: `Test-${runId}-Password`,
      role: 'admin',
      company: otherCompany._id,
    });

    const transactions = await Transaction.create([
      transactionRecord(company._id, user._id, `unmatched-${runId}`, 10),
      transactionRecord(company._id, user._id, `ignore-${runId}`, 20),
      transactionRecord(company._id, user._id, `manual-${runId}`, 30),
      transactionRecord(company._id, user._id, `note-${runId}`, 40),
      {
        ...transactionRecord(company._id, user._id, `auto-${runId}`, 50),
        status: 'matched',
      },
    ]);
    const invoice = await Invoice.create({
      company: company._id,
      date: new Date('2026-04-04'),
      description: `manual-${runId}`,
      amount: 999,
      reference: `manual-invoice-${runId}`,
      invoiceNumber: `manual-inv-${runId}`,
      uploadedBy: user._id,
    });
    const autoInvoice = await Invoice.create({
      company: company._id,
      date: new Date('2026-04-02'),
      description: `auto-${runId}`,
      amount: 50,
      reference: `auto-invoice-${runId}`,
      invoiceNumber: `auto-inv-${runId}`,
      status: 'matched',
      uploadedBy: user._id,
    });
    const autoMatch = await Match.create({
      company: company._id,
      transaction: transactions[4]._id,
      invoice: autoInvoice._id,
      confidence: 'High',
      matchType: 'auto',
      matchedBy: user._id,
    });
    transactions[4].matchId = autoMatch._id;
    await transactions[4].save();
    autoInvoice.matchId = autoMatch._id;
    await autoInvoice.save();
    await Transaction.create(transactionRecord(otherCompany._id, otherUser._id, `other-${runId}`, 75));

    server = app.listen(0);
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
    const token = jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, {
      expiresIn: '5m',
    });
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    const exceptionsResponse = await fetch(
      `${baseUrl}/exceptions?startDate=2026-04-01&endDate=2026-04-30&minAmount=10&maxAmount=40`,
      { headers },
    );
    assert.equal(exceptionsResponse.status, 200);
    const exceptions = await exceptionsResponse.json();
    assert.equal(exceptions.count, 4);
    assert.ok(exceptions.exceptions.every((item) => item.company.toString() === company._id.toString()));

    const invalidFilterResponse = await fetch(`${baseUrl}/exceptions?minAmount=bad`, { headers });
    assert.equal(invalidFilterResponse.status, 400);

    const ignoreResponse = await fetch(`${baseUrl}/exceptions/${transactions[1]._id}/ignore`, {
      method: 'PUT',
      headers,
    });
    assert.equal(ignoreResponse.status, 200);
    const manualResponse = await fetch(`${baseUrl}/exceptions/${transactions[2]._id}/manual-match`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ invoiceId: invoice._id, notes: `manual note ${runId}` }),
    });
    assert.equal(manualResponse.status, 201);
    const noteResponse = await fetch(`${baseUrl}/exceptions/${transactions[3]._id}/note`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ note: `reviewed ${runId}` }),
    });
    assert.equal(noteResponse.status, 201);

    const statsResponse = await fetch(`${baseUrl}/dashboard/stats`, { headers });
    assert.equal(statsResponse.status, 200);
    const stats = await statsResponse.json();
    assert.equal(stats.totalTransactions, 5);
    assert.equal(stats.autoMatchRate, 20);
    assert.equal(stats.openExceptions, 2);
    assert.deepEqual(stats.statusBreakdown, {
      unmatched: 2,
      matched: 1,
      manually_matched: 1,
      ignored: 1,
    });

    const activityResponse = await fetch(`${baseUrl}/dashboard/activity?limit=20`, { headers });
    assert.equal(activityResponse.status, 200);
    const activity = await activityResponse.json();
    assert.ok(activity.activity.some((entry) => entry.action === 'exception_note_added'));
    assert.ok(activity.activity.every((entry) => entry.company.toString() === company._id.toString()));
    assert.ok((await ActivityLog.countDocuments({ company: company._id })) > 0);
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

function transactionRecord(company, user, reference, amount) {
  return {
    company,
    date: new Date('2026-04-02'),
    description: reference,
    amount,
    reference,
    type: 'debit',
    uploadedBy: user,
  };
}
