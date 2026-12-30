import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localSite } from './local-site.js';

test('browser tests that edit data accept local servers only', () => {
  assert.equal(localSite('http://localhost:3457'), 'http://localhost:3457/');
  assert.equal(localSite('http://127.0.0.1:3000/'), 'http://127.0.0.1:3000/');
  for (const address of ['https://example.org/', 'http://localhost.example.org/', 'http://localhost@example.org/']) {
    assert.throws(() => localSite(address), /local GlassBound/);
  }
});
