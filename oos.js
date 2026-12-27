// Out-of-stock alert and swap. Alerts live at order_alerts/<orderId>.
import { allLines } from './sync.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const sum = a => a.reduce((t, i) => t + i.p * i.q, 0);
const rs = n => '₹' + Number(n).toLocaleString('en-IN');
// What was already paid on an order, and what a new total leaves to collect (positive) or refund (negative).
const paidBase = o => o.paid === 'Paid' ? o.paidAmount ?? o.total : null;
const balance = due => due > 0 ? `Collect ${rs(due)}` : due < 0 ? `Refund ${rs(-due)}` : 'Nothing to collect';
const active = o => o && (o.orderType === 'dine-in' ? !o.closedAt : !['Delivered', 'Cancelled'].includes(o.status));

export const oosBtn = (o, i) => active(o) ? `<button type="button" class="oosx danger" data-oos="${esc(o.id)}" data-n="${esc(i.n)}" data-p="${Number(i.p)}" aria-label="Mark ${esc(i.n)} unavailable" title="Unavailable">⊘</button>` : '';

export function initOos({ getOrders, getMenu, label, cloudKey, put, say, after }) {
  let net = null, alerts = {};
  const box = document.createElement('dialog');
  box.id = 'oos';
  document.head.insertAdjacentHTML('beforeend', '<style>#oos{width:min(94vw,480px);max-height:88vh;overflow:auto;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:12px;padding:14px}#oos::backdrop{background:#0008}#oos label{display:flex;gap:10px;align-items:center;min-height:42px;border-bottom:1px solid var(--line)}#oos label input{width:22px;height:22px;min-height:0;margin:0}#oos .chips{display:flex;gap:6px;overflow-x:auto;margin:6px 0}#oos .chips button{flex:none;border-radius:22px}#oos .chips .on,#oos .list .on{background:var(--leaf);color:var(--on)}#oos .list button{display:flex;justify-content:space-between;gap:8px;width:100%;margin-bottom:4px;text-align:left}#oos .qty{display:flex;align-items:center;gap:10px;margin-top:8px}#oos .qty span{flex:1;min-width:0;overflow-wrap:anywhere}#oos .qty button{width:44px;padding:0}#oos .list{max-height:32vh;overflow:auto}#oos .wide,#oos select{width:100%;margin:8px 0 0}#oosEdit{margin-bottom:12px}button.oosx{width:36px;min-height:36px;padding:0;margin-left:6px;vertical-align:middle;font-size:1.1rem;line-height:1}</style>');
  document.body.append(box);
  const refTo = id => net.api.ref(net.database, 'order_alerts/' + cloudKey(id));
  const byKey = key => getOrders().find(o => cloudKey(o.id) === key || o.keys?.some(k => cloudKey(k) === key));
  const dishOf = name => getMenu().find(m => label(m) === name) || getMenu().find(m => m.n === name);

  // The customer's own order key that holds this dish, with that order's lines.
  function target(o, n, p) {
    const has = list => list?.some(i => i.n === n && i.p === p);
    if (o.orderType !== 'dine-in') return o.online ? { key: o.id, items: allLines(o) } : null;
    const batches = [{ key: o.keys?.includes(o.id) ? o.id : '', items: o.items }, ...(o.extras || [])];
    const mine = batches.find(x => x.key && has(x.items));
    if (mine) return { key: mine.key, items: mine.items };
    // A dish added at the counter: ask the latest customer on this bill.
    const key = o.keys?.at(-1);
    return key ? { key, items: batches.find(x => has(x.items))?.items || o.items } : null;
  }

  // Replaces or drops every line of one dish, then saves and prints the new KOT.
  async function apply(id, n, p, next) {
    const o = getOrders().find(x => x.id === id);
    if (!active(o)) { say('That order is already closed.'); return true }
    const same = i => i.n === n && i.p === p;
    const had = allLines(o).filter(same).reduce((t, i) => t + i.q, 0);
    if (!had) { say(`${n} is no longer on that order.`); return true }
    // With the same quantity each line stays in its own batch. A new quantity goes on the first line.
    const keep = !next?.q || next.q === had;
    let placed = false;
    const fix = list => (list || []).flatMap(i => {
      if (!same(i)) return [i];
      if (!next || (!keep && placed)) return [];
      placed = true;
      return [{ n: next.n, p: next.p, q: keep ? i.q : next.q }];
    });
    const copy = { ...o, items: fix(o.items) };
    for (const k of ['extras', 'added']) if (o[k]) copy[k] = o[k].map(x => ({ ...x, items: fix(x.items) }));
    delete copy.splitDraft;
    const empty = !allLines(copy).some(i => i.n !== 'Delivery Charge');
    copy.total = empty ? 0 : sum(allLines(copy));
    if (empty) Object.assign(copy, { status: 'Cancelled', closedAt: Date.now() });
    const paid = paidBase(o), due = paid === null ? 0 : copy.total - paid;
    if (due) copy.paidAmount = paid; else delete copy.paidAmount;
    // The primary printing phone turns this record into the REVISED KOT.
    copy.revised = [...(o.revised || []), { id: crypto.randomUUID(), ts: Date.now(), gone: { n, q: had }, next: next ? [{ n: next.n, q: next.q || had }] : [] }];
    if (!await put('orders', copy)) return false;
    after(id);
    const what = next ? `${n} changed to ${next.q || had} x ${next.n}` : `${n} removed`;
    const money = due ? `Paid ${rs(paid)} by ${o.method || 'UPI'}. ${balance(due)}.` : '';
    say(`${what}. New total ${rs(copy.total)}. ${money}`);
    return true;
  }

  async function open(id, n, p) {
    const o = getOrders().find(x => x.id === id);
    if (!active(o)) return;
    const dish = dishOf(n);
    if (dish && dish.on !== false) await put('menu', { ...dish, on: false });
    const choices = getMenu().filter(m => m.on !== false && !m.coff && m.p > 0 && m !== dish && label(m) !== n);
    const cats = [...new Set([...choices].sort((a, b) => (a.o ?? Infinity) - (b.o ?? Infinity)).map(m => m.c || 'Other'))];
    const to = target(o, n, p), byId = v => choices.find(m => m.id === v);
    const had = allLines(o).filter(i => i.n === n && i.p === p).reduce((t, i) => t + i.q, 0) || 1;
    let pick = null, qty = had, chip = '', query = '';
    const title = `<h2>${esc(n)} unavailable</h2>`, close = '<button type="button" class="wide" data-do="close">Close</button>';

    const start = () => {
      box.innerHTML = `${title}<small>${dish ? 'Marked out of stock on the online menu.' : 'Not a menu dish.'}</small>
${to ? '<button type="button" class="wide go" data-do="ask">Ask the customer</button>' : '<p>This order has no customer phone link.</p>'}<button type="button" class="wide${to ? '' : ' go'}" data-do="now">Change it now</button>${close}`;
    };
    const ask = () => {
      box.innerHTML = `${title}<p><b>Suggest 1–3 dishes to the customer</b></p><input data-find placeholder="Search dishes" aria-label="Search dishes"><div class="list">${choices.map(m => `<label><input type="checkbox" value="${esc(m.id)}"><span>${esc(label(m))} · ₹${m.p}</span></label>`).join('')}</div><button type="button" class="wide go" data-do="send">Send to customer</button><button type="button" class="wide" data-do="back">Back</button>`;
    };
    // Search looks in the chosen category, by name or initials ("cfr").
    const found = m => {
      const q = query.trim().toLowerCase(), text = `${m.n} ${String(m.c || '').replace(/^(non[- ]?)?veg\s+/i, '')}`.toLowerCase();
      return (!chip || (m.c || 'Other') === chip) && (!q || text.includes(q) || label(m).toLowerCase().includes(q) || (text.match(/[a-z0-9]+/g) || []).map(w => w[0]).join('').startsWith(q));
    };
    function paint() {
      for (const b of box.querySelectorAll('[data-chip]')) b.classList.toggle('on', b.dataset.chip === chip);
      box.querySelector('.list').innerHTML = choices.filter(found).map(m => `<button type="button" data-dish="${esc(m.id)}" class="${pick === m.id ? 'on' : ''}" aria-pressed="${pick === m.id}"><span>${esc(label(m))}</span><span>₹${m.p}</span></button>`).join('') || '<small>No matching dish.</small>';
      const m = byId(pick);
      box.querySelector('[data-name]').textContent = m ? label(m) : 'Tap a replacement dish';
      box.querySelector('[data-count]').textContent = qty;
      box.querySelector('[data-do=swap]').disabled = !m;
      const now = getOrders().find(x => x.id === id) || o, paid = paidBase(now);
      const rest = sum(allLines(now)) - p * had;
      const line = (total, text) => {
        const money = paid !== null ? ` Paid ${rs(paid)}: ${balance(total - paid)}.` : now.method === 'UPI' && total !== now.total ? ` Not marked paid. If ${rs(now.total)} already arrived by UPI: ${balance(total - now.total)}.` : '';
        return `${text}: ${rs(total)}.${money}`;
      };
      box.querySelector('[data-sum]').textContent = [m && line(rest + m.p * qty, 'Swap total'), line(rest, 'Without this item')].filter(Boolean).join(' ');
    }
    const picker = () => {
      box.innerHTML = `${title}<input data-search placeholder="Search dishes or initials" aria-label="Search dishes"><div class="chips">${['', ...cats].map(c => `<button type="button" data-chip="${esc(c)}">${esc(c || 'All')}</button>`).join('')}</div><div class="list"></div>
<div class="qty"><span data-name></span><button type="button" data-step="-1" aria-label="Less">−</button><b data-count></b><button type="button" data-step="1" aria-label="More">+</button></div><p data-sum></p>
<button type="button" class="wide go" data-do="swap">Swap item</button><button type="button" class="wide danger" data-do="drop">Cancel This Item</button><button type="button" class="wide" data-do="back">Back</button>`;
      query = '';
      paint();
    };
    // An older alert for the same dish is now out of date.
    const clearAlerts = () => { for (const [key, a] of Object.entries(alerts)) if (a.itemName === n && byKey(key)?.id === id) net?.api.remove(refTo(key)).catch(() => {}) };

    box.oninput = e => {
      if (e.target.matches('[data-search]')) { query = e.target.value; paint() }
      if (e.target.matches('[data-find]')) for (const l of box.querySelectorAll('label')) l.hidden = !l.textContent.toLowerCase().includes(e.target.value.toLowerCase());
      if (e.target.type === 'checkbox' && box.querySelectorAll(':checked[type=checkbox]').length > 3) e.target.checked = false;
    };
    box.onclick = async e => {
      e.stopPropagation();
      const b = e.target.closest('button');
      if (!b) return;
      const { do: what, chip: c, dish: d, step } = b.dataset;
      if (c !== undefined) { chip = c; return paint() }
      if (d) { pick = d; return paint() }
      if (step) { qty = Math.min(50, Math.max(1, qty + Number(step))); return paint() }
      if (what === 'close') return box.close();
      if (what === 'back') return start();
      if (what === 'ask') return ask();
      if (what === 'now') return picker();
      if (what === 'send') {
        const picked = [...box.querySelectorAll(':checked[type=checkbox]')].map(c => byId(c.value));
        if (!picked.length) return alert('Pick at least one dish.');
        if (!net) return alert('Sign in and check the internet first.');
        const key = cloudKey(to.key);
        if (alerts[key] && !confirm('This order already has a waiting alert. Replace it?')) return;
        box.close();
        const items = to.items.map(i => ({ n: i.n, p: i.p, q: i.q }));
        say('Sending the alert…');
        net.api.set(refTo(to.key), { itemName: n, price: p, options: Object.fromEntries(picked.map(m => [cloudKey(m.id), { n: label(m), p: m.p }])), items, total: sum(items), createdAt: Date.now() })
          .then(() => say('Alert sent. Waiting for the customer.'), () => say('Alert not sent. Publish the new database rules.'));
        return;
      }
      const m = what === 'swap' ? byId(pick) : null;
      if (what === 'swap' && !m) return;
      if (what === 'drop' && !confirm(`Cancel ${had} x ${n} from this order?`)) return;
      box.close();
      clearAlerts();
      await apply(id, n, p, m && { n: label(m), p: m.p, q: qty });
    };
    start();
    box.showModal();
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-oos]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const { oos, n, p } = b.dataset;
    if (await window.menuSure('Mark unavailable? Sure?')) open(oos, n, Number(p));
  });

  // The replacement for a customer's swap: a suggested dish, or one they picked from the mini-menu.
  // The counter's own name and price win over whatever the customer's phone sent.
  function replacement(a, c) {
    const id = cloudKey(c.chosenId), opt = a.options?.[id], sent = c.item;
    const m = getMenu().find(x => cloudKey(x.id) === id);
    const n = m ? label(m) : opt?.n ?? sent?.n, p = m?.p ?? opt?.p ?? sent?.p;
    const q = Math.min(50, Math.max(1, Math.round(Number(c.qty) || 1)));
    return n && Number.isFinite(p) ? { n, p, q } : null;
  }

  const busy = new Set();
  async function handle(key, a) {
    const o = byKey(key);
    // Unknown here: leave it for the phone that has the order.
    if (!o || busy.has(key)) return;
    if (!active(o)) return void net.api.remove(refTo(key)).catch(() => {});
    if (!a.choice) return;
    busy.add(key);
    try {
      // Removing inside a transaction lets only one counter phone apply the choice.
      let taken = null;
      const done = await net.api.runTransaction(refTo(key), cur => {
        taken = null;
        if (!cur) return cur;
        if (!cur.choice) return;
        taken = cur;
        return null;
      }, { applyLocally: false });
      if (done.committed && taken) {
        const c = taken.choice, next = c.action === 'swap' ? replacement(taken, c) : null;
        if (c.action === 'swap' && !next) {
          // Put the alert back without the reply, so the customer can choose again.
          const { choice, ...waiting } = taken;
          await net.api.set(refTo(key), waiting);
          say('The customer picked a dish this phone does not have. The alert is waiting again.');
        } else if ((c.action === 'drop' || next) && !await apply(o.id, taken.itemName, taken.price, next)) await net.api.set(refTo(key), taken);
      }
    } catch { say('A customer reply could not be applied. It will retry.') }
    busy.delete(key);
  }
  const sweep = () => { if (net) for (const [key, a] of Object.entries(alerts)) handle(key, a) };
  setInterval(sweep, 5000);
  window.oos = {
    watch(api, database) {
      net = { api, database };
      const stop = api.onValue(api.ref(database, 'order_alerts'), s => { alerts = s.val() || {}; sweep() }, () => say('Out-of-stock replies cannot be read. Publish the new database rules.'));
      return () => { stop(); net = null; alerts = {} };
    }
  };
}
