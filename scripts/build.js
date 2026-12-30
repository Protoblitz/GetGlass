// Copies the browser libraries we host ourselves into public/vendor, then writes public/sw.js.
import { cpSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
mkdirSync('public/vendor', { recursive: true });
for (const [from, to] of [
  ['pdfjs-dist/build/pdf.min.mjs', 'pdf.min.mjs'],
  ['pdfjs-dist/build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'],
  ['xlsx/dist/xlsx.full.min.js', 'xlsx.full.min.js'],
  ['@fontsource-variable/literata/files/literata-latin-wght-normal.woff2', 'literata.woff2'],
]) cpSync(`node_modules/${from}`, `public/vendor/${to}`);

// Everything needed to open and practice with no signal. The file readers for imports are left out (2.3 MB).
const list = dir => readdirSync('public/' + dir, { withFileTypes: true }).filter(f => f.isFile()).map(f => dir + f.name);
const paths = [...list(''), ...list('js/'), 'vendor/literata.woff2'].filter(p => !['sw.js', 'js/sheet-worker.js'].includes(p) && !p.split('/').pop().startsWith('.')).sort();
const files = Object.fromEntries(paths.map(p => ['/' + (p === 'index.html' ? '' : p), 'sha256-' + createHash('sha256').update(readFileSync('public/' + p)).digest('base64')]));
const version = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 12);
writeFileSync('public/sw.js', process.env.OFFLINE === 'off' ? readFileSync('scripts/sw-off.js')
  : readFileSync('scripts/sw.js', 'utf8').replace('__VERSION__', version).replace('__FILES__', () => JSON.stringify(files, null, 1)));
