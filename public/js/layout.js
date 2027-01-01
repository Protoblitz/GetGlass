// The Home grid: where each widget sits and how big it is. Positions are whole cells, so things always line up.
// Pure, so it can be tested. A layout is [{ id, x, y, w, h }]; wide screens have 4 columns and phones 2, each arranged on its own.
export const WIDGETS = {
  today: { title: 'Today', min: [2, 2], at: [0, 0, 3, 2] },
  glass: { title: 'Your Glass', min: [1, 2], at: [3, 0, 1, 2] },
  sets: { title: 'Pick Up Where You Left Off', min: [2, 1], at: [0, 2, 4, 1] },
  quick: { title: 'Quick Study', min: [1, 1], at: [0, 3, 2, 1] },
  week: { title: 'This Week', min: [1, 1], at: [2, 3, 2, 1] },
  score: { title: 'Predicted Score', min: [1, 1], at: [0, 4, 2, 1] },
  streak: { title: 'Streak', min: [1, 1], at: [2, 4, 1, 1] },
  countdown: { title: 'Countdown', min: [1, 1], at: [3, 4, 1, 1] },
  pace: { title: 'Your Pace', min: [2, 2], at: [0, 5, 2, 2], graph: true },
  topics: { title: 'Topics', min: [2, 2], at: [2, 5, 2, 2], graph: true },
  trend: { title: 'Score by Week', min: [2, 2], at: [0, 7, 2, 2], graph: true },
  reviewed: { title: 'Did Reviewing Help?', min: [2, 2], at: [2, 7, 2, 2], graph: true },
};
const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (p, cols) => { const w = Math.min(cols, Math.max(1, p.w)); return { id: p.id, w, h: Math.max(1, p.h), x: Math.max(0, Math.min(cols - w, p.x)), y: Math.max(0, Math.min(200, p.y)) }; };
// Like a phone's home screen: each widget, in order, takes the first free place from the top, so gaps fill themselves.
export function pack(list, cols) {
  const done = [];
  for (const p of list) {
    let q; for (let y = 0; !q; y++) for (let x = 0; x <= cols - p.w; x++) { const at = { ...p, x, y }; if (!done.some(d => hits(at, d))) { q = at; break; } }
    done.push(q);
  }
  return done;
}
const order = list => [...list].sort((a, b) => a.y - b.y || a.x - b.x);
// Puts `item` wherever in the order lands it closest to x, y. The others flow around it.
function place(layout, item, x, y, cols) {
  const sorted = order(layout), was = sorted.findIndex(p => p.id === item.id), others = sorted.filter(p => p.id !== item.id);
  let best, score = Infinity;
  for (let i = 0; i <= others.length; i++) {
    const out = pack([...others.slice(0, i), item, ...others.slice(i)], cols), at = out.find(p => p.id === item.id);
    const far = Math.hypot(at.x - x, at.y - y) + Math.abs(i - was) / 1000; // a tie changes as little as it can
    if (far < score) { best = out; score = far; }
  }
  return best;
}
function starting(cols) {
  if (cols === 4) return Object.entries(WIDGETS).map(([id, { at: [x, y, w, h] }]) => ({ id, x, y, w, h }));
  let x = 0, y = 0, tall = 1; const out = [];
  for (const p of starting(4).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const w = p.id !== 'glass' && p.w === 1 ? 1 : 2, h = p.h;
    if (x + w > cols) { x = 0; y += tall; tall = 1; }
    out.push({ id: p.id, x, y, w, h }); x += w; tall = Math.max(tall, h);
  }
  return out;
}
// What was saved, made safe: unknown widgets dropped, new ones added at the bottom, nothing overlapping or off the grid.
export function normalize(saved, cols) {
  const base = starting(cols); if (!Array.isArray(saved) || !saved.length) return pack(order(base.map(p => inside(p, cols))), cols);
  const seen = new Set(), out = [];
  for (const p of saved) if (WIDGETS[p?.id] && !seen.has(p.id) && [p.x, p.y, p.w, p.h].every(Number.isInteger)) { seen.add(p.id); out.push(inside(p, cols)); }
  let y = Math.max(0, ...out.map(p => p.y + p.h));
  for (const p of base) if (!seen.has(p.id)) { out.push(inside({ ...p, x: 0, y }, cols)); y += p.h; }
  return pack(order(out), cols);
}
export function move(layout, id, x, y, cols) {
  const p = inside({ ...layout.find(p => p.id === id), x, y }, cols);
  return place(layout, p, p.x, p.y, cols);
}
// One place earlier (-1) or later (1) in the order, for the keyboard and the arrow buttons.
export function step(layout, id, by, cols) {
  const sorted = order(layout), was = sorted.findIndex(p => p.id === id), others = sorted.filter(p => p.id !== id), now = JSON.stringify(pack(sorted, cols).find(p => p.id === id));
  for (let i = was + by; i >= 0 && i <= others.length; i += by) {
    const out = pack([...others.slice(0, i), sorted[was], ...others.slice(i)], cols);
    if (JSON.stringify(out.find(p => p.id === id)) !== now) return out;
  }
  return sorted;
}
export const MAX_H = 4;
// The size nearest the one asked for that this widget can be.
export function sizeFor(id, w, h, cols) {
  const [minW, minH] = WIDGETS[id].min;
  return [Math.min(cols, Math.max(Math.min(minW, cols), Math.round(w))), Math.min(MAX_H, Math.max(minH, Math.round(h)))];
}
export function resize(layout, id, w, h, cols) {
  const [wide, tall] = sizeFor(id, w, h, cols), p = inside({ ...layout.find(p => p.id === id), w: wide, h: tall }, cols);
  return place(layout, p, p.x, p.y, cols);
}
// A corner ('nw', 'ne', 'sw' or 'se') dragged by dw columns and dh rows. The opposite corner stays put, unless the widget would leave the grid.
export function stretch(layout, id, corner, dw, dh, cols) {
  const was = layout.find(p => p.id === id), left = corner[1] === 'w', top = corner[0] === 'n';
  // A widget can't grow upward past the first row.
  const tall = was.h + (top ? -dh : dh), [w, h] = sizeFor(id, was.w + (left ? -dw : dw), top ? Math.min(tall, was.y + was.h) : tall, cols);
  const x = Math.max(0, Math.min(cols - w, left ? was.x + was.w - w : was.x)), y = Math.max(0, top ? was.y + was.h - h : was.y);
  return place(layout, inside({ ...was, x, y, w, h }, cols), x, y, cols);
}
// What is actually on show, packed: a widget that is off or empty leaves no hole.
export const compact = (shown, cols) => pack(order(shown), cols);
