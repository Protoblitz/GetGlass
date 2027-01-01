// A preview with no database serves made-up questions to guests and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../server/app.js';
import { isPreview, sampleBank } from '../server/preview.js';
import { scorable, examLevels } from '../public/js/model.js';

const call = async (method, url) => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = JSON.parse(b); } };
  await handler({ method, url, headers: {} }, res);
  return res;
};

test('only a preview without a database counts', () => {
  assert.equal(isPreview({ VERCEL_ENV: 'preview' }), true);
  assert.equal(isPreview({ VERCEL_ENV: 'production' }), false);
  assert.equal(isPreview({ VERCEL_ENV: 'preview', DATABASE_URL: 'postgres://x' }), false);
  assert.equal(isPreview({}), false);
});

test('the sample questions can be practiced at every level', () => {
  const { questions } = sampleBank();
  assert.ok(questions.every(scorable));
  assert.ok(questions.some(q => examLevels(q).includes('ICDC')));
});

test('a preview answers a guest without a database', async () => {
  const before = { ...process.env };
  process.env.VERCEL_ENV = 'preview'; delete process.env.DATABASE_URL;
  try {
    assert.deepEqual((await call('GET', '/api/me')).body, { me: null });
    assert.equal((await call('GET', '/api/bank')).body.questions.length, 600);
    assert.equal((await call('POST', '/api/report')).statusCode, 503);
    assert.equal((await call('GET', '/api/reports')).statusCode, 503);
  } finally { process.env = before; }
});
