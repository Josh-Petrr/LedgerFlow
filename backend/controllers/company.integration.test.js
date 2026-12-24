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
const User = require('../models/User');
const { app } = require('../server');

test('company settings API reads and updates the authenticated company', async (t) => {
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
      name: `Company settings ${runId}`,
      currency: 'USD',
      createdBy: userId,
    });
    user = await User.create({
      _id: userId,
      name: 'Company Settings',
      email: `company-${runId}@example.test`,
      password: `Test-${runId}-Password`,
      role: 'admin',
      company: company._id,
    });

    server = app.listen(0);
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const url = `http://127.0.0.1:${server.address().port}/api/company`;
    const token = jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: '5m' });
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    const readResponse = await fetch(url, { headers });
    assert.equal(readResponse.status, 200);
    assert.equal((await readResponse.json()).company.name, company.name);

    const updateResponse = await fetch(url, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ name: `Updated ${runId}`, currency: 'EUR' }),
    });
    assert.equal(updateResponse.status, 200);
    const result = await updateResponse.json();
    assert.equal(result.company.name, `Updated ${runId}`);
    assert.equal(result.company.currency, 'EUR');
    const stored = await Company.findById(company._id).lean();
    assert.equal(stored.name, `Updated ${runId}`);
    assert.equal(stored.currency, 'EUR');
    assert.equal(await ActivityLog.countDocuments({ company: company._id, action: 'company_updated' }), 1);

    const invalidResponse = await fetch(url, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ name: '', currency: 'US' }),
    });
    assert.equal(invalidResponse.status, 400);
  } finally {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
    if (company) await ActivityLog.deleteMany({ company: company._id });
    if (user) await User.deleteOne({ _id: user._id });
    if (company) await Company.deleteOne({ _id: company._id });
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }
});
