// A branch preview on Vercel has no database and no key to the question bank. It runs guest mode on made-up
// questions, so a change can be clicked through before it goes live. Nothing real is read or saved.
export const isPreview = env => env.VERCEL_ENV === 'preview' && !env.DATABASE_URL;

const AREAS = ['Promotion', 'Selling', 'Pricing', 'Economics', 'Operations', 'Marketing'];
const LEVELS = ['District', 'State', 'ICDC'];

export function sampleBank(size = 600) {
  const sources = LEVELS.map((level, i) => ({ id: 'sample' + i, exam: 'Sample', name: 'Sample exam', level, year: 2026, testNumber: i + 1, origin: 'included' }));
  const questions = Array.from({ length: size }, (_, i) => ({
    id: 'sample' + i, fp: 'samplefp' + i, familyId: 'sample' + i, ia: AREAS[i % AREAS.length],
    stem: `Sample question ${i + 1} (${AREAS[i % AREAS.length]}): which choice is marked correct?`,
    choices: [...'ABCD'].map((key, n) => ({ key, text: n === i % 4 ? 'The correct sample choice' : `A wrong sample choice ${n + 1}` })),
    answer: 'ABCD'[i % 4], answerStatus: 'source', answerUnsure: false, explanation: 'This preview uses made-up questions. The live site has the real ones.',
    occurrences: [{ sourceId: 'sample' + (i % 3), number: Math.floor(i / 3) + 1, level: LEVELS[i % 3] }],
    origin: 'included', familyLinks: [], notes: '', issues: [], answerCandidates: [], refs: [],
  }));
  return { questions, sources };
}

// The few requests a guest makes. Anything else says plainly that a preview can't do it.
export function preview(method, path) {
  if (method === 'GET' && path === '/me') return [200, { me: null }];
  if (method === 'GET' && path === '/bank') return [200, sampleBank()];
  if (method === 'GET' && path === '/signin') return [200, { clientId: null, nonce: '' }];
  return [503, { error: 'This is a preview, so nothing is saved or sent. Use the live site for that.' }];
}
