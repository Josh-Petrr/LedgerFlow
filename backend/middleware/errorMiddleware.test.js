const assert = require('node:assert/strict');
const test = require('node:test');
const { errorHandler } = require('./errorMiddleware');

function response() {
  return {
    statusCode: 200,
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

test('errorHandler returns 413 when an uploaded file exceeds the limit', () => {
  const res = response();
  errorHandler({ name: 'MulterError', code: 'LIMIT_FILE_SIZE', message: 'Too large' }, {}, res);
  assert.equal(res.statusCode, 413);
  assert.deepEqual(res.body, { message: 'Too large' });
});

test('errorHandler returns 400 for rejected upload files', () => {
  const res = response();
  errorHandler({ statusCode: 400, message: 'Only CSV files are supported' }, {}, res);
  assert.equal(res.statusCode, 400);
});
