// Google sign-in checks and login cookies. Login tokens are stored only as hashes.
import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export const sha256 = s => createHash('sha256').update(String(s)).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

let keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
export const useKeysForTests = k => { keys = k; }; // only tests and the local dev script call this

// The subject identifies the Google account even if its address changes.
export async function googleIdentity(credential, nonce) {
  const audience = process.env.GOOGLE_CLIENT_ID;
  if (!audience || !nonce) return null;
  try {
    const { payload } = await jwtVerify(String(credential || ''), keys, { audience, issuer: ['https://accounts.google.com', 'accounts.google.com'], algorithms: ['RS256'], requiredClaims: ['exp', 'nonce', 'email', 'sub'] });
    if (payload.nonce !== sha256(nonce) || payload.email_verified !== true || typeof payload.email !== 'string') return null;
    if (typeof payload.sub !== 'string' || !/^[!-~]{1,255}$/.test(payload.sub)) return null;
    return { email: payload.email.toLowerCase(), subject: payload.sub };
  } catch (e) {
    if (/^ERR_J(WT|WS|OSE)|^ERR_JWKS_NO_MATCHING_KEY/.test(e.code || '') && e.code !== 'ERR_JWKS_TIMEOUT') return null;
    throw e; // Google's keys couldn't be fetched: that's our problem, not a bad sign-in
  }
}

// Gmail ignores dots and anything after a plus sign, so the list does too.
export function sameInbox(email) {
  const [name, host] = email.toLowerCase().split('@');
  return host === 'gmail.com' || host === 'googlemail.com' ? name.split('+')[0].replaceAll('.', '') + '@gmail.com' : `${name}@${host}`;
}

export const LOGIN_DAYS = 90;
export const IDLE_SECONDS = 60 * 60;
const secure = () => (process.env.VERCEL ? '; Secure' : '');
export const LOGIN = 'study_login', NONCE = 'study_nonce';
export const cookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax${seconds == null ? '' : '; Max-Age=' + seconds}${secure()}`;
export function readCookie(header, name) {
  const m = String(header || '').match(new RegExp(`(?:^|;\\s*)${name}=([A-Za-z0-9_-]+)`));
  return m ? m[1] : null;
}
