// Onboarding: the page dims and a card points at real things, one at a time, optionally after a short setup form.
// A modal dialog, so the keyboard stays inside it. Escape skips, unless the tour is required.
const nav = href => `#sections a[href="#${href}"]`;
// Where a link isn't on screen (the phone's menu is closed), the card points at the menu button instead.
export const HOME_STOPS = [
  [['.now .opts', nav('plan')], 'Pick how much to cover', 'Each day gets its share of questions before your competition. The Plan page changes it any time.'],
  [[nav('daily')], 'Daily ICDC question', 'One a day, the same for everyone, with its own streak. You get one try.'],
  [[nav('practice')], 'Practice', 'Answer questions and see why each one is right or wrong.'],
  [[nav('mock-tests')], 'Mock tests', 'A timed exam like the real one, broken down by topic afterwards.'],
  [[nav('roleplay')], 'Roleplay', 'Plan, present and score a roleplay.'],
  [[nav('flashcards')], 'Flashcards', 'Every skill DECA tests, the most common first.'],
  [[nav('mistakes')], 'Review', 'Mistakes collects what you missed. Questions, Progress and History are right beside it.'],
  [[nav('people')], 'Your team', 'Find people and join your chapter. These need a signed-in account.'],
  [['.cup', nav('progress')], 'Fill your glass', 'It fills as you learn questions.'],
  [[':has(> h2.two)', nav('daily')], 'Two streaks', 'One for studying, one for the daily question.'],
  [['#gear'], 'Profile and settings', 'Your profile, colors, hotkeys and backups. Send us feedback here, or replay this tour.'],
];
// Shown on the sample practice question, then once it is answered. Missing things are left out.
export const QUESTION_STOPS = [
  [['.choices'], 'Pick an answer', 'Tap a choice. The button beside it crosses out one you have ruled out.'],
  [['.sure3'], 'Then say how sure you are', 'Guess, Unsure or Sure checks your answer. Shaky ones come back sooner.'],
  [['#skip'], 'Skip for now', 'It comes back later in this set.'],
  [['#flag'], 'Flag it', 'Keeps a question so you can find it again.'],
  [['#report'], 'Report a problem', 'Wrong answer or typo? Tell us here.'],
  [['#nums', '.qhead .count'], 'Jump around', 'See every question in this set and go to any of them.'],
  [['#quit'], 'Leave any time', 'Exit saves your set. Pick it up from Home.'],
];
export const ANSWER_STOPS = [
  [['#why'], 'Learn the why', 'Green is the right answer. The reason is here, and you can add your own note.'],
  [['#next'], 'Keep going', 'Next shows you the rest of the site.'],
];

const visible = where => where.map(s => document.querySelector(s)).find(e => e?.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');

// cards = [{ title, text, html, save(form), wire?(form, next, say) }] come first, with no spotlight; save resolves to an error to stay.
// A required tour has no Skip, and neither Escape nor the Back button leaves it.
export function startTour({ stops, cards = [], required = false, menu = true, last = 'Done', onEnd }) {
  const list = [...cards, ...stops.filter(([where]) => menu || visible(where))];
  if (!list.length) return;
  const box = document.createElement('dialog'), from = location.hash;
  box.id = 'tour';
  box.setAttribute('aria-labelledby', 'tour-title');
  box.innerHTML = `<div class="thole" aria-hidden="true"></div><div class="tcard"><small></small><h2 id="tour-title"></h2><p></p><form id="tform" novalidate></form>
    <span class="tbar" aria-hidden="true"><i></i></span><div class="tfoot"><button type="button" class="link tskip">Skip tour</button><button type="submit" form="tform" class="btn primary next">Next</button></div></div>`;
  const $ = s => box.querySelector(s), hole = $('.thole'), tip = $('.tcard'), form = $('#tform');
  let at = 0, target = null, busy = false;

  // Beside the target if there is room, else under it, else over it, and always on screen. No target: the middle.
  function place() {
    const w = tip.offsetWidth, h = tip.offsetHeight, W = innerWidth, H = innerHeight, gap = 16, pad = 6;
    const clamp = (v, max) => Math.max(12, Math.min(v, max - 12));
    let x = (W - w) / 2, y = Math.max(12, (H - h) / 2), side = '', r = null;
    if (target) {
      r = target.getBoundingClientRect();
      const l = Math.max(2, r.left - pad), t = Math.max(2, r.top - pad); // the ring stays on screen for things at the very edge
      Object.assign(hole.style, { left: l + 'px', top: t + 'px', width: Math.min(W - 2, r.right + pad) - l + 'px', height: Math.min(H - 2, r.bottom + pad) - t + 'px' });
      if (r.right + gap + w + 12 <= W) { x = r.right + gap; y = clamp(r.top - 12, H - h); side = 'left'; }
      else {
        x = clamp(r.left + r.width / 2 - w / 2, W - w);
        y = r.bottom + gap + h + 12 <= H ? r.bottom + gap : r.top - gap - h >= 12 ? r.top - gap - h : H - h - 12;
      }
    } else Object.assign(hole.style, { left: '50%', top: '50%', width: '0px', height: '0px' });
    Object.assign(tip.style, { left: x + 'px', top: y + 'px' });
    tip.dataset.side = side;
    if (r) tip.style.setProperty('--arrow', Math.max(12, Math.min(r.top + r.height / 2 - y - 8, h - 28)) + 'px');
  }
  // The page can still be sliding in, scrolling or redrawing, so the highlight follows its target every frame.
  let seen = '', where = null;
  const spot = el => { document.querySelector('[data-spot]')?.removeAttribute('data-spot'); target = el; el?.setAttribute('data-spot', ''); };
  function follow() {
    if (!box.isConnected) return;
    if (where && !target?.isConnected) spot(visible(where) || document.querySelector('#menu'));
    const r = target?.getBoundingClientRect(), now = [r?.left, r?.top, r?.width, r?.height, tip.offsetWidth, tip.offsetHeight, innerWidth, innerHeight].join();
    if (now !== seen) { seen = now; place(); }
    requestAnimationFrame(follow);
  }
  function show() {
    const stop = list[at], isForm = !Array.isArray(stop);
    const [at_, title, text] = isForm ? [null, stop.title, stop.text] : stop;
    where = at_;
    spot(where && (visible(where) || document.querySelector('#menu')));
    form.innerHTML = isForm ? stop.html : '';
    $('.next').disabled = false;
    $('p').removeAttribute('role');
    $('small').textContent = list.length > 1 ? `Step ${at + 1} of ${list.length}` : '';
    $('h2').textContent = title;
    $('p').textContent = target?.id === 'menu' && where[0] !== '#gear' ? `${text} You'll find it in the menu.` : text;
    $('.next').textContent = at === list.length - 1 ? last : 'Next';
    $('.tbar i').style.width = (at + 1) / list.length * 100 + '%';
    target?.scrollIntoView({ block: 'nearest' });
    stop.wire?.(form, $('.next'), say);
    place();
    (form.querySelector('input,select,button') || $('.next')).focus({ preventScroll: true });
  }
  const say = text => { $('p').textContent = text; $('p').setAttribute('role', 'alert'); place(); };
  let done = false;
  function end(skipped) {
    done = true;
    removeEventListener('hashchange', moved);
    if (!box.isConnected) return;
    box.close(); box.remove();
    document.querySelector('[data-spot]')?.removeAttribute('data-spot');
    onEnd(skipped === true);
  }
  // The Back button leaves the tour, or is undone when the tour is required.
  const moved = () => { if (location.hash === from) return; if (required) location.hash = from; else end(true); };
  form.onsubmit = async e => {
    e.preventDefault();
    if (busy) return;
    if (!Array.isArray(list[at])) {
      busy = true;
      const wrong = await list[at].save(form);
      busy = false;
      if (wrong) { say(wrong); return; }
    }
    if (++at < list.length) show(); else end();
  };
  $('.tskip').onclick = () => end(true);
  box.addEventListener('cancel', e => { e.preventDefault(); if (!required) end(true); });
  // Chrome closes a dialog on a second Escape whatever we say, so a required tour opens again.
  box.addEventListener('close', () => { if (required && !done && box.isConnected) box.showModal(); });
  box.addEventListener('keydown', e => { e.stopPropagation(); if (required && e.key === 'Escape') e.preventDefault(); }); // study hotkeys stay off behind the tour
  $('.tskip').hidden = required;
  addEventListener('hashchange', moved);
  document.body.append(box);
  box.showModal();
  show();
  requestAnimationFrame(follow);
}
