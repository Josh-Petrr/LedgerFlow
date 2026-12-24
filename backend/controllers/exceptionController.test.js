const assert = require('node:assert/strict');
const test = require('node:test');
const { buildExceptionFilter } = require('./exceptionController');

const companyId = '507f1f77bcf86cd799439011';

test('buildExceptionFilter defaults to unmatched and scopes by company', () => {
  assert.deepEqual(buildExceptionFilter({}, companyId), {
    company: companyId,
    status: 'unmatched',
  });
});

test('buildExceptionFilter applies status, date, and amount filters', () => {
  const filter = buildExceptionFilter(
    {
      status: 'ignored',
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      minAmount: '10',
      maxAmount: '100',
    },
    companyId,
  );
  assert.equal(filter.status, 'ignored');
  assert.equal(filter.company, companyId);
  assert.equal(filter.date.$gte.toISOString(), '2026-01-01T00:00:00.000Z');
  assert.equal(filter.amount.$lte, 100);
});

test('buildExceptionFilter rejects unsupported status and invalid ranges', () => {
  assert.throws(() => buildExceptionFilter({ status: 'unknown' }, companyId), {
    statusCode: 400,
  });
  assert.throws(() => buildExceptionFilter({ startDate: 'bad-date' }, companyId), {
    statusCode: 400,
  });
  assert.throws(
    () => buildExceptionFilter({ minAmount: '20', maxAmount: '10' }, companyId),
    { statusCode: 400 },
  );
});
