// The filling logo and the graphs on the home page. Numbers come from homeStats() in model.js.
import { COMPETITION } from './model.js';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const date = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const DAY = 864e5, num = n => n.toLocaleString();

// ---- The logo with its gaps closed. It fills from the base up, and the top of the fill curves like liquid. ----
const SHAPE = '<path d="M12 10 50 21.8 88 10 75 50 50 61 25 50Z" stroke-width="4" stroke-linejoin="round"/><path d="M43 57H57V80H43z" stroke="none"/><rect x="24" y="79" width="52" height="14" rx="5" stroke="none"/>';
// The top of the fill is a meniscus: flat in the middle, curling up at the walls. This is where its middle sits when
// 0, 1/40, 2/40 ... of the logo's area is filled, so half the questions is half the blue.
const LEVELS = [100, 91.7, 89.9, 88.1, 86.3, 84.5, 82.6, 80.6, 76, 69.3, 62.6, 57.4, 54.9, 53, 51.3, 49.6, 48, 46.4, 44.8, 43.2, 41.7, 40.2, 38.7, 37.2, 35.8, 34.4, 33, 31.6, 30.2, 28.9, 27.6, 26.3, 25, 23.7, 22.4, 21.2, 20, 18.7, 17.3, 15.6, 7];
function surface(share) {
  const at = Math.max(0, Math.min(1, share)) * 40, i = Math.min(39, Math.floor(at));
  const y = LEVELS[i] + (LEVELS[i + 1] - LEVELS[i]) * (at - i);
  return `M0 ${y - 5}C22 ${y - 4} 26 ${y} 50 ${y}S78 ${y - 4} 100 ${y - 5}V130H0z`;
}
let shown = null; // what the logo last showed, so finishing a set visibly raises it
export function glass(share, note = 'Fills as you learn questions') {
  const pct = !share ? '0%' : share < .01 ? 'Under 1%' : Math.floor(share * 100) + '%';
  return `<figure class="cup"><svg class="glass" viewBox="8 6 84 89" aria-hidden="true"><defs><clipPath id="level"><path d="${surface(shown ?? share)}"/></clipPath></defs><g class="empty-g">${SHAPE}</g><g class="full-g" clip-path="url(#level)">${SHAPE}</g></svg><figcaption><b>${pct} Full</b>${note}</figcaption></figure>`;
}
export function pour(share) {
  const from = shown ?? share, path = document.querySelector('#level path'); shown = share;
  if (!path) return;
  if (from === share || matchMedia('(prefers-reduced-motion:reduce)').matches) { path.setAttribute('d', surface(share)); return; }
  const t0 = performance.now();
  const step = t => { const k = Math.min(1, Math.max(0, (t - t0) / 900)), e = 1 - (1 - k) ** 3; path.setAttribute('d', surface(from + (share - from) * e)); if (k < 1 && path.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

// ---- Graphs ----
const T = 28, B = 30;
const text = (x, y, s, a = 'middle', c = '') => `<text x="${x}" y="${y}" text-anchor="${a}"${c ? ` class="${c}"` : ''}>${esc(s)}</text>`;
const dot = (x, y, c = 'dot') => `<circle class="${c}" cx="${x}" cy="${y}" r="5"/>`;

// Percentages over time. list: [{ at: 0 to 1 across, k, n, when, tip }], oldest first.
function percents(list, w, ht) {
  const l = 46, r = 48, y = p => T + (ht - T - B) * (1 - p), share = d => Math.round(d.k / d.n * 100) + '%', first = list[0], last = list[list.length - 1];
  const pts = list.map(d => ({ x: l + (w - l - r) * d.at, y: y(d.k / d.n), tip: `${d.tip}: ${share(d)}, ${d.k} of ${d.n} right` })), a = pts[0], z = pts[pts.length - 1];
  return { pts, svg: [0, .5, 1].map(p => `<line class="rule" x1="${l}" x2="${w - r}" y1="${y(p)}" y2="${y(p)}"/>${text(l - 8, y(p) + 5, p * 100 + '%', 'end')}`).join('')
    + `<path class="ln" d="M${pts.map(p => p.x + ' ' + p.y).join('L')}"/>${pts.map(p => dot(p.x, p.y)).join('')}`
    + text(a.x, a.y - 13, share(first), 'middle', 'big') + text(z.x + 11, z.y + 5, share(last), 'start', 'big')
    + text(a.x, ht - 6, first.when) + (last.when !== first.when ? text(z.x, ht - 6, last.when) : '') };
}
const weekly = (h, w, ht) => { const W = h.weeks, first = W[0].week, span = W[W.length - 1].week - first; return percents(W.map(d => ({ at: (d.week - first) / span, k: d.k, n: d.n, when: date(d.week), tip: `Week of ${date(d.week)}` })), w, ht); };
// Evenly spaced, since two tests can share a day.
const tests = (h, w, ht) => percents(h.tests.map((t, i) => ({ at: i / (h.tests.length - 1), k: t.k, n: t.of, when: date(t.at), tip: date(t.at) })), w, ht);

function finish(h, w, ht) {
  const over = h.daysLeft <= 0, start = h.days.length ? h.days[0].day : h.today, end = over ? h.today + DAY : h.today + h.daysLeft * DAY;
  const l = 46, r = 10, x = t => l + (w - l - r) * (t - start) / (end - start), y = n => T + (ht - T - B) * (1 - n / h.total);
  const D = [...h.days]; if (D[D.length - 1]?.day !== h.today) D.push({ day: h.today, learned: h.learned, answered: 0 });
  const pts = D.map(d => ({ x: x(d.day), y: y(d.learned), tip: `${d.day === h.today ? 'Today' : date(d.day)}: ${d.learned} learned` }));
  const now = pts[pts.length - 1], line = pts.map(p => p.x + ' ' + p.y).join('L');
  let s = `<line class="rule" x1="${l}" x2="${w - r}" y1="${y(h.total)}" y2="${y(h.total)}"/><line class="axis" x1="${l}" x2="${w - r}" y1="${y(0)}" y2="${y(0)}"/>${text(l - 8, y(h.total) + 5, num(h.total), 'end')}${text(l - 8, y(0) + 5, 0, 'end')}`
    + `<path class="ar" d="M${line}V${y(0)}H${pts[0].x}z"/><path class="ln" d="M${line}"/>`;
  if (h.projected !== null && !over) {
    // On pace to finish early: the dotted line reaches the top on that day, then stays there.
    const hit = h.pace > 0 ? h.today + (h.total - h.learned) / h.pace * DAY : Infinity, ex = x(end), ey = y(h.projected);
    s += `<path class="ln go" d="M${now.x} ${now.y}${hit < end ? `L${x(hit)} ${y(h.total)}` : ''}L${ex} ${ey}"/>${dot(ex, ey, 'dot open')}`;
    if (h.projected < h.total && ex - now.x > 100) s += text(ex + 4, ey > T + 24 ? ey - 13 : ey + 28, 'about ' + num(h.projected), 'end', 'big');
    for (let t = h.today + 7 * DAY; t < end; t += 7 * DAY) { const n = Math.max(0, Math.min(h.total, h.learned + h.pace * (t - h.today) / DAY)); pts.push({ x: x(t), y: y(n), tip: `${date(t)}: about ${Math.round(n)} at this pace` }); }
    pts.push({ x: ex, y: ey, tip: `${COMPETITION.level}: about ${h.projected} at this pace` });
  }
  // Too early to know a pace: show the line that gets there instead.
  if (h.projected === null && !over && h.learned < h.total) {
    const ex = x(end), need = Math.ceil((h.total - h.learned) / h.daysLeft);
    s += `<path class="ln go" d="M${now.x} ${now.y}L${ex} ${y(h.total)}"/>${dot(ex, y(h.total), 'dot open')}`;
    for (let t = h.today + 7 * DAY; t < end; t += 7 * DAY) { const n = h.learned + (h.total - h.learned) * (t - h.today) / (end - h.today); pts.push({ x: x(t), y: y(n), tip: `${date(t)}: ${num(Math.round(n))} at ${need} a day` }); }
    pts.push({ x: ex, y: y(h.total), tip: `${COMPETITION.level}: all ${num(h.total)}` });
  }
  s += dot(now.x, now.y);
  if (now.x > l + 90) s += text(now.x - 8, now.y - 12, h.learned + ' now', 'end', 'big');
  if (now.x > l + 80) s += text(l, ht - 6, date(start), 'start');
  s += now.x > l + 80 ? text(Math.min(now.x, w - r - (over ? 20 : 0)), ht - 6, 'Today') : text(l, ht - 6, 'Today', 'start');
  if (!over && ex2(x(end), now.x)) s += text(w - r, ht - 6, COMPETITION.level, 'end');
  return { pts, svg: s };
}
const ex2 = (a, b) => a - b > 70;

function paceLine(h) {
  if (h.learned >= h.total) return `You've learned all ${num(h.total)}`;
  if (h.daysLeft <= 0) return `You learned ${num(h.learned)} of ${num(h.total)}`;
  const need = Math.ceil((h.total - h.learned) / h.daysLeft), each = `Learning ${need} a day on average gets you all ${num(h.total)}`;
  if (h.projected === null) return each;
  if (h.projected >= h.total) return `At this pace, you'll learn all ${num(h.total)} by ${date(h.today + Math.ceil((h.total - h.learned) / h.pace) * DAY)}`;
  if (h.pace <= 0) return `No new ones lately. ${each}`;
  return `At this pace, about ${num(h.projected)} of ${num(h.total)}. Learning ${need} a day on average gets you there`;
}

const rows = (h, mark, count, say) => `<ul class="tp">${h.topics.map(t => `<li><button data-start="mixed" data-n="10" data-ia="${esc(t.ia)}" title="Practice 10 on ${esc(t.ia)}" aria-label="${esc(say(t))} Practice 10."><b>${esc(t.ia)}</b>${mark(t)}<span>${count(t)} of ${t.n}</span></button></li>`).join('')}</ul>`;
const bar = t => `<i class="bar"><i style="width:${t.first / t.n * 100}%"></i></i>`;
function change(t) {
  const a = t.first / t.n * 100, b = t.latest / t.n * 100;
  return `<i class="db"><u style="left:${Math.min(a, b)}%;width:${Math.abs(b - a)}%"></u><i class="a" style="left:${a}%"></i><i style="left:${b}%"></i></i>`;
}
const CHARTS = { weekly, finish, tests };
const chart = (id, label) => `<div class="gfx" data-chart="${id}" tabindex="0" role="img" aria-label="${esc(label)}"></div>`;

// On Progress: how practice tests went, one after another.
export function testScores(list) {
  const last = list[list.length - 1], best = Math.max(...list.map(t => t.pct));
  return ['Practice tests', list.length > 1 ? `Latest ${last.pct}%, best ${best}%` : `${last.pct}% on ${date(last.at)}. Take another to see your scores over time.`, list.length > 1 ? chart('tests', `Practice test scores, from ${list[0].pct}% to ${last.pct}%.`) : ''];
}
// The graphs on Home, one widget each. Only ones with something to show are filled in.
// exam: the topics worth the most at State, [{ ia, items }], for someone without enough answers to rank their own.
export function graphs(h, exam) {
  const share = w => Math.round(w.k / w.n * 100) + '%', W = h.weeks, weak = h.topics.length && h.topics.length >= Math.min(3, exam.length), top = Math.max(...exam.map(t => t.items));
  const card = (q, sub, body) => `<div class="ev"><section><h2>${q}</h2><p class="s">${sub}</p>${body}</section></div>`;
  return {
    pace: h.daysLeft > 0 || h.days.length > 1 ? card(h.daysLeft > 0 ? `Will I finish before ${COMPETITION.level}?` : 'How much did I learn?', paceLine(h), chart('finish', `${h.learned} of ${h.total} questions learned so far.`)) : '',
    topics: weak ? card('Which topics are weak?', 'Right on the first try. Pick one to practice, or <a href="#topics">see every topic</a>', rows(h, bar, t => t.first, t => `${t.ia}: ${t.first} of ${t.n} right on the first try.`))
      : exam.length ? card("What's on the exam the most?", `Out of 100 questions at ${COMPETITION.level}. Pick one to practice, or <a href="#topics">see every topic</a>`, `<ul class="tp">${exam.map(t => `<li><button data-start="adaptive" data-n="10" data-ia="${esc(t.ia)}" aria-label="${esc(`${t.ia}: ${t.items} of 100. Practice 10.`)}"><b>${esc(t.ia)}</b><i class="bar"><i style="width:${t.items / top * 100}%"></i></i><span>${t.items}</span></button></li>`).join('')}</ul>`) : '',
    trend: W.length > 1 ? card('Is my score going up?', 'Right on the first try, each week', chart('weekly', `First-try score by week, from ${share(W[0])} to ${share(W[W.length - 1])}.`)) : '',
    reviewed: h.topics.some(t => t.again) ? card('Did reviewing help?', '<span class="k"><span><i class="a"></i>First try</span><span><i></i>Latest try</span></span>', rows(h, change, t => t.latest, t => `${t.ia}: ${t.first} of ${t.n} right on the first try, ${t.latest} on the latest.`)) : '',
  };
}

// Draw each graph at the size it really has, and show the exact number for the nearest point.
let watch = null;
export function drawGraphs(h) {
  watch?.disconnect();
  const all = [...document.querySelectorAll('.gfx')]; if (!all.length) return;
  const draw = el => {
    const w = el.clientWidth, ht = w < 420 ? 200 : 236; if (!w || el.w === w) return; el.w = w;
    const { svg, pts } = CHARTS[el.dataset.chart](h, w, ht); el.pts = pts;
    el.innerHTML = `<svg width="${w}" height="${ht}" aria-hidden="true">${svg}<g class="hit" hidden><line y1="${T}" y2="${ht - B}"/><circle r="6.5"/></g></svg><p class="tip" role="status" hidden></p>`;
  };
  const show = (el, i) => {
    const g = el.querySelector('.hit'), tip = el.querySelector('.tip'), p = el.pts[i]; el.at = i;
    g.toggleAttribute('hidden', !p); tip.hidden = !p; if (!p) return;
    g.firstChild.setAttribute('x1', p.x); g.firstChild.setAttribute('x2', p.x);
    g.lastChild.setAttribute('cx', p.x); g.lastChild.setAttribute('cy', p.y);
    tip.textContent = p.tip; const half = tip.offsetWidth / 2;
    tip.style.left = Math.max(half, Math.min(el.w - half, p.x)) + 'px'; tip.style.top = (p.y > 74 ? p.y - 48 : p.y + 16) + 'px';
  };
  const near = (el, e) => { const x = e.clientX - el.getBoundingClientRect().left; let b = 0; el.pts.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(el.pts[b].x - x)) b = i; }); show(el, b); };
  all.forEach(el => {
    draw(el);
    el.onpointermove = el.onpointerdown = e => near(el, e);
    el.onpointerleave = e => { if (e.pointerType === 'mouse') show(el, -1); };
    el.onblur = () => show(el, -1);
    el.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(el, Math.max(0, Math.min(el.pts.length - 1, (el.at >= 0 ? el.at : d > 0 ? -1 : el.pts.length) + d))); } };
  });
  watch = new ResizeObserver(l => l.forEach(e => draw(e.target))); all.forEach(el => watch.observe(el));
}
