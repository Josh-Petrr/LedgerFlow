const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const { authorize, protect } = require('./authMiddleware');

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('protect rejects missing bearer credentials', async () => {
  const res = response();
  await protect({ get: () => undefined }, res, () => assert.fail('next should not be called'));
  assert.equal(res.statusCode, 401);
});

test('protect rejects an invalid JWT', async () => {
  process.env.JWT_SECRET = 'test-secret';
  const res = response();
  await protect(
    { get: () => 'Bearer invalid-token' },
    res,
    () => assert.fail('next should not be called'),
  );
  assert.equal(res.statusCode, 401);
});

test('protect attaches the database user for a valid JWT', async () => {
  const User = require('../models/User');
  const user = { id: 'user-id', role: 'admin' };
  const originalFindById = User.findById;
  User.findById = () => ({ populate: () => ({ exec: async () => user }) });
  process.env.JWT_SECRET = 'test-secret';
  const token = jwt.sign({ sub: user.id }, process.env.JWT_SECRET);
  const req = { get: () => `Bearer ${token}` };
  const res = response();
  let continued = false;

  try {
    await protect(req, res, () => {
      continued = true;
    });
    assert.equal(continued, true);
    assert.equal(req.user, user);
  } finally {
    User.findById = originalFindById;
  }
});

test('authorize permits allowed roles and rejects others', () => {
  const res = response();
  let continued = false;
  authorize('admin')({ user: { role: 'admin' } }, res, () => {
    continued = true;
  });
  assert.equal(continued, true);

  const denied = response();
  authorize('admin')({ user: { role: 'accountant' } }, denied, () => {
    assert.fail('next should not be called');
  });
  assert.equal(denied.statusCode, 403);
});
