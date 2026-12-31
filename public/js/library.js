// One shared copy, cached in the signed-in account's own IndexedDB (never the public app cache).
import { normText } from './model.js';

export async function loadLibrary(store, api) {
  // Replace the old copy in one write only after the new bank is available.
  const key = 'library-v1', release = 'marketing-3200';
  const { revision, ...saved } = await store.kvGet(key) || {};
  if (revision === release && saved.questions?.length && saved.sources?.length) return saved;
  let bank;
  try {
    bank = await api('GET', '/bank');
  } catch (err) {
    // Do not strand a returning student who opens the updated app offline.
    if (err.status === 0 && saved.questions?.length && saved.sources?.length) return saved;
    throw err;
  }
  if (!bank?.questions?.length || !bank?.sources?.length) throw new Error('The question bank is unavailable.');
  await store.kvSet(key, { ...bank, revision: release });
  return bank;
}

// Keep the owner's record, including their answer key, flags, linked questions and notes.
// Earlier imports may have different choice letters or only some of the exams.
export function withLibrary(q, base) {
  if (!base || !q || q.fp !== base.fp) return q;
  const own = q.occurrences || [];
  const order = base.choices.map(c => q.choices.find(x => normText(x.text) === normText(c.text))?.key);
  if (order.includes(undefined)) return q;
  const key = k => order['ABCD'.indexOf(k)];
  const extra = base.occurrences.filter(o => !own.some(x => x.sourceId === o.sourceId && x.number === o.number));
  if (extra.length) {
    const same = base.choices.every((c, i) => c.key === order[i]);
    q.occurrences = own.concat(same ? extra : extra.map(o => ({
      ...o, order: (o.order || base.choices.map(c => c.key)).map(key),
    })));
  }
  const answer = key(base.answer);
  // Notes and flags can leave a snapshot of an older unofficial answer in the account.
  const upgraded = q.answerStatus === 'claude' && !q.answerYours && base.answerStatus === 'source';
  if ((q.answerStatus === 'missing' || upgraded) && !q.issues?.length) {
    q.answer = answer;
    q.answerStatus = base.answerStatus;
    q.answerUnsure = !!base.answerUnsure;
  }
  if (q.answer === answer && (!q.explanation || (upgraded && q.explanationProvenance === 'unofficial'))) {
    q.explanation = base.explanation;
    q.explanationProvenance = base.explanationProvenance;
  }
  return q;
}
