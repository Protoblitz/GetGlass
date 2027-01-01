// A square picture of a test score, to send to a friend or post. It carries the score and the site, never a name.
const LOGO = 'M2 3l14 4 14-4-6 15-6 3v5h6a2 2 0 010 4H8a2 2 0 010-4h6v-5l-6-3z';

// Splits text to fit a width, at most two lines.
function lines(ctx, text, width) {
  const out = [''];
  for (const word of String(text).split(' ')) {
    const next = out.at(-1) ? `${out.at(-1)} ${word}` : word;
    if (ctx.measureText(next).width <= width || !out.at(-1)) out[out.length - 1] = next; else out.push(word);
  }
  return out.length > 2 ? [out[0], `${out[1]}…`] : out;
}
export function drawScore({ right, of, name, best, site }) {
  const c = document.createElement('canvas'); c.width = c.height = 1080;
  const x = c.getContext('2d'), font = (size, weight = 600) => { x.font = `${weight} ${size}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`; };
  const say = (text, y, size, color, weight) => { font(size, weight); x.fillStyle = color; for (const [i, line] of lines(x, text, 920).entries()) x.fillText(line, 540, y + i * size * 1.25); };
  x.fillStyle = '#0B1026'; x.fillRect(0, 0, 1080, 1080);
  x.textAlign = 'center';
  x.save(); x.translate(476, 90); x.scale(4, 4); x.fillStyle = '#4DA3FF'; x.fill(new Path2D(LOGO)); x.restore();
  say('GetGlass', 300, 44, '#F5F5F7', 700);
  say(`${Math.round(right / of * 100)}%`, 560, 240, '#F5F5F7', 800);
  say(`${right} of ${of} right`, 660, 48, '#A1A1A6');
  say(name, 750, 40, '#F5F5F7', 700);
  if (best) say(`Strongest: ${best}`, 880, 36, '#4DA3FF');
  say(`Can you beat it? ${site}`, 1010, 34, '#A1A1A6');
  return c;
}
// The phone's share sheet where there is one, otherwise a download.
export async function shareScore(score, toast) {
  const blob = await new Promise(r => drawScore(score).toBlob(r, 'image/png'));
  const file = new File([blob], 'getglass-score.png', { type: 'image/png' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('Sharing did not work.', true); }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast('Score card downloaded.');
}
