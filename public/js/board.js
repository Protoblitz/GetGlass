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
  const EASE = 'cubic-bezier(.2,.8,.2,1)';
  // The larger text size zooms the page, so what is measured on screen is not what a style is written in.
  const zoom = el => el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;
  // Moves the other widgets to their new places without redrawing them. Each glides there from wherever it is now.
  function paint(list, held, slot) {
    const boxes = list.map(p => [p, p.id === held ? slot : document.querySelector(`[data-w="${p.id}"]`)]).filter(([, el]) => el);
    const before = boxes.map(([, el]) => el.getBoundingClientRect());
    boxes.forEach(([p, el]) => { el.getAnimations().forEach(a => a.cancel()); el.style.cssText = place(p); });
    if (moving()) boxes.forEach(([, el], i) => {
      const b = el.getBoundingClientRect(), z = zoom(el), dx = (before[i].left - b.left) / z, dy = (before[i].top - b.top) / z;
      if (dx || dy) el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 320, easing: EASE });
    });
  }
  // A held widget leaves the grid and follows the pointer exactly. A dashed slot marks where it will land.
  function lift(box) {
    const rect = box.getBoundingClientRect(), z = zoom(box), slot = document.createElement('div');
    slot.className = 'slot'; slot.style.cssText = box.style.cssText; slot.style.minHeight = rect.height / z + 'px';
    box.before(slot); box.classList.add('dragging');
    const put = (left, top, width, height) => Object.assign(box.style, { left: left / z + 'px', top: top / z + 'px', width: width / z + 'px', height: height / z + 'px' });
    put(rect.left, rect.top, rect.width, rect.height);
    return { slot, rect, put, z };
  }
  // Let go: the page is redrawn at once, and the new box settles into place from where this one was held.
  function settle(id, from) {
    const now = document.querySelector(`[data-w="${id}"]`); if (!now || !moving()) return;
    const to = now.getBoundingClientRect();
    now.animate([{ transformOrigin: '0 0', transform: `translate(${(from.left - to.left) / zoom(now)}px,${(from.top - to.top) / zoom(now)}px) scale(${from.width / to.width},${from.height / to.height})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 260, easing: EASE });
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
    // Dragging a corner: the box is exactly as big as you pull it, and takes the nearest whole size when you let go.
    document.querySelectorAll('[data-sizer]').forEach(grip => grip.onpointerdown = e => {
      e.preventDefault(); grip.setPointerCapture(e.pointerId);
      const id = grip.dataset.sizer, corner = grip.dataset.corner, board = document.querySelector('.board'), box = grip.closest('.w'), from = visible(), was = from.find(p => p.id === id);
      const { slot, rect, put, z } = lift(box), gap = (parseFloat(getComputedStyle(board).columnGap) || 0) * z, wide = (board.getBoundingClientRect().width - gap * (cols() - 1)) / cols(), tall = (rect.height + gap) / was.h;
      let next = from;
      grip.onpointermove = ev => {
        const dx = ev.clientX - e.clientX, dy = ev.clientY - e.clientY, west = corner[1] === 'w', north = corner[0] === 'n';
        const width = Math.max(Math.min(rect.width, 110), rect.width + (west ? -dx : dx)), height = Math.max(Math.min(rect.height, 90), rect.height + (north ? -dy : dy));
        put(west ? rect.right - width : rect.left, north ? rect.bottom - height : rect.top, width, height);
        const to = stretch(from, id, corner, Math.round((width - rect.width) / (wide + gap)) * (west ? -1 : 1), Math.round((height - rect.height) / tall) * (north ? -1 : 1), cols());
        if (JSON.stringify(to) !== JSON.stringify(next)) { next = to; paint(next, id, slot); slot.style.minHeight = (next.find(p => p.id === id).h * tall - gap) / z + 'px'; }
        if (ev.clientY > innerHeight - 50) scrollBy(0, 14);
      };
      grip.onpointerup = grip.onpointercancel = ev => {
        grip.onpointermove = grip.onpointerup = grip.onpointercancel = null;
        const held = box.getBoundingClientRect();
        if (ev.type === 'pointerup') commit(next); again(`[data-grab="${id}"]`); settle(id, held);
      };
    });
    const nudge = (id, dx, dy, focus) => { const list = visible(); commit(step(list, id, dx + dy, cols())); again(focus); };
    on('[data-step]', b => nudge(b.dataset.step, +b.dataset.dx, +b.dataset.dy, `[data-step="${b.dataset.step}"][data-dx="${b.dataset.dx}"][data-dy="${b.dataset.dy}"]`));
    document.querySelectorAll('[data-grab]').forEach(grip => {
      const id = grip.dataset.grab;
      grip.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picked = picked === id ? '' : id; again(`[data-grab="${id}"]`); } if (d) { e.preventDefault(); nudge(id, ...d, `[data-grab="${id}"]`); } };
      grip.onpointerdown = e => {
        e.preventDefault(); grip.setPointerCapture(e.pointerId);
        const board = document.querySelector('.board'), box = document.querySelector(`[data-w="${id}"]`), from = visible(), start = box.getBoundingClientRect(), grabX = e.clientX - start.left, grabY = e.clientY - start.top;
        let next = from, want = from, timer = 0, held = null, movedAt = null;
        const apply = at => { clearTimeout(timer); timer = 0; if (JSON.stringify(want) === JSON.stringify(next)) return; next = want; movedAt = at; paint(next, id, held.slot); };
        grip.onpointermove = ev => {
          if (!held && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return; // a click, so far
          held ||= lift(box);
          held.put(ev.clientX - grabX, ev.clientY - grabY, start.width, start.height);
          if (ev.clientY > innerHeight - 60) scrollBy(0, 14); else if (ev.clientY < 60) scrollBy(0, -14);
          const at = [ev.clientX, ev.clientY + scrollY];
          if (movedAt && Math.hypot(at[0] - movedAt[0], at[1] - movedAt[1]) < 40) return; // the others just moved: let them be
          const b = board.getBoundingClientRect(), style = getComputedStyle(board), z = held.z, gap = (parseFloat(style.columnGap) || 0) * z, wide = (b.width - gap * (cols() - 1)) / cols();
          const x = Math.round((ev.clientX - grabX - b.left) / (wide + gap));
          const top = ev.clientY - grabY - b.top, tracks = style.gridTemplateRows.split(' ').map(n => parseFloat(n) * z).filter(n => n > 0);
          let y = 0, sum = 0; while (y < tracks.length && sum + tracks[y] / 2 < top) sum += tracks[y++] + gap;
          if (y === tracks.length && top > sum) y += Math.round((top - sum) / ((parseFloat(style.gridAutoRows.replace('minmax(', '')) || 120) * z + gap));
          const to = move(from, id, x, y, cols());
          // The others make room once the pointer has rested a moment, not at every cell it crosses.
          if (JSON.stringify(to) !== JSON.stringify(want)) { want = to; clearTimeout(timer); timer = setTimeout(() => apply(at), 160); }
        };
        grip.onpointerup = grip.onpointercancel = ev => {
          grip.onpointermove = grip.onpointerup = grip.onpointercancel = null; clearTimeout(timer);
          const rect = held && box.getBoundingClientRect();
          if (ev.type === 'pointerup') { if (!held) picked = picked === id ? '' : id; else commit(want); }
          again(`[data-grab="${id}"]`); if (rect) settle(id, rect);
        };
      };
    });
  }
  matchMedia(WIDE).addEventListener('change', () => { if (document.querySelector('.board')) redraw(); });
  return { html, bind, stop: () => { editing = false; picked = ''; } };
}
