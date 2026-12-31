// Draws the Home grid and lets it be rearranged: drag a widget, or use its arrow buttons; change its size; take it off or put it back.
import { WIDGETS, compact, move, normalize, resize, sizesFor } from './layout.js';

const WIDE = '(min-width: 700px)';
export function makeBoard({ S, $, esc, save, redraw }) {
  let editing = false;
  const cols = () => matchMedia(WIDE).matches ? 4 : 2, key = () => cols() === 4 ? 'wide' : 'narrow';
  const stored = () => S.meta.settings.board || {};
  const layout = () => normalize(stored()[key()], cols());
  const off = () => new Set((stored().off || []).filter(id => WIDGETS[id]));
  const keep = change => { const board = { ...stored(), ...change }; S.meta.settings.board = board; save(board); };
  const place = p => `--x:${p.x + 1};--y:${p.y + 1};--w:${p.w};--h:${p.h}`;

  // parts: { id: html }. A widget with nothing to say is left out, except while editing.
  function html(parts) {
    const hidden = off(), all = layout().filter(p => !hidden.has(p.id) && p.id in parts);
    const shown = editing ? all : compact(all.filter(p => parts[p.id]));
    const tools = p => `<div class="tools" role="group" aria-label="Arrange ${WIDGETS[p.id].title}"><button type="button" class="grab" data-grab="${p.id}" aria-label="Drag ${WIDGETS[p.id].title}. Arrow keys move it">⠿ ${WIDGETS[p.id].title}</button>
      <span>${[['←', -1, 0, 'left'], ['↑', 0, -1, 'up'], ['↓', 0, 1, 'down'], ['→', 1, 0, 'right']].map(([t, dx, dy, l]) => `<button type="button" class="nudge" data-step="${p.id}" data-dx="${dx}" data-dy="${dy}" aria-label="Move ${l}">${t}</button>`).join('')}
      <button type="button" data-size="${p.id}" aria-label="Change size, now ${p.w} by ${p.h}">${p.w}×${p.h}</button><button type="button" data-drop="${p.id}" aria-label="Remove ${WIDGETS[p.id].title}">✕</button></span></div>`;
    const gone = [...hidden].filter(id => id in parts);
    return `<div class="boardbar">${editing ? `<span class="muted small">Drag a widget to move it. ${cols() === 4 ? 'Wide screens' : 'Phones'} keep their own layout.</span><button type="button" class="link" id="breset">Reset</button><button type="button" class="btn small primary" id="bdone">Done</button>` : '<button type="button" class="link" id="bedit">Customize Home</button>'}</div>
      ${editing && gone.length ? `<div class="chips tray" role="group" aria-label="Add a widget">${gone.map(id => `<button type="button" class="chip" data-add="${id}">+ ${WIDGETS[id].title}</button>`).join('')}</div>` : ''}
      <div class="board${editing ? ' editing' : ''}">${shown.map(p => `<section class="w w-${p.id}" data-w="${p.id}" style="${place(p)}">${editing ? tools(p) : ''}<div class="wbody"${editing ? ' inert' : ''}>${parts[p.id] || '<p class="muted">Nothing to show yet.</p>'}</div></section>`).join('')}</div>`;
  }
  // Moves the boxes without redrawing them, so a drag keeps hold.
  const paint = list => list.forEach(p => { const el = document.querySelector(`[data-w="${p.id}"]`); if (el) el.style.cssText = place(p); });
  const commit = list => keep({ [key()]: list });
  const again = focus => { const y = scrollY; redraw(); scrollTo(0, y); if (focus) $(focus)?.focus({ preventScroll: true }); };
  function bind() {
    const on = (sel, fn) => document.querySelectorAll(sel).forEach(b => b.onclick = () => fn(b));
    on('#bedit', () => { editing = true; again('#bdone'); });
    on('#bdone', () => { editing = false; again('#bedit'); });
    on('#breset', () => { keep({ [key()]: null, off: [] }); again('#bdone'); });
    on('[data-add]', b => { const o = off(); o.delete(b.dataset.add); keep({ off: [...o] }); again(`[data-grab="${b.dataset.add}"]`); });
    on('[data-drop]', b => { keep({ off: [...off().add(b.dataset.drop)] }); again(`[data-add="${b.dataset.drop}"]`); });
    on('[data-size]', b => {
      const id = b.dataset.size, list = layout(), p = list.find(p => p.id === id), sizes = sizesFor(id, cols()), i = sizes.findIndex(([w, h]) => w === p.w && h === p.h), [w, h] = sizes[(i + 1) % sizes.length];
      commit(resize(list, id, w, h, cols())); again(`[data-size="${id}"]`);
    });
    const step = (id, dx, dy, focus) => { const list = layout(), p = list.find(p => p.id === id); commit(move(list, id, p.x + dx, p.y + dy, cols())); again(focus); };
    on('[data-step]', b => step(b.dataset.step, +b.dataset.dx, +b.dataset.dy, `[data-step="${b.dataset.step}"][data-dx="${b.dataset.dx}"][data-dy="${b.dataset.dy}"]`));
    document.querySelectorAll('[data-grab]').forEach(grip => {
      const id = grip.dataset.grab;
      grip.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); step(id, ...d, `[data-grab="${id}"]`); } };
      grip.onpointerdown = e => {
        e.preventDefault(); grip.setPointerCapture(e.pointerId);
        const board = document.querySelector('.board'), box = document.querySelector(`[data-w="${id}"]`), from = layout(), start = box.getBoundingClientRect(), grabX = e.clientX - start.left, grabY = e.clientY - start.top;
        let next = from; box.classList.add('dragging');
        grip.onpointermove = ev => {
          const b = board.getBoundingClientRect(), style = getComputedStyle(board), gap = parseFloat(style.columnGap) || 0, wide = (b.width - gap * (cols() - 1)) / cols();
          const x = Math.round((ev.clientX - grabX - b.left) / (wide + gap));
          const top = ev.clientY - grabY - b.top, tracks = style.gridTemplateRows.split(' ').map(parseFloat).filter(n => n > 0);
          let y = 0, at = 0; while (y < tracks.length && at + tracks[y] / 2 < top) at += tracks[y++] + gap;
          if (y === tracks.length && top > at) y += Math.round((top - at) / ((parseFloat(style.gridAutoRows.replace('minmax(', '')) || 120) + gap));
          next = move(from, id, x, y, cols()); paint(next);
          if (ev.clientY > innerHeight - 60) scrollBy(0, 14); else if (ev.clientY < 60) scrollBy(0, -14);
        };
        grip.onpointerup = grip.onpointercancel = ev => { grip.onpointermove = grip.onpointerup = grip.onpointercancel = null; box.classList.remove('dragging'); if (ev.type === 'pointerup') commit(next); again(`[data-grab="${id}"]`); };
      };
    });
  }
  matchMedia(WIDE).addEventListener('change', () => { if (document.querySelector('.board')) redraw(); });
  return { html, bind, stop: () => { editing = false; } };
}
