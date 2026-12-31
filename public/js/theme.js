// Runs before the page draws, so a saved light or dark choice never flashes the other one.
const saved = localStorage.getItem('study-theme');
if (saved) document.documentElement.dataset.theme = saved;
try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem('study-look')) || {})) if (v) document.documentElement.dataset[k] = v; } catch (e) { /* the default look */ }
// Computers show the plain cup in the tab. Phones and tablets show the white cup on blue, like their home screen icon.
// An iPad calls itself a Mac, but only the iPad has a touch screen.
if (/Android|iPhone|iPad/.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) {
  document.querySelectorAll('link[rel="icon"]').forEach(l => {
    const svg = l.type === 'image/svg+xml';
    l.setAttribute('sizes', svg ? 'any' : '96x96');
    l.href = svg ? '/icon-touch.svg' : '/icon-touch.png';
  });
}
