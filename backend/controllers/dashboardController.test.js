const assert = require('node:assert/strict');
const test = require('node:test');
const { buildPeriod } = require('./dashboardController');

test('buildPeriod uses an inclusive start and exclusive next-day end', () => {
  const result = buildPeriod({ startDate: '2026-04-01', endDate: '2026-04-30' });
  assert.equal(result.filter.$gte.toISOString(), '2026-04-01T00:00:00.000Z');
  assert.equal(result.filter.$lt.toISOString(), '2026-05-01T00:00:00.000Z');
  assert.deepEqual(result.period, { startDate: '2026-04-01', endDate: '2026-04-30' });
});

test('buildPeriod permits an open-ended range and rejects bad calendar ranges', () => {
  assert.deepEqual(buildPeriod({ startDate: '2026-04-01' }).filter.$gte.toISOString(), '2026-04-01T00:00:00.000Z');
  assert.throws(() => buildPeriod({ startDate: '2026-02-30' }), { statusCode: 400 });
  assert.throws(() => buildPeriod({ startDate: '2026/04/01' }), { statusCode: 400 });
  assert.throws(() => buildPeriod({ startDate: '2026-04-02', endDate: '2026-04-01' }), { statusCode: 400 });
});
