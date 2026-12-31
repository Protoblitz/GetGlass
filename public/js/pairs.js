// Confusing pairs (#pairs): two terms people mix up. Read a meaning and pick which of the two it is. Nothing is saved.
export const PAIRS = [
  ['Markup', 'The amount added to what an item cost to get its selling price', 'Margin', 'The share of the selling price that is left after the cost of the item'],
  ['Marketing', 'Finding out what customers want and getting it to them at a profit', 'Selling', 'Helping one customer decide to buy'],
  ['Feature', 'A fact about what a product is or has', 'Benefit', 'What the customer gains from that fact'],
  ['Publicity', 'Media coverage the business does not pay for', 'Advertising', 'A paid message from a named sponsor'],
  ['Primary data', 'Information collected now for the problem at hand', 'Secondary data', 'Information already collected for another purpose'],
  ['Target market', 'The group of customers a business aims at', 'Market share', "A business's part of all sales in its market"],
  ['Gross profit', 'Sales minus the cost of the goods sold', 'Net profit', 'What is left after all expenses are taken off'],
  ['Fixed cost', 'A cost that stays the same however much is sold', 'Variable cost', 'A cost that rises and falls with how much is made or sold'],
  ['Product mix', 'All the products a business sells', 'Product line', 'A group of closely related products'],
  ['Wholesaler', 'Buys in large amounts and sells to other businesses', 'Retailer', 'Sells to the final consumer'],
  ['Patronage motive', 'Why a customer buys from one particular business', 'Product motive', 'Why a customer buys one particular product'],
  ['Trademark', 'Legal protection for a name or symbol that identifies a brand', 'Patent', 'Legal protection for an invention'],
  ['Assets', 'What a business owns', 'Liabilities', 'What a business owes'],
  ['Up-selling', 'Suggesting a better or larger version', 'Suggestion selling', 'Suggesting additional items that go with a purchase'],
];
export function makePairs({ $, main, esc }) {
  let round = null;
  const deal = () => { const list = PAIRS.map(p => p.slice()); for (let i = list.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [list[i], list[j]] = [list[j], list[i]]; } return { list, i: 0, right: 0, picked: null, side: Math.random() < .5 ? 0 : 1 }; };
  const page = html => { main.innerHTML = `<section class="band"><div class="wrap narrow"><h1>Confusing pairs</h1>${html}</div></section>`; };
  function view() {
    round ||= deal(); const r = round;
    if (r.i >= r.list.length) { page(`<p class="lead">${r.right} of ${r.list.length} right.</p><p class="row"><button class="btn primary" id="again">Go again</button><a class="btn" href="#today">Home</a></p>`); $('#again').onclick = () => { round = deal(); view(); }; return; }
    const p = r.list[r.i], answer = p[r.side * 2], done = r.picked !== null;
    page(`<p class="muted">${r.i + 1} of ${r.list.length}</p><p class="stem">${esc(p[r.side * 2 + 1])}</p>
      <div class="choices">${[0, 2].map(k => `<button class="choice ${!done ? '' : p[k] === answer ? 'right' : p[k] === r.picked ? 'wrong' : 'rest'}" data-term="${esc(p[k])}" ${done ? 'disabled' : ''}><span>${esc(p[k])}${done ? `<small>${esc(p[k + 1])}</small>` : ''}</span></button>`).join('')}</div>
      ${done ? `<p role="status">${r.picked === answer ? 'Correct.' : `It's ${esc(answer)}.`}</p><div class="act"><button class="btn primary" id="next">Next</button></div>` : ''}`);
    document.querySelectorAll('[data-term]').forEach(b => b.onclick = () => { r.picked = b.dataset.term; if (r.picked === answer) r.right++; view(); $('#next').focus({ preventScroll: true }); });
    if (done) $('#next').onclick = () => { r.i++; r.picked = null; r.side = Math.random() < .5 ? 0 : 1; view(); };
  }
  return { view };
}
