// Search everything (Ctrl or ⌘ K): pages, topics and questions. "?" lists the keyboard shortcuts.
// A native dialog keeps the focus inside, closes on Escape and gives the focus back.
const PAGES = [['today', 'Home'], ['plan', 'Plan'], ['practice', 'Practice'], ['test', 'Mock tests'], ['skills', 'Flashcards'], ['roleplay', 'Roleplay'],
  ['bank', 'Questions'], ['topics', 'Topic map'], ['progress', 'Progress'], ['mistakes', 'Mistakes'], ['chapter', 'Chapter'], ['data', 'Profile and account']];
const KEYS = [['Ctrl or ⌘ K', 'Search'], ['?', 'This list'], ['Enter', 'Check your answer as Sure, then go on'], ['A to D, or 1 to 4', 'Pick an answer'],
  ['U or G', 'Check it as unsure or a guess'], ['S', 'Skip the question'], ['F', 'Flag the question']];

export function makePalette({ esc, topics, questions, practise, search, hotkeys, allowed }) {
  const box = document.createElement('dialog'); box.id = 'palette'; box.setAttribute('aria-label', 'Search'); document.body.append(box);
  let list = [], at = 0;
  const close = () => box.close();
  function find(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean), has = t => words.every(w => t.toLowerCase().includes(w));
    const pages = PAGES.filter(p => has(p[1])).map(([h, name]) => ({ name, kind: 'Page', run: () => { location.hash = h; } }));
    const extra = has('keyboard shortcuts') ? [{ name: 'Keyboard shortcuts', kind: '?', run: keys, stay: true }] : [];
    if (!words.length) return [...pages, ...extra];
    const ts = topics().filter(has).slice(0, 4).map(t => ({ name: t, kind: 'Practice this topic', run: () => practise(t) }));
    const qs = q.trim().length < 3 ? [] : questions().filter(x => has(x.stem)).slice(0, 6).map(x => ({ name: x.stem, kind: 'Question', run: () => search(x.stem) }));
    return [...pages, ...extra, ...ts, ...qs];
  }
  function draw() {
    const out = box.querySelector('#found-all');
    out.innerHTML = list.length ? list.map((r, i) => `<li role="option" id="hit${i}" aria-selected="${i === at}"><span>${esc(r.name)}</span><small>${esc(r.kind)}</small></li>`).join('') : '<li class="muted">Nothing matches.</li>';
    box.querySelector('input').setAttribute('aria-activedescendant', list.length ? 'hit' + at : '');
    out.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }
  const run = i => { const r = list[i]; if (!r) return; if (!r.stay) close(); r.run(); };
  function open() {
    if (!allowed()) return;
    box.innerHTML = '<input type="search" role="combobox" aria-expanded="true" aria-controls="found-all" aria-label="Search pages, topics and questions" placeholder="Search pages, topics and questions" autocomplete="off"><ul id="found-all" role="listbox"></ul>';
    const input = box.querySelector('input'), out = box.querySelector('ul');
    list = find(''); at = 0; if (!box.open) box.showModal(); draw(); input.focus();
    input.oninput = () => { list = find(input.value); at = 0; draw(); };
    input.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.length) { at = (at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length; draw(); } }
      else if (e.key === 'Enter') { e.preventDefault(); run(at); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    };
    out.onclick = e => { const li = e.target.closest('[role=option]'); if (li) run(+li.id.slice(3)); };
  }
  function keys() {
    if (!allowed()) return;
    box.innerHTML = `<h2>Keyboard shortcuts</h2><dl class="hotkeys">${KEYS.map(([k, what]) => `<dt>${k}</dt><dd>${what}</dd>`).join('')}</dl>${hotkeys() ? '' : '<p class="muted small">The answer letters work once Hotkeys is on in your profile.</p>'}<button type="button" class="btn">Close</button>`;
    if (!box.open) box.showModal();
    const b = box.querySelector('button'); b.onclick = close; b.focus();
  }
  box.addEventListener('click', e => { if (e.target === box) close(); }); // a tap on the dimmed page
  addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { if (!allowed()) return; e.preventDefault(); e.stopImmediatePropagation(); return box.open ? close() : open(); }
    if (box.open) return; // its own handlers, not ours
    if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.target.closest?.('input,textarea,select')) { e.preventDefault(); keys(); }
  }, true);
  box.addEventListener('keydown', e => { if (!((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) e.stopPropagation(); }); // study hotkeys stay off behind it
  addEventListener('hashchange', () => box.open && close());
  return { open };
}
