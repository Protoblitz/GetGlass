// Telling the owner something is wrong: a Report button on a question, and a feedback form in Settings.
// Anyone can send either, signed in or not. Both land on the owner's Reports page.
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const chips = (name, list) => `<div class="chips" role="radiogroup" aria-label="${name}">${list.map((x, i) => `<label class="chip pickone"><input type="radio" name="${name}" value="${x}" ${i ? '' : 'checked'}>${x}</label>`).join('')}</div>`;
const picked = (box, name) => box.querySelector(`input[name="${name}"]:checked`).value;
const failed = e => e.status === 0 ? 'Sending needs internet.' : e.message;

export const REPORT_BTN = '<button type="button" class="report" id="report">⚑ Report</button>';

export function openReport({ api, toast, qid, stem }) {
  const box = document.createElement('dialog');
  box.id = 'reportbox';
  box.setAttribute('aria-labelledby', 'report-title');
  box.innerHTML = `<form><h2 id="report-title">Report This Question</h2>${chips('What is wrong', ['Wrong answer', 'Typo', 'Confusing', 'Other'])}
    <input type="text" id="rtext" maxlength="250" aria-label="Add a note" placeholder="Add a note (optional)">
    <p class="row"><button class="btn primary" id="rsend">Send</button><button type="button" class="link" id="rcancel">Cancel</button></p></form>`;
  const close = () => { box.close(); box.remove(); };
  box.querySelector('#rcancel').onclick = close;
  box.addEventListener('cancel', e => { e.preventDefault(); close(); });
  box.addEventListener('keydown', e => e.stopPropagation()); // study hotkeys stay off while typing
  box.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const note = box.querySelector('#rtext').value.trim(), kind = picked(box, 'What is wrong');
    try { await api('POST', '/report', { qid, stem, reason: note ? `${kind}: ${note}` : kind }); close(); toast('Reported. Thank you.'); }
    catch (x) { toast(failed(x), true); }
  };
  document.body.append(box);
  box.showModal();
}

export const FEEDBACK = `<div class="panel" id="sec-feedback"><h2>Feedback</h2><p class="muted">Tell us what to fix or add.</p>
  <form id="fform">${chips('Kind of feedback', ['Idea', 'Bug', 'Other'])}<textarea id="ftext" rows="3" maxlength="280" required aria-label="Your feedback"></textarea>
  <p class="row"><button class="btn primary">Send Feedback</button></p></form></div>`;

export function bindFeedback({ api, toast }) {
  const form = document.querySelector('#fform');
  if (form) form.onsubmit = async e => {
    e.preventDefault();
    const text = form.querySelector('#ftext').value.trim();
    if (!text) return;
    try { await api('POST', '/feedback', { kind: picked(form, 'Kind of feedback'), text }); form.reset(); toast('Sent. Thank you.'); }
    catch (x) { toast(failed(x), true); }
  };
}
