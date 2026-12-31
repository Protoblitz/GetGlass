// Local stand-in for Vercel: static files from public/ plus the API, with the same headers.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, normalize, join } from 'node:path';
import handler from '../server/app.js';
import { configureTestDatabase } from './test-db.js';
const inheritedDatabase = Boolean(process.env.DATABASE_URL);
if (!configureTestDatabase() && inheritedDatabase) {
  throw new Error('Local development ignores DATABASE_URL. Unset it for guest mode or run sh scripts/testdb.sh npm run dev');
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const headers = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url))).headers[0].headers;
export const server = createServer(async (req, res) => {
  for (const h of headers) res.setHeader(h.key, h.value);
  if (req.url.startsWith('/api')) return handler(req, res);
  const p = normalize(new URL(req.url, 'http://x').pathname.replace(/\/$/, '/index.html'));
  try { const b = await readFile(join('public', p)); res.setHeader('Content-Type', TYPES[extname(p)] || 'application/octet-stream'); res.end(b); }
  catch { res.statusCode = 404; res.end('Not found'); }
});
if (process.argv[1]?.endsWith('dev.js')) { const port = process.env.PORT || 3000; server.listen(port, () => console.log('http://localhost:' + port)); }
