// Local only: runs the site with a stand-in for Google, so sign-in can be tried without a client ID.
// /fake-google?email=…&nonce=… returns a signed answer the local server accepts.
import { generateKeyPair, SignJWT } from 'jose';
import { useKeysForTests } from '../server/auth.js';
import { configureTestDatabase } from './test-db.js';
if (process.env.VERCEL) throw new Error('Never run this on the real site.');
if (!configureTestDatabase()) throw new Error('Start with sh scripts/testdb.sh node scripts/dev-google.js');
const { server } = await import('./dev.js');
process.env.GOOGLE_CLIENT_ID = 'local-test';
const { publicKey, privateKey } = await generateKeyPair('RS256'); useKeysForTests(publicKey);
const [app] = server.listeners('request'); server.removeAllListeners('request');
server.on('request', async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname !== '/fake-google') return app(req, res);
  res.end(await new SignJWT({ sub: u.searchParams.get('email').toLowerCase(), email: u.searchParams.get('email'), email_verified: true, nonce: u.searchParams.get('nonce') }).setProtectedHeader({ alg: 'RS256' }).setIssuer('https://accounts.google.com').setAudience('local-test').setIssuedAt().setExpirationTime('5m').sign(privateKey));
});
server.listen(process.env.PORT || 3000, '127.0.0.1');
