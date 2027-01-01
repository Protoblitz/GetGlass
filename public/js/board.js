// Draws the Home grid and lets it be rearranged: drag a widget, or use its arrow buttons; change its size; take it off or put it back.
import { WIDGETS, compact, move, normalize, resize, step, stretch } from './layout.js';

const WIDE = '(min-width: 700px)';
export function makeBoard({ S, $, esc, save, redraw }) {
  let editing = false, picked = '', present = new Set(); // picked: the widget whose arrow buttons are open
  const cols = () => matchMedia(WIDE).matches ? 4 : 2, key = () => cols() === 4 ? 'wide' : 'narrow';
  const stored = () => S.meta.settings.board || {};
  const layout = () => normalize(stored()[key()], cols());
  const off = () => new Set((stored().off || []).filter(id => WIDGETS[id]));
  const keep = change => { const board = { ...stored(), ...change }; S.meta.settings.board = board; save(board); };
  const place = p => `--x:${p.x + 1};--y:${p.y + 1};--w:${p.w};--h:${p.h}`;

  // parts: { id: html }. A widget with nothing to say is left out, except while editing.
  function html(parts) {
    const hidden = off(), all = layout().filter(p => !hidden.has(p.id) && p.id in parts);
    const shown = compact(editing ? all : all.filter(p => parts[p.id]), cols());
    present = new Set(shown.map(p => p.id));
    const nudge = (p, attrs, label, text) => `<button type="button" ${attrs} aria-label="${label}">${text}</button>`;
    const tools = p => `<div class="tools" role="group" aria-label="Arrange ${WIDGETS[p.id].title}"><button type="button" class="grab" data-grab="${p.id}" aria-expanded="${picked === p.id}" aria-label="Drag ${WIDGETS[p.id].title}. Arrow keys move it">⠿ ${WIDGETS[p.id].title}</button><button type="button" data-drop="${p.id}" aria-label="Remove ${WIDGETS[p.id].title}">✕</button></div>
      ${picked === p.id ? `<div class="tools nudges">${[['←', -1, 0, 'Move left'], ['↑', 0, -1, 'Move up'], ['↓', 0, 1, 'Move down'], ['→', 1, 0, 'Move right']].map(([t, x, y, l]) => nudge(p, `data-step="${p.id}" data-dx="${x}" data-dy="${y}"`, l, t)).join('')}${[['W+', 1, 0, 'Wider'], ['W−', -1, 0, 'Narrower'], ['H+', 0, 1, 'Taller'], ['H−', 0, -1, 'Shorter']].map(([t, w, h, l]) => nudge(p, `data-grow="${p.id}" data-dw="${w}" data-dh="${h}"`, l, t)).join('')}</div>` : ''}`;
    const gone = [...hidden].filter(id => id in parts);
    return `<div class="boardbar">${editing ? `<span class="muted small">Drag a name to move, or any corner to resize. ${cols() === 4 ? 'Wide screens' : 'Phones'} keep their own layout.</span><button type="button" class="link" id="breset">Reset</button><button type="button" class="btn small primary" id="bdone">Done</button>` : '<button type="button" class="link" id="bedit">Customize Home</button>'}</div>
      ${editing && gone.length ? `<div class="chips tray" role="group" aria-label="Add a widget">${gone.map(id => `<button type="button" class="chip" data-add="${id}">+ ${WIDGETS[id].title}</button>`).join('')}</div>` : ''}
      <div class="board${editing ? ' editing' : ''}">${shown.map(p => `<section class="w w-${p.id}" data-w="${p.id}" style="${place(p)}">${editing ? tools(p) : ''}<div class="wbody"${editing ? ' inert' : ''}>${parts[p.id] || '<p class="muted">Nothing to show yet.</p>'}</div>${editing ? ['nw', 'ne', 'sw', 'se'].map(c => `<span class="sizer ${c}" data-sizer="${p.id}" data-corner="${c}" title="Drag to resize" aria-hidden="true"></span>`).join('') : ''}</section>`).join('')}</div>`;
  }
  const moving = () => !matchMedia('(prefers-reduced-motion:reduce)').matches;
  // Moves the boxes without redrawing them, so a drag keeps hold. Each one glides from where it was to where it goes.
  function paint(list) {
    const boxes = list.map(p => [p, document.querySelector(`[data-w="${p.id}"]`)]).filter(([, el]) => el);
    const before = boxes.map(([, el]) => el.getBoundingClientRect());
    boxes.forEach(([p, el]) => { el.getAnimations().forEach(a => a.cancel()); el.style.cssText = place(p); });
    if (moving()) boxes.forEach(([, el], i) => {
      if (el.classList.contains('dragging') && !el.classList.contains('sizing')) return; // that one follows the pointer
      const a = before[i], b = el.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
      if (dx || dy || a.width !== b.width || a.height !== b.height) el.animate([{ transform: `translate(${dx}px,${dy}px)`, width: a.width + 'px', height: a.height + 'px' }, { transform: 'none', width: b.width + 'px', height: b.height + 'px' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
  }
  // What is on show, and the whole layout with a change to it written back.
  const visible = () => compact(layout().filter(p => present.has(p.id)), cols());
  const commit = list => keep({ [key()]: [...list, ...layout().filter(p => !present.has(p.id)).map((p, i) => ({ ...p, y: 100 + i * 4 }))] });
  const again = focus => { const y = scrollY; redraw(); scrollTo(0, y); if (focus) $(focus)?.focus({ preventScroll: true }); };
  function bind() {
    const on = (sel, fn) => document.querySelectorAll(sel).forEach(b => b.onclick = () => fn(b));
    on('#bedit', () => { editing = true; again('#bdone'); });
    on('#bdone', () => { editing = false; picked = ''; again('#bedit'); });
    on('#breset', () => { keep({ [key()]: null, off: [] }); again('#bdone'); });
    on('[data-add]', b => { const o = off(); o.delete(b.dataset.add); keep({ off: [...o] }); again(`[data-grab="${b.dataset.add}"]`); });
    on('[data-drop]', b => { keep({ off: [...off().add(b.dataset.drop)] }); again(`[data-add="${b.dataset.drop}"]`); });
    on('[data-grow]', b => {
      const { grow: id, dw, dh } = b.dataset, list = visible(), p = list.find(p => p.id === id);
      commit(resize(list, id, p.w + +dw, p.h + +dh, cols())); again(`[data-grow="${id}"][data-dw="${dw}"][data-dh="${dh}"]`);
    });
    // Dragging the corner: the box follows in whole cells.
    document.querySelectorAll('[data-sizer]').forEach(grip => grip.onpointerdown = e => {
      e.preventDefault(); grip.setPointerCapture(e.pointerId);
      const id = grip.dataset.sizer, board = document.querySelector('.board'), box = grip.closest('.w'), from = visible(), was = from.find(p => p.id === id), rect = box.getBoundingClientRect();
      let next = from; box.classList.add('dragging', 'sizing');
      grip.onpointermove = ev => {
        const style = getComputedStyle(board), gap = parseFloat(style.columnGap) || 0, wide = (board.getBoundingClientRect().width - gap * (cols() - 1)) / cols(), tall = rect.height / was.h;
        const to = stretch(from, id, grip.dataset.corner, Math.round((ev.clientX - e.clientX) / (wide + gap)), Math.round((ev.clientY - e.clientY) / tall), cols());
        if (JSON.stringify(to) !== JSON.stringify(next)) paint(next = to);
        if (ev.clientY > innerHeight - 50) scrollBy(0, 14);
      };
      grip.onpointerup = grip.onpointercancel = ev => { grip.onpointermove = grip.onpointerup = grip.onpointercancel = null; if (ev.type === 'pointerup') commit(next); again(`[data-grab="${id}"]`); };
    });
    const nudge = (id, dx, dy, focus) => { const list = visible(); commit(step(list, id, dx + dy, cols())); again(focus); };
    on('[data-step]', b => nudge(b.dataset.step, +b.dataset.dx, +b.dataset.dy, `[data-step="${b.dataset.step}"][data-dx="${b.dataset.dx}"][data-dy="${b.dataset.dy}"]`));
    document.querySelectorAll('[data-grab]').forEach(grip => {
      const id = grip.dataset.grab;
      grip.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picked = picked === id ? '' : id; again(`[data-grab="${id}"]`); } if (d) { e.preventDefault(); nudge(id, ...d, `[data-grab="${id}"]`); } };
      grip.onpointerdown = e => {
        e.preventDefault(); grip.setPointerCapture(e.pointerId);
        const board = document.querySelector('.board'), box = document.querySelector(`[data-w="${id}"]`), from = visible(), start = box.getBoundingClientRect(), grabX = e.clientX - start.left, grabY = e.clientY - start.top;
        let next = from; box.classList.add('dragging');
        grip.onpointermove = ev => {
          const b = board.getBoundingClientRect(), style = getComputedStyle(board), gap = parseFloat(style.columnGap) || 0, wide = (b.width - gap * (cols() - 1)) / cols();
          const x = Math.round((ev.clientX - grabX - b.left) / (wide + gap));
          const top = ev.clientY - grabY - b.top, tracks = style.gridTemplateRows.split(' ').map(parseFloat).filter(n => n > 0);
          let y = 0, at = 0; while (y < tracks.length && at + tracks[y] / 2 < top) at += tracks[y++] + gap;
          if (y === tracks.length && top > at) y += Math.round((top - at) / ((parseFloat(style.gridAutoRows.replace('minmax(', '')) || 120) + gap));
          const to = move(from, id, x, y, cols());
          if (JSON.stringify(to) !== JSON.stringify(next)) paint(next = to);
          // The held widget stays under the pointer, while its place in the grid is already settled.
          box.style.transform = '';
          const slot = box.getBoundingClientRect(); box.style.transform = `translate(${ev.clientX - grabX - slot.left}px,${ev.clientY - grabY - slot.top}px)`;
          if (ev.clientY > innerHeight - 60) scrollBy(0, 14); else if (ev.clientY < 60) scrollBy(0, -14);
        };
        grip.onpointerup = grip.onpointercancel = ev => { grip.onpointermove = grip.onpointerup = grip.onpointercancel = null;
          // Let go: the page is redrawn at once, and the new box glides from where this one was held.
          const held = box.getBoundingClientRect(), dragged = box.style.transform; box.classList.remove('dragging'); box.style.transform = '';
          if (ev.type === 'pointerup') { if (JSON.stringify(next) === JSON.stringify(from)) picked = picked === id ? '' : id; else commit(next); } again(`[data-grab="${id}"]`);
          const now = document.querySelector(`[data-w="${id}"]`);
          if (dragged && now && moving()) { const to = now.getBoundingClientRect(); now.animate([{ transform: `translate(${held.left - to.left}px,${held.top - to.top}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' }); } };
      };
    });
  }
  matchMedia(WIDE).addEventListener('change', () => { if (document.querySelector('.board')) redraw(); });
  return { html, bind, stop: () => { editing = false; picked = ''; } };
}
