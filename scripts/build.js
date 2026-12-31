// Hash the public study files so a change to any one of them refreshes the offline cache.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const list = dir => readdirSync('public/' + dir, { withFileTypes: true }).filter(f => f.isFile()).map(f => dir + f.name);
const paths = [...list(''), ...list('js/')].filter(p => p !== 'sw.js' && !p.split('/').pop().startsWith('.')).sort();
const files = Object.fromEntries(paths.map(p => ['/' + (p === 'index.html' ? '' : p), 'sha256-' + createHash('sha256').update(readFileSync('public/' + p)).digest('base64')]));
const version = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 12);
writeFileSync('public/sw.js', process.env.OFFLINE === 'off' ? readFileSync('scripts/sw-off.js')
  : readFileSync('scripts/sw.js', 'utf8').replace('__VERSION__', version).replace('__FILES__', () => JSON.stringify(files, null, 1)));
