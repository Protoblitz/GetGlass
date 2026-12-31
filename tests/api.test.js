// Run with sh scripts/testdb.sh npm test
import { configureTestDatabase } from '../scripts/test-db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
const skip = !configureTestDatabase() && 'run with sh scripts/testdb.sh npm test';
process.env.ADMIN_EMAIL = 'Owner@Example.com'; process.env.GOOGLE_CLIENT_ID = 'test-client'; process.env.QUOTA_BYTES = '360000'; process.env.JOIN_PER_DAY = '10';
const { server } = await import('../scripts/dev.js');
const { useKeysForTests, sha256 } = await import('../server/auth.js');
const { generateKeyPair, SignJWT } = await import('jose');
const real = await generateKeyPair('RS256'), fake = await generateKeyPair('RS256');
useKeysForTests(real.publicKey);
const { getPool, closePool } = await import('../server/db.js');
let base;
const client = (ip = '10.0.0.1') => {
  const jar = {}; let account;
  return async (method, path, body, headers = {}) => {
    const r = await fetch(base + '/api' + path, { method, headers: { ...(account ? { 'x-study-account': encodeURIComponent(account) } : {}), 'x-real-ip': ip, cookie: Object.entries(jar).map(x => x.join('=')).join('; '), ...(method === 'POST' ? { 'content-type': 'application/json', origin: base } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.getSetCookie();
    for (const c of set) { const [k, v] = c.split(';')[0].split('='); if (v) jar[k] = v; else delete jar[k]; }
    const data = await r.json();
    if (path === '/login' && data.me) account = data.me.email;
    return { status: r.status, set: set.join('\n'), ...data };
  };
};
// Signs in the way Google's button does, with any part of the token changed.
const google = async (who, email, { claims = {}, remember = false, key = real.privateKey, exp = '5m' } = {}) => {
  const { nonce } = await who('GET', '/signin');
  const credential = await new SignJWT({ sub: email.toLowerCase().replace(/^([^@]+)@gmail[.]com$/, (_, name) => name.split('+')[0].replaceAll('.', '') + '@gmail.com'), email, email_verified: true, nonce, ...claims }).setProtectedHeader({ alg: 'RS256' }).setIssuer(claims.iss || 'https://accounts.google.com').setAudience(claims.aud || 'test-client').setIssuedAt().setExpirationTime(exp).sign(key);
  return { credential, ...(await who('POST', '/login', { credential, remember })) };
};
const owner = client(), amy = client('10.0.0.2'), ben = client('10.0.0.3');
before(async () => {
  if (skip) return;
  await new Promise(r => server.listen(0, r)); base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => { server.close(); await closePool(); });

test('nothing opens without a login', { skip }, async () => {
  const x = client();
  for (const [m, p] of [['GET', '/bank'], ['GET', '/docs'], ['POST', '/docs'], ['GET', '/members'], ['POST', '/members/unblock'], ['POST', '/members/block']]) assert.equal((await x(m, p, m === 'POST' ? {} : undefined)).status, 401, p);
  assert.equal((await x('GET', '/me')).me, null);
  assert.equal((await x('GET', '/nope')).status, 404);
});

test('Google sign-in: anyone can join, only the owner is an admin, and Gmail spellings are one account', { skip }, async () => {
  const j = await google(owner, 'owner@example.com');
  assert.equal(j.status, 200); assert.equal(j.me.admin, true); assert.match(j.set, /study_login=[^;]+; Path=\/; HttpOnly; SameSite=Lax/);
  assert.deepEqual((await google(amy, 'Amy@Example.com')).me, { email: 'amy@example.com', admin: false });
  assert.equal((await google(ben, 'ben@example.com')).me.admin, false);
  assert.equal((await google(client(), 'j.doe@gmail.com')).me.email, 'j.doe@gmail.com');
  assert.equal((await google(client(), 'jdoe+x@gmail.com')).me.email, 'j.doe@gmail.com');
  assert.equal((await owner('GET', '/members')).members.length, 4);
});

test('a changed address follows the Google ID and a recycled address stays separate', { skip }, async () => {
  const second = client('10.0.0.15');
  const changed = await google(second, 'changed@example.com', { claims: { sub: 'amy@example.com' } });
  assert.equal(changed.me.email, 'amy@example.com');
  assert.equal((await google(client(), 'amy@example.com', { claims: { sub: 'different-person' } })).status, 403);
  assert.equal((await google(client(), 'owner@example.com', { claims: { sub: 'another-owner' } })).status, 403);
  assert.equal((await google(client(), 'jdoe@gmail.com', { claims: { sub: 'new-user' } })).status, 403);
});

test('an old school account needs its existing login, including during the first link', { skip }, async () => {
  const pool = getPool();
  const email = 'ben@example.com';
  await pool.query('update members set google_sub = null where email = $1', [email]);
  await pool.query('update logins set remembered = null, idle_until = null where email = $1', [email]);
  assert.equal((await ben('GET', '/me')).legacy, true);
  const unrelated = client('10.0.0.19');
  assert.equal((await google(unrelated, email, { claims: { sub: 'replacement' } })).status, 403);
  assert.equal((await google(ben, email)).status, 200);
  assert.equal((await ben('GET', '/me')).legacy, false);
  assert.equal((await google(unrelated, email, { claims: { sub: 'replacement' } })).status, 403);
  assert.equal((await pool.query('select count(*)::int as n from logins where email = $1', [email])).rows[0].n, 1);
});

test('the owner can relink a locked-out account once, and nothing else gets in', { skip }, async () => {
  const pool = getPool(), email = 'locked@school.example', relink = (extra = {}) => owner('POST', '/members/relink', { email, ...extra });
  const as = (who, sub) => google(who, email, { claims: { sub } }), listed = async () => (await owner('GET', '/members')).members.find(m => m.email === email);
  await pool.query('insert into members (email, inbox, last_seen) values ($1, $1, now())', [email]);
  await pool.query(`insert into docs (email, coll, id, body, seq) values ($1, 'meta', 'plan', '{"id":"plan"}', nextval('docs_seq_no'))`, [email]);
  const old = client('10.0.0.20'), fresh = client('10.0.0.21');
  assert.equal((await as(old, 'first')).status, 403);
  assert.equal((await relink()).status, 200); assert.equal((await listed()).relink, true);
  assert.equal((await relink({ cancel: true })).status, 200); assert.equal((await as(old, 'first')).status, 403);
  await relink(); await pool.query("update members set relink_until = now() - interval '1 second' where email = $1", [email]);
  assert.equal((await listed()).relink, false); assert.equal((await as(old, 'first')).status, 403);
  await relink();
  assert.equal((await google(client('10.0.0.22'), 'elsewhere@school.example', { claims: { email_verified: false } })).status, 401);
  assert.equal((await as(old, 'first')).status, 200);
  assert.deepEqual((await old('GET', '/docs?since=0')).docs.map(d => d[1]), ['plan']); assert.equal((await listed()).relink, false);
  // It worked once. A new Google account on the same address needs the owner again, and then the old one is signed out.
  assert.equal((await as(fresh, 'second')).status, 403);
  await relink(); assert.equal((await as(fresh, 'second')).status, 200);
  assert.equal((await old('GET', '/me')).me, null); assert.equal((await as(old, 'first')).status, 403);
  // Blocking closes an open relink, and the owner's own account never opens one.
  await relink(); await owner('POST', '/members/block', { email }); assert.equal((await relink()).status, 404);
  await owner('POST', '/members/unblock', { email }); assert.equal((await as(old, 'first')).status, 403);
  assert.equal((await owner('POST', '/members/relink', { email: 'owner@example.com' })).status, 400);
  await pool.query('delete from members where email = $1', [email]);
});

test('shared logins expire after inactivity and delayed logout leaves a newer login alone', { skip }, async () => {
  const other = client('10.0.0.16');
  const first = await google(other, 'amy@example.com');
  assert.doesNotMatch(first.set.split('\n')[0], /Max-Age|Expires/i);
  assert.equal(first.remember, false);
  const idleSeconds = async () => {
    const token = sha256(first.set.split(';')[0].split('=')[1]);
    const { rows } = await getPool().query('select extract(epoch from idle_until - now()) as seconds from logins where token_hash = $1', [token]);
    return Number(rows[0].seconds);
  };
  assert.ok(Math.abs(await idleSeconds() - 3600) < 10);
  assert.equal((await other('POST', '/activity', { session: first.session })).status, 200);
  assert.ok(Math.abs(await idleSeconds() - 3600) < 10);
  await getPool().query("update logins set idle_until = now() - interval '1 second' where token_hash = $1", [sha256(first.set.split(';')[0].split('=')[1])]);
  assert.equal((await other('GET', '/me')).me, null);
  assert.equal((await other('POST', '/activity', { session: first.session })).status, 401);
  const next = await google(other, 'amy@example.com', { remember: true });
  assert.match(next.set, /Max-Age=7776000/);
  assert.equal(next.remember, true);
  await other('POST', '/logout', { session: first.session });
  assert.equal((await other('GET', '/me')).session, next.session);
  await other('POST', '/logout', { session: next.session });
  assert.equal((await other('GET', '/me')).me, null);
});

test('forged, stale, borrowed or unverified Google answers are refused', { skip }, async () => {
  const E = 'owner@example.com', bad = async o => assert.equal((await google(client('10.0.0.9'), E, o)).status, 401, JSON.stringify(o.claims || {}));
  await bad({ key: fake.privateKey }); await bad({ exp: '-1m' });
  for (const claims of [{ sub: null }, { sub: '' }, { sub: 17 }, { aud: 'another-site' }, { iss: 'https://evil.example' }, { email_verified: false }, { nonce: 'someone-else' }]) await bad({ claims });
  const { credential } = await google(client('10.0.0.9'), E);
  const thief = client('10.0.0.9'); await thief('GET', '/signin');
  assert.equal((await thief('POST', '/login', { credential })).status, 401);
  assert.equal((await client('10.0.0.9')('POST', '/login', {})).status, 401);
});

test('friends are not admins', { skip }, async () => {
  for (const [m, p] of [['GET', '/members'], ['POST', '/members/unblock'], ['POST', '/members/block'], ['POST', '/members/relink'], ['POST', '/members/delete']]) assert.equal((await amy(m, p, m === 'POST' ? { email: 'owner@example.com' } : undefined)).status, 403, p);
});

test('a tab cannot sync under a different login', { skip }, async () => {
  const headers = { 'x-study-account': encodeURIComponent('ben@example.com') };
  assert.equal((await amy('GET', '/docs', null, headers)).status, 409);
  assert.equal((await amy('POST', '/docs', { puts: [['meta', { id: 'wrong' }]] }, headers)).status, 409);
  assert.equal((await amy('GET', '/docs', null, { 'x-study-account': '' })).status, 409);
});

test('saved items sync back to their owner and nobody else', { skip }, async () => {
  const r = await amy('POST', '/docs', { puts: [['questions', { id: 'q1', stem: 'A\0B \ud83d "\\u0000"' }], ['meta', { id: 'settings', level: 'ICDC' }]] });
  assert.equal(r.saved, 2); assert.equal(r.prev, '0');
  const mine = await amy('GET', '/docs?since=0');
  assert.deepEqual(mine.docs.map(d => d[1]), ['q1', 'settings']); assert.equal(mine.docs[0][2].stem, 'AB \ufffd "\\u0000"'); assert.equal(mine.seq, r.seq);
  assert.equal((await ben('GET', '/docs?since=0')).docs.length, 0);
  assert.equal((await owner('GET', '/docs?since=0')).docs.length, 0);
  await ben('POST', '/docs', { puts: [['questions', { id: 'q1', stem: 'ben' }]], dels: [['meta', 'settings']] });
  await amy('POST', '/docs', { dels: [['questions', 'q1']] });
  const later = await amy('GET', '/docs?since=' + mine.seq);
  assert.deepEqual(later.docs, [['questions', 'q1', null]]);
  assert.equal((await ben('GET', '/docs')).docs.find(d => d[1] === 'q1')[2].stem, 'ben');
  assert.equal((await amy('POST', '/docs', { puts: [['members', { id: 'x' }]] })).status, 400);
});

test('an old tab cannot erase answers added on another device', { skip }, async () => {
  const s = n => ['sessions', { id: 's1', items: Array.from({ length: n }, (_, i) => ({ qid: 'q' + i })) }];
  await amy('POST', '/docs', { puts: [s(5)] });
  const r = await amy('POST', '/docs', { puts: [s(3)] });
  assert.equal(r.saved, 0); assert.equal(r.kept[0][2].items.length, 5);
  assert.equal((await amy('POST', '/docs', { puts: [s(6)] })).saved, 1);
});

test('an update only uses the space left after replacing the old copy', { skip }, async () => {
  const save = text => amy('POST', '/docs', { puts: [['questions', { id: 'replace', text }]] });
  assert.equal((await save('a'.repeat(185000))).status, 200);
  assert.equal((await save('b'.repeat(185000))).status, 200);
  assert.equal((await amy('POST', '/docs', { dels: [['questions', 'replace']] })).status, 200);
  const marker = (await amy('GET', '/docs')).docs.find(([, id]) => id === 'replace');
  assert.equal(marker[2], null);
});

test('deletion markers count toward storage and a rejected batch leaves no changes', { skip }, async () => {
  const dels = Array.from({ length: 3000 }, (_, i) => ['meta', 'removed' + i]);
  assert.equal((await ben('POST', '/docs', { dels })).status, 507);
  assert.ok(!(await ben('GET', '/docs')).docs.some(([, id]) => id.startsWith('removed')));
});

test('large accounts download in pages and full accounts are refused', { skip }, async () => {
  process.env.X = 1;
  const doc = i => ['questions', { id: 'big' + i, stem: 'x'.repeat(100) }];
  await ben('POST', '/docs', { puts: Array.from({ length: 1200 }, (_, i) => doc(i)) });
  let since = '0', n = 0, pages = 0;
  for (;;) { const r = await ben('GET', '/docs?since=' + since); n += r.docs.filter(d => d[1].startsWith('big')).length; since = r.seq; pages++; if (!r.more) break; }
  assert.equal(n, 1200); assert.equal(pages, 2);
  assert.equal((await ben('POST', '/docs', { puts: [['questions', { id: 'huge', stem: 'x'.repeat(190000) }]] })).status, 507);
});

test('other sites cannot use your login', { skip }, async () => {
  assert.equal((await amy('POST', '/docs', { puts: [] }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await amy('POST', '/docs', { puts: [] }, { 'content-type': 'text/plain' })).status, 415);
});

test('blocking signs the person out at once and unblocking keeps their data; deleting data leaves them blocked', { skip }, async t => {
  await owner('POST', '/members/block', { email: 'ben@example.com' });
  assert.equal((await ben('GET', '/docs')).status, 401);
  assert.equal((await google(ben, 'ben@example.com')).status, 403);
  await owner('POST', '/members/unblock', { email: 'ben@example.com' });
  assert.equal((await google(ben, 'ben@example.com')).status, 200);
  assert.ok((await ben('GET', '/docs')).docs.length > 0);
  assert.equal((await owner('POST', '/members/block', { email: 'owner@example.com' })).status, 400);
  const cat = client('10.0.0.4'); await google(cat, 'cat@example.com'); await cat('POST', '/docs', { puts: [['meta', { id: 'c' }]] });
  // Interrupt deletion after the saved work has been removed, before cleanup finishes.
  const query = pg.Client.prototype.query;
  const failure = t.mock.method(pg.Client.prototype, 'query', function (sql, ...args) {
    if (typeof sql === 'string' && sql.startsWith('delete from plays ')) throw new Error('simulated interruption');
    return query.call(this, sql, ...args);
  });
  try {
    assert.equal((await owner('POST', '/members/delete', { email: 'cat@example.com' })).status, 500);
  } finally { failure.mock.restore(); }
  const saved = await cat('GET', '/docs');
  assert.equal(saved.status, 200);
  assert.equal(saved.docs.length, 1);
  assert.equal((await owner('POST', '/members/delete', { email: 'cat@example.com' })).status, 200);
  assert.equal((await google(cat, 'cat@example.com')).status, 403);
  await owner('POST', '/members/unblock', { email: 'cat@example.com' });
  assert.equal((await google(cat, 'cat@example.com')).status, 200); assert.equal((await cat('GET', '/docs')).docs.length, 0);
});


test('damaged requests are refused or stored safely, and nobody can write into another account', { skip }, async () => {
  for (const bad of [{ puts: [null] }, { dels: [1] }, { puts: ['x'] }, { puts: [['logins', { id: 'x' }]] }, { puts: [['sessions', null]] }]) assert.equal((await amy('POST', '/docs', bad)).status, 400, JSON.stringify(bad));
  for (const items of [5, {}, null, 'x']) assert.equal((await amy('POST', '/docs', { puts: [['sessions', { id: 'odd', items }]] })).status, 200);
  await ben('POST', '/docs', { puts: [['meta', { id: 'mine', email: 'amy@gmail.com', is_admin: true }]], email: 'amy@gmail.com' });
  assert.ok(!(await amy('GET', '/docs?since=0')).docs.some(d => d[1] === 'mine'));
  assert.equal((await ben('GET', '/members')).status, 403);
  for (const path of ['/docs?since=0;drop table docs', '/docs?since=-1', '/nothing']) assert.ok((await ben('GET', path)).status < 500);
});

test('friend challenges: same questions, scored here, first try counts, scores hidden until you have played', { skip }, async () => {
  const { OWN } = await import('../public/js/samples.js'), right = ids => Object.fromEntries(ids.map(id => [id, OWN.find(q => q.id === id).answer]));
  const dee = client('10.0.0.5'), eli = client('10.0.0.6'); await google(dee, 'dee@example.com'); await google(eli, 'eli@example.com');
  assert.equal((await dee('POST', '/challenge', { name: ' \u0000 ' })).status, 400);
  const { code } = await dee('POST', '/challenge', { name: 'Dee  the\nfirst, with a very long name' }), c = await eli('GET', '/challenge?c=' + code);
  assert.equal(c.ids.length, 10); assert.equal(new Set(c.ids).size, 10); assert.equal(c.by, 'Dee the first, with '.trim().slice(0, 20)); assert.equal(c.scores, undefined);
  const d1 = await dee('POST', '/challenge/play', { code, name: 'Dee', answers: right(c.ids) }); assert.equal(d1.mine, 10);
  assert.equal((await eli('GET', '/challenge?c=' + code)).scores, undefined); assert.equal((await eli('GET', '/challenge?c=' + code)).players, 1);
  const e1 = await eli('POST', '/challenge/play', { code, name: 'Eli', answers: { ...right(c.ids.slice(0, 4)), junk: 'A', [c.ids[9]]: { a: 1 } } });
  assert.deepEqual(e1.scores.map(s => [s.name, s.score, s.you]), [['Dee', 10, false], ['Eli', 4, true]]); assert.ok(!JSON.stringify(e1).includes('@'));
  assert.equal((await eli('POST', '/challenge/play', { code, name: 'Eli', answers: right(c.ids) })).mine, 4);
  assert.equal((await eli('GET', '/challenges')).list[0].mine, 4); assert.equal((await dee('GET', '/challenge?c=nope')).status, 404); assert.equal((await client()('GET', '/challenge?c=' + code)).status, 401);
  // Deleting your own account takes everything with it, and only yours.
  assert.equal((await eli('POST', '/me/delete', { email: 'dee@example.com' })).status, 400); assert.equal((await owner('POST', '/me/delete', { email: 'owner@example.com' })).status, 400);
  await eli('POST', '/docs', { puts: [['meta', { id: 'x' }]] }); assert.equal((await eli('POST', '/me/delete', { email: 'eli@example.com' })).status, 200);
  assert.equal((await eli('GET', '/docs')).status, 401); assert.equal((await dee('GET', '/challenge?c=' + code)).players, 1);
  for (const t of ['members', 'docs', 'logins', 'plays']) assert.equal((await getPool().query(`select 1 from ${t} where email = 'eli@example.com'`)).rowCount, 0, t);
  assert.equal((await google(eli, 'eli@example.com')).status, 200); assert.equal((await eli('GET', '/docs')).docs.length, 0);
});

test('strangers cannot use up the site: joining is capped per day and heavy traffic is capped per person', { skip }, async () => {
  let last; for (let i = 0; i < 9; i++) last = await google(client('10.0.1.' + i), `new${i}@example.com`);
  assert.equal(last.status, 429); assert.match(last.error, /tomorrow/);
  assert.equal((await google(amy, 'amy@example.com')).status, 200); // people who already joined still get in
  const big = i => ({ puts: [['questions', { id: 'same', stem: String(i % 10).repeat(150000) }]] });
  let r, n = 0; do r = await amy('POST', '/docs', big(n)); while (r.status !== 429 && ++n < 450);
  assert.equal(r.status, 429); assert.ok(n > 300 && n < 420, 'stopped after ' + n);
  assert.equal((await amy('POST', '/docs', { puts: [['sessions', { id: 'small', queue: [], items: [] }]] })).status, 200); // answers still save
});
