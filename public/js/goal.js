// The level someone is getting ready for: District, Association or ICDC. It sets the exam date the plan counts down to, the topic weights,
// and which exams come first. Saved in settings as level and dates, so it follows them to every device.
import { COMPETITION, GOALS, localISO, setGoal } from './model.js';

export const LEVELS = Object.keys(GOALS);
export function makeGoal({ S, $, esc, saveMeta }) {
  const pick = () => `<fieldset class="goal3"><legend>Getting ready for</legend><div class="chips">${LEVELS.map(l => `<button type="button" class="chip" data-goal="${l}" aria-pressed="${COMPETITION.level === l}">${l}</button>`).join('')}</div>
    <label class="lbl date">First day of competition<input type="date" id="goaldate" value="${COMPETITION.noDate ? '' : esc(COMPETITION.startDate)}"></label>
    <p class="muted small">${COMPETITION.level === 'District' ? 'District dates differ by area. Ask your advisor for yours.' : COMPETITION.level === 'ICDC' ? 'ICDC is April 17-20, 2027.' : 'Set to Texas State CDC, February 25-27, 2027. Change it if yours is different.'}</p></fieldset>`;
  function set(change) { Object.assign(S.meta.settings, change); setGoal(S.meta.settings); saveMeta(S.meta.settings); }
  function bind(then) {
    document.querySelectorAll('[data-goal]').forEach(b => b.onclick = () => { set({ level: b.dataset.goal }); then(`[data-goal="${b.dataset.goal}"]`); });
    const d = $('#goaldate'); if (d) d.onchange = () => { if (d.value && (d.value < localISO() || d.value > '2099')) return; set({ dates: { ...S.meta.settings.dates, [COMPETITION.level]: d.value || null } }); then('#goaldate'); };
  }
  return { pick, bind };
}
