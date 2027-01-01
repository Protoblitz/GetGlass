// The first-visit tour: the page dims and a card points at five real things, one at a time. A modal dialog, so the keyboard
// stays inside it and Escape skips. Where a thing isn't on screen (the phone's menu is closed), it points at the menu button.
const nav = href => `#sections a[href="#${href}"]`;
const STOPS = [
  [['.now .opts', nav('plan')], 'Pick how much to cover', 'Each day gets its share of questions before your competition.'],
  [[nav('practice')], 'Start practicing', 'Answer questions and see why each one is right or wrong.'],
  [[nav('mock-tests')], 'Take a mock test', '100 questions against the clock, broken down by topic.'],
  [[nav('roleplay')], 'Meet your judge', 'Plan, present and score a roleplay.'],
  [['.cup', nav('progress')], 'Fill your glass', 'It fills as you learn questions.'],
];

export function startTour({ last = 'Done', onEnd }) {
  const box = document.createElement('dialog');
  box.id = 'tour';
  box.setAttribute('aria-labelledby', 'tour-title');
  box.innerHTML = `<div class="thole" aria-hidden="true"></div><div class="tcard"><small></small><h2 id="tour-title"></h2><p></p>
    <div class="tfoot"><button type="button" class="link tskip">Skip tour</button><span class="tdots" aria-hidden="true">${STOPS.map(() => '<i></i>').join('')}</span><button type="button" class="btn primary next">Next</button></div></div>`;
  const $ = s => box.querySelector(s), hole = $('.thole'), tip = $('.tcard');
  let at = 0, target = null;

  // Beside the target if there is room, else under it, else over it, and always on screen.
  function place() {
    const r = target.getBoundingClientRect(), pad = 6, gap = 16, w = tip.offsetWidth, h = tip.offsetHeight, W = innerWidth, H = innerHeight;
    const l = Math.max(2, r.left - pad), t = Math.max(2, r.top - pad); // the ring stays on screen for things at the very edge
    Object.assign(hole.style, { left: l + 'px', top: t + 'px', width: Math.min(W - 2, r.right + pad) - l + 'px', height: Math.min(H - 2, r.bottom + pad) - t + 'px' });
    const clamp = (v, max) => Math.max(12, Math.min(v, max - 12));
    let x, y, side = '';
    if (r.right + gap + w + 12 <= W) { x = r.right + gap; y = clamp(r.top - 12, H - h); side = 'left'; }
    else {
      x = clamp(r.left + r.width / 2 - w / 2, W - w);
      y = r.bottom + gap + h + 12 <= H ? r.bottom + gap : r.top - gap - h >= 12 ? r.top - gap - h : H - h - 12;
    }
    Object.assign(tip.style, { left: x + 'px', top: y + 'px' });
    tip.dataset.side = side;
    tip.style.setProperty('--arrow', Math.max(12, Math.min(r.top + r.height / 2 - y - 8, h - 28)) + 'px');
  }
  function show() {
    const [where, title, text] = STOPS[at];
    target = where.map(s => document.querySelector(s)).find(e => e?.getClientRects().length) || document.querySelector('#menu');
    $('small').textContent = `Step ${at + 1} of ${STOPS.length}`;
    $('h2').textContent = title;
    $('p').textContent = target.id === 'menu' ? `${text} You'll find it in this menu.` : text;
    $('.next').textContent = at === STOPS.length - 1 ? last : 'Next';
    box.querySelectorAll('.tdots i').forEach((d, i) => d.classList.toggle('on', i === at));
    target.scrollIntoView({ block: 'nearest' });
    place();
    $('.next').focus({ preventScroll: true });
  }
  function end() {
    removeEventListener('resize', place);
    removeEventListener('hashchange', end);
    if (!box.isConnected) return;
    box.close(); box.remove();
    onEnd();
  }
  $('.next').onclick = () => { if (++at < STOPS.length) show(); else end(); };
  $('.tskip').onclick = end;
  box.addEventListener('cancel', e => { e.preventDefault(); end(); });
  box.addEventListener('keydown', e => e.stopPropagation()); // study hotkeys stay off behind the tour
  addEventListener('resize', place);
  addEventListener('hashchange', end); // the Back button leaves the tour too
  document.body.append(box);
  box.showModal();
  show();
}
