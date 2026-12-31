// Saving. Every change is written to this browser first, then sent to the person's own
// account on the server, so practice keeps working through a dropped connection.
//   all(coll), get(coll, id), put(coll, doc), putMany(coll, docs), del(coll, id)
//   patch(coll, id, fields) changes only those fields of what is saved, so an edit made in another tab or on another device stays
// Collections: questions, sessions, sources, meta.

import { mergeTests } from './tests-model.js';

export const COLLS = ['questions', 'sessions', 'sources', 'meta'];
const BATCH_BYTES = 1_500_000, BATCH_DOCS = 800;

export class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }

// `wait`: give up after this many milliseconds, as if offline. A weak signal can otherwise hang for a minute.
export async function api(method, path, body, wait, account) {
  const headers = body ? { 'Content-Type': 'application/json' } : {};
  if (account) headers['X-Study-Account'] = encodeURIComponent(account);
  let res; const stop = new AbortController(), t = wait && setTimeout(() => stop.abort(), wait);
  try {
    res = await fetch('/api' + path, { method, signal: stop.signal, credentials: 'same-origin', cache: 'no-store', headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) { throw new ApiError(0, 'You seem to be offline.'); } finally { clearTimeout(t); }
  let data = null; try { data = await res.json(); } catch (e) { /* not JSON */ }
  if (account && res.status === 409) {
    // A different login can arrive before this tab gets its storage event.
    globalThis.dispatchEvent(new Event('study-account-changed'));
  }
  if (!res.ok || !data) throw new ApiError(res.ok ? 502 : res.status, (data && data.error) || 'The site is having trouble. Try again in a moment.');
  return data;
}

// The same practice set can be answered on two devices while one has no signal, and only one copy of it is kept.
// Answers only in the other copy go into a finished set of their own, so they still count. Every device that
// notices gives it the same id, so it is never added twice.
export function leftOver(mine, kept) {
  const has = new Set((kept?.items || []).map(i => i.qid + ' ' + i.at));
  const items = (mine?.items || []).filter(i => i.at && !has.has(i.qid + ' ' + i.at));
  if (!kept || !items.length) return null;
  return { ...mine, id: `${mine.id}~${items[0].at}`, items, queue: items.map(i => i.qid), n: items.length, idx: items.length, endedAt: items[items.length - 1].at };
}

// The server gives an item's fields back in another order, so compare them sorted.
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
// Shared computers use the same sync logic, with tab-only copies of the three stores.
function memoryStore() {
  const values = new Map();
  const keys = (range, limit) => [...values.keys()].filter(k => !range || range.includes(k)).sort().slice(0, limit);
  return {
    get: k => Promise.resolve(structuredClone(values.get(k))),
    put: (v, k) => values.set(k, structuredClone(v)),
    delete: k => values.delete(k),
    count: () => Promise.resolve(values.size),
    getAllKeys: (range, limit) => Promise.resolve(keys(range, limit)),
    getAll: (range, limit) => Promise.resolve(keys(range, limit).map(k => structuredClone(values.get(k)))),
  };
}

const reqP = r => r instanceof Promise ? r : new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const dbName = email => 'study:' + email;
function openDb(email) {
  return new Promise((res, rej) => {
    const r = indexedDB.open(dbName(email), 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('docs'); d.createObjectStore('outbox'); d.createObjectStore('kv'); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); };
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('Close other tabs of this site and reload.'));
  });
}
export function forgetDevice(email) {
  return new Promise((resolve, reject) => {
    const r = indexedDB.deleteDatabase(dbName(email));
    r.onsuccess = () => resolve();
    r.onerror = () => reject(new Error('Could not clear saved data on this device.'));
    r.onblocked = () => reject(new Error('Close other GlassBound tabs and try again.'));
  });
}

// onStatus('saved' | 'saving' | 'offline' | 'signedout' | 'error', message)
// onRemote([[coll, id, doc or null]]) runs when another device changed something.
// What the outbox notes for a waiting change: a stamp, and for a patch the fields it changed. Versions before Dec 26, 2026
// only compare the whole text, so both can share it.
const fieldsOf = stamp => { const i = String(stamp ?? '').indexOf('|'); return i < 0 ? null : JSON.parse(stamp.slice(i + 1)); };
const withFields = (stamp, fields) => fields ? `${stamp}|${JSON.stringify(fields)}` : stamp;
// Another device's copy with the fields changed here put on top.
export function overlay(doc, mine, fields) {
  const out = { ...doc }; for (const f of fields) if (f in mine) out[f] = mine[f]; else delete out[f];
  return out;
}

// local: a guest's answers. They stay in this browser and nothing is ever sent.
export async function openStore(email, { onStatus = () => {}, onRemote = () => {}, onWait = () => {}, patience = 4000, temporary = false, local = false } = {}) {
  const db = temporary ? null : await openDb(email);
  const memory = temporary && { docs: memoryStore(), outbox: memoryStore(), kv: memoryStore() };
  let queue = Promise.resolve();
  const key = (coll, id) => coll + '\n' + id;
  const split = k => { const i = k.indexOf('\n'); return [k.slice(0, i), k.slice(i + 1)]; };
  let rev = 0, flushing = null, timer = null, again = null, opening = true, closed = false, fails = 0;

  function tx(stores, mode, fn) {
    if (temporary) {
      // Serialize async read/modify/write operations just like IndexedDB transactions.
      const result = queue.then(() => {
        if (closed) throw new Error('This tab is signed out.');
        return fn(name => memory[name]);
      });
      queue = result.catch(() => {});
      return result;
    }
    return new Promise((res, rej) => {
      const t = db.transaction(stores, mode); let out;
      t.oncomplete = () => res(out); t.onerror = t.onabort = () => rej(t.error || new Error('This browser could not save.'));
      Promise.resolve(fn(name => t.objectStore(name))).then(v => { out = v; }, rej);
    });
  }
  const kvGet = k => tx(['kv'], 'readonly', s => reqP(s('kv').get(k)));
  const kvSet = (k, v) => tx(['kv'], 'readwrite', s => { s('kv').put(v, k); });

  // Tabs of one browser share this storage but each keeps its own copy in memory, so a tab says which items it changed.
  const tabs = !temporary && 'BroadcastChannel' in globalThis ? new BroadcastChannel(dbName(email)) : null; let hearing = Promise.resolve();
  const tell = list => { if (tabs && !closed && list.length) tabs.postMessage(list.map(([coll, id]) => key(coll, id))); };
  if (tabs) tabs.onmessage = e => { if (opening || closed) return; hearing = hearing.then(async () => {
    const list = await tx(['docs'], 'readonly', async s => { const out = []; for (const k of e.data) out.push([...split(k), await reqP(s('docs').get(k)) || null]); return out; });
    if (!closed) onRemote(list);
  }).catch(() => {}); };

  const newStamp = () => `${Date.now()}.${++rev}.${Math.random()}`;
  async function write(list) { // [[coll, id, doc or null]]
    if (!list.length) return;
    const stamp = newStamp();
    await tx(['docs', 'outbox'], 'readwrite', s => {
      for (const [coll, id, doc] of list) {
        const k = key(coll, id);
        if (doc) s('docs').put(doc, k); else s('docs').delete(k);
        s('outbox').put(stamp, k);
      }
    });
    tell(list);
  }

  // Apply server copies, except where this device has a newer change still waiting to be sent.
  const applyRemote = async list => { const fresh = await takeIn(list); tell(fresh); return fresh; };
  const takeIn = list => tx(['docs', 'outbox'], 'readwrite', async s => {
    const fresh = []; let extra = false;
    for (const [coll, id, doc] of list) {
      const k = key(coll, id);
      const old = await reqP(s('docs').get(k));
      if (coll === 'sessions' && old?.marks && doc?.marks) { // a test open on two devices: join them, even if this one is waiting to be sent
        const m = mergeTests(old, doc);
        if (m.news) { s('outbox').put(`join ${Date.now()}.${Math.random()}`, k); extra = true; }
        if (JSON.stringify(old) !== JSON.stringify(m.doc)) { s('docs').put(m.doc, k); fresh.push([coll, id, m.doc]); }
        continue;
      }
      const held = await reqP(s('outbox').get(k));
      if (held) { // changed here too: only the fields changed here stand, if that is known
        const mine = fieldsOf(held); if (!mine || !old || !doc) continue;
        const both = overlay(doc, old, mine); if (same(both, old)) continue;
        s('docs').put(both, k); s('outbox').put(withFields(newStamp(), mine), k); fresh.push([coll, id, both]); continue;
      }
      if (JSON.stringify(old ?? null) === JSON.stringify(doc)) continue;
      if (doc) s('docs').put(doc, k); else s('docs').delete(k);
      fresh.push([coll, id, doc]);
      const rest = coll === 'sessions' && leftOver(old, doc);
      if (rest) { s('docs').put(rest, key(coll, rest.id)); s('outbox').put(`split ${rest.items.length}`, key(coll, rest.id)); fresh.push([coll, rest.id, rest]); extra = true; }
    }
    if (extra) { clearTimeout(timer); timer = setTimeout(flush, 400); }
    return fresh;
  });

  async function pull() {
    let n = 0;
    for (;;) {
      const r = await api('GET', '/docs?since=' + (await kvGet('seq') || '0'), null, 0, email);
      if (r.docs.length) {
        const fresh = await applyRemote(r.docs);
        n += r.docs.length;
        if (!opening && fresh.length) onRemote(fresh);
        if (opening) onWait(`Getting your study data: ${n} items…`);
      }
      await kvSet('seq', r.seq);
      if (!r.more) return;
    }
  }

  // A test, or an edit to part of a question, joins the other device's copy instead of replacing it, so fetch that first.
  const joinWaiting = () => tx(['docs', 'outbox'], 'readonly', async s => {
    if ((await reqP(s('outbox').getAll())).some(x => String(x).includes('|'))) return true;
    for (const k of await reqP(s('outbox').getAllKeys(IDBKeyRange.bound('sessions\n', 'sessions\n\uffff')))) if ((await reqP(s('docs').get(k)))?.marks) return true;
    return false;
  });

  async function pushOnce(onProgress) {
    const batch = await tx(['docs', 'outbox'], 'readonly', async s => {
      const total = await reqP(s('outbox').count());
      const keys = await reqP(s('outbox').getAllKeys(null, BATCH_DOCS)), stamps = await reqP(s('outbox').getAll(null, BATCH_DOCS));
      const out = { total, sent: [], puts: [], dels: [] }; let size = 0;
      for (let i = 0; i < keys.length && size < BATCH_BYTES; i++) {
        const [coll, id] = split(keys[i]), doc = await reqP(s('docs').get(keys[i]));
        if (doc) { out.puts.push([coll, doc]); size += JSON.stringify(doc).length; } else out.dels.push([coll, id]);
        out.sent.push([keys[i], stamps[i]]);
      }
      return out;
    });
    if (!batch.sent.length) return false;
    const r = await api('POST', '/docs', { puts: batch.puts, dels: batch.dels }, 0, email);
    await tx(['outbox'], 'readwrite', async s => { // keep anything that changed again while it was being sent
      for (const [k, stamp] of batch.sent) if (await reqP(s('outbox').get(k)) === stamp) s('outbox').delete(k);
    });
    if (r.kept.length) { const fresh = await applyRemote(r.kept); if (fresh.length) onRemote(fresh); }
    if ((await kvGet('seq') || '0') === r.prev) await kvSet('seq', r.seq);
    onProgress && onProgress(batch.sent.length);
    return true;
  }

  function flush(onProgress) {
    clearTimeout(timer);
    if (local) { if (!closed) onStatus('saved'); return Promise.resolve(null); }
    if (flushing) return flushing.then(() => flush(onProgress));
    flushing = (async () => {
      try {
        if (await joinWaiting()) await pull(); // take in the other device's changes before this copy replaces them
        while (!closed && await pushOnce(onProgress)) onStatus('saving');
        fails = 0; onStatus('saved');
        return null;
      } catch (e) {
        if (closed) return null;
        fails++;
        const again = e.status === 0 || e.status === 429 || e.status >= 500 && e.status !== 507;
        onStatus(e.status === 401 ? 'signedout' : e.status === 0 ? 'offline' : 'error', e.message);
        if (again) timer = setTimeout(flush, Math.min(60000, 2000 * 2 ** fails));
        return e;
      } finally { flushing = null; }
    })();
    return flushing;
  }
  const soon = () => { onStatus('saving'); clearTimeout(timer); timer = setTimeout(flush, 400); };

  const trouble = e => {
    if (closed) return;
    onStatus(e.status === 401 ? 'signedout' : e.status === 0 ? 'offline' : 'error', e.message);
    if (e.status === 0) { clearTimeout(again); again = setTimeout(sync, 30000); } // not every phone says when its signal is back
  };
  let syncing = null;
  const sync = () => syncing || (syncing = (async () => {
    const e = await flush(); if (e || local) return;
    try { await pull(); onStatus('saved'); } catch (x) { trouble(x); }
  })().finally(() => { syncing = null; }));
  const onVisible = () => { if (document.visibilityState === 'visible') sync(); else flush(); };
  addEventListener('online', sync); document.addEventListener('visibilitychange', onVisible);

  // First load: send what's waiting, then fetch what's new. Offline, use this browser's copy. On a weak
  // signal, open with this browser's copy after a few seconds and let the rest arrive in the background.
  onWait('Getting your study data…');
  const had = await kvGet('seq');
  const load = local ? null : (async () => {
    const e = await flush();
    if (!e) { await pull(); if (!opening) onStatus('saved'); }
    else if (e.status === 401 || e.status === 409) throw e;
  })().catch(e => { if (e.status === 409 || opening && (e.status === 401 || !had)) throw e; trouble(e); });
  if (local) onStatus('saved');
  else if (had) { if (await Promise.race([load, new Promise(res => setTimeout(res, patience, 'slow'))]) === 'slow') onStatus('offline'); }
  else await load;
  opening = false;

  return {
    async all(coll) {
      const range = IDBKeyRange.bound(coll + '\n', coll + '\n\uffff');
      return tx(['docs'], 'readonly', s => reqP(s('docs').getAll(range)));
    },
    get: (coll, id) => tx(['docs'], 'readonly', s => reqP(s('docs').get(key(coll, id)))).then(x => x || null),
    async put(coll, doc) { await write([[coll, doc.id, JSON.parse(JSON.stringify(doc))]]); soon(); },
    // Gives back the item as it is now saved, or null if it is gone. A field given as undefined is removed.
    async patch(coll, id, fields, initial) {
      const k = key(coll, id), names = Object.keys(fields);
      const doc = await tx(['docs', 'outbox'], 'readwrite', async s => {
        const old = await reqP(s('docs').get(k)); if (!old && !initial) return null;
        const now = JSON.parse(JSON.stringify(overlay(old || initial, Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)), names)));
        const held = await reqP(s('outbox').get(k)), before = held ? fieldsOf(held) : old ? [] : null; // a whole item already waiting stays whole
        s('docs').put(now, k); s('outbox').put(withFields(newStamp(), before && [...new Set([...before, ...names])]), k);
        return now;
      });
      if (doc) { tell([[coll, id]]); soon(); }
      return doc;
    },
    async del(coll, id) { await write([[coll, id, null]]); soon(); },
    async delMany(coll, ids) { await write(ids.map(id => [coll, id, null])); soon(); },
    async putMany(coll, docs) { await write(docs.map(d => [coll, d.id, JSON.parse(JSON.stringify(d))])); soon(); },
    // [[coll, doc]] of any kind, all saved or none of them, even if the page closes halfway.
    async putTogether(list) { await write(list.map(([coll, d]) => [coll, d.id, JSON.parse(JSON.stringify(d))])); soon(); },
    // Waits until everything is on the server. Returns the error if it isn't.
    async settle(onProgress) {
      const total = await tx(['outbox'], 'readonly', s => reqP(s('outbox').count())); let done = 0;
      return flush(n => { done += n; onProgress && onProgress(Math.min(done, total), total); });
    },
    waiting: () => tx(['outbox'], 'readonly', s => reqP(s('outbox').count())),
    kvGet, kvSet, sync,
    close() { closed = true; clearTimeout(timer); clearTimeout(again); removeEventListener('online', sync); document.removeEventListener('visibilitychange', onVisible); tabs?.close(); db?.close(); },
  };
}

// Kept in the shape the rest of the app uses: returns a list of {id, error}.
export async function putMany(store, coll, docs, onProgress = () => {}) {
  try { await store.putMany(coll, docs); onProgress(docs.length, docs.length); return []; }
  catch (e) { return docs.map(d => ({ id: d.id, error: e.message || String(e) })); }
}
