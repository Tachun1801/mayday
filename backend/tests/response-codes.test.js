const test = require('node:test');
const assert = require('node:assert/strict');
const { publicCode } = require('../src/shared/response-codes');

test('internal codes map to the Sheet merged table (tab 3, columns G-L)', () => {
  const expected = {
    1000: '1000', 3007: '9992', 4001: '9992', 7001: '9992', 6005: '9992', 8103: '9992',
    4002: '9994', 5001: '9994', 3008: '9995', 3009: '9995', 3006: '9996', 4102: '9996',
    3001: '9998', 3002: '9998', 3003: '9998', 9901: '9999', 9903: '9999', 9902: '1001',
    2001: '1002', 8001: '1002', 7004: '1002', 2002: '1003', 2007: '1003', 6002: '1003',
    2003: '1004', 2004: '1004', 2006: '1004', 4009: '1004', 7006: '1004', 7007: '1004',
    6003: '1006', 6007: '1007', 6004: '1008', 3101: '1009', 3103: '1009', 3105: '1009', 3106: '1009',
    4003: '1010', 4005: '1010', 5002: '1010', 8003: '1010',
  };
  for (const [internal, pub] of Object.entries(expected)) assert.equal(publicCode(internal), pub, internal);
});

test('every internal code the backend emits has a public code, and unknown codes become 1005', () => {
  const emitted = [2001, 2002, 2003, 2004, 2005, 2006, 2007, 3001, 3002, 3003, 3006, 3007, 3008, 3009, 3101, 3103, 3104, 3105, 3106,
    4001, 4002, 4003, 4004, 4005, 4009, 5001, 5002, 5003, 5004, 5005, 6001, 6002, 6003, 6005, 7001, 7002, 7003, 7004, 7005, 7006, 7007,
    8001, 8002, 9901, 9902, 9903];
  for (const code of emitted) assert.notEqual(publicCode(code), '1005', `unmapped ${code}`);
  assert.equal(publicCode('9999'), '1005');
  assert.equal(publicCode(undefined), '1005');
});

test('exposed errors without a business code still get a merged code from their HTTP status', () => {
  const { createErrorHandler } = require('../src/shared/http');
  const handler = createErrorHandler({ logger() {} });
  const send = (error) => {
    const res = { status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    handler(error, { method: 'POST', originalUrl: '/x' }, res, () => {});
    return [res.statusCode, res.body.code];
  };
  const exposed = (status, extra = {}) => Object.assign(new Error('synthetic'), { status, expose: true, ...extra });
  assert.deepEqual(send(exposed(415, { type: 'charset.unsupported' })), [415, '1003']);
  assert.deepEqual(send(exposed(400)), [400, '1004']);
  assert.deepEqual(send(exposed(404)), [404, '9992']);
  assert.deepEqual(send(exposed(409)), [409, '1010']);
  assert.deepEqual(send(exposed(403, { code: 'EACCES' })), [403, '1009']);
  assert.deepEqual(send(exposed(409, { code: '4005' })), [409, '1010']);
  assert.deepEqual(send(new Error('boom')), [500, '9999']);
});
