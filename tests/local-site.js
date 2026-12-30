// Browser tests that change accounts or saved work must start on this computer.
export function localSite(base = process.env.BASE || 'http://localhost:3457/') {
  const url = new URL(base);
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Use a local GlassBound test server, e.g. BASE=http://localhost:3457/');
  }
  return url.href;
}
