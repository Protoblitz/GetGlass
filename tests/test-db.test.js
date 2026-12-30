import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configureTestDatabase } from '../scripts/test-db.js';

const live = 'postgres://owner@production.invalid/live';
const token = '0123456789abcdef0123456789abcdef';

test('a site connection alone leaves database tests disabled', () => {
  const env = { DATABASE_URL: live };
  assert.equal(configureTestDatabase(env), false);
  assert.equal(env.DATABASE_URL, undefined);
});

test('test credentials can only target the local disposable database', () => {
  const env = { DATABASE_URL: live, GLASSBOUND_TEST_PORT: '54329', GLASSBOUND_TEST_TOKEN: token };
  assert.equal(configureTestDatabase(env), true);
  const url = new URL(env.DATABASE_URL);
  assert.equal(url.host, '127.0.0.1:54329');
  assert.equal(url.pathname, '/glassbound_test');
  assert.equal(url.username, 'gb_' + token);
  assert.equal(url.searchParams.has('host'), false);
});

test('incomplete settings and attempts to redirect the connection fail closed', () => {
  for (const [port, secret] of [['5432', undefined], [undefined, token], ['65536', token],
    ['5432?host=production.invalid', token], ['5432', token + '@production.invalid']]) {
    const env = { DATABASE_URL: live, GLASSBOUND_TEST_PORT: port, GLASSBOUND_TEST_TOKEN: secret };
    assert.throws(() => configureTestDatabase(env), /Invalid test database/);
    assert.equal(env.DATABASE_URL, undefined);
  }
});
