// One shared copy, cached in the signed-in account's own IndexedDB (never the public app cache).
import { normText } from './model.js';

export async function loadLibrary(store, api) {
  const key = 'library-v1';
  const saved = await store.kvGet(key);
  if (saved) return saved;
  const bank = await api('GET', '/bank');
  if (!bank?.questions?.length || !bank?.sources?.length) throw new Error('The question bank is unavailable.');
  await store.kvSet(key, bank);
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
  if (q.answerStatus === 'missing' && !q.issues?.length) {
    q.answer = answer;
    q.answerStatus = base.answerStatus;
    q.answerUnsure = !!base.answerUnsure;
  }
  if (q.answer === answer && !q.explanation) {
    q.explanation = base.explanation;
    q.explanationProvenance = base.explanationProvenance;
  }
  return q;
}
