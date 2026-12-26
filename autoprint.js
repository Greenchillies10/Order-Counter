// Prints the KOT and/or bill when a customer order arrives.
import { kot, bill, base64, plain, tableLine } from './receipt.js';
import { billName } from './seats.js';
import { hasUnpriced, PRICE_FIRST } from './price.js';
import { SDK } from './firebase-config.js';

const get = k => { try { return localStorage.getItem(k) } catch { return null } };
const json = (k, fallback) => { try { return JSON.parse(get(k)) ?? fallback } catch { return fallback } };
const enabled = (k, initial) => (get(k) ?? initial) === 'on';
const native = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins.CounterNative : null;

// Two switches under Settings > Printing.
for (const [key, initial, text] of [['autoBill', 'off', 'Auto-print Customer Bill when a new order arrives'], ['autoKotNew', 'on', 'Auto-print KOT when a new order arrives'], ['autoKot', 'off', 'Primary Printing Phone (Auto-Print on This Device)']]) {
  const row = document.createElement('label');
  row.className = 'switch';
  row.innerHTML = `${text}<input type="checkbox" role="switch">`;
  const box = row.querySelector('input');
  box.checked = enabled(key, initial);
  box.onchange = () => { try { localStorage.setItem(key, box.checked ? 'on' : 'off') } catch {} };
  document.getElementById('bt').closest('.box').append(row);
}

const find = key => json('orders', []).find(o => o.id === key || o.keys?.includes(key));
export const hasOrder = key => !!find(key);

// One line per dish and price, as on the Print buttons.
const merged = items => [...items.reduce((m, i) => { const k=i.n+'|'+i.p+'|'+!i.nokot; m.set(k, { ...i, q: (m.get(k)?.q || 0) + i.q }); return m }, new Map()).values()];

async function send(text) {
  if (get('btprint') === 'off') return native.printText({ text: plain(text), name: 'Green Chillies' });
  const printer = json('printer', null);
  if (!text) return;
  if (printer) return native.printDirect({ address: printer.address, data: base64(text) });
  return native.rawbt({ data: base64(text) });
}

// Only the first phone to set kotPrinted may print. If Firebase fails or is slow, print anyway so no KOT is lost.
async function claimKot(key) {
  const attempt = (async () => {
    const db = await import(`${SDK}firebase-database.js`);
    const ref = db.ref(db.getDatabase(), 'admin_orders/' + key + '/kotPrinted');
    return (await db.runTransaction(ref, done => done ? undefined : true)).committed;
  })().catch(() => true);
  return Promise.race([attempt, new Promise(done => setTimeout(() => done(true), 5000))]);
}

let queue = Promise.resolve();
function enqueue(text, claim) {
  queue = queue.then(async () => { if (!claim || await claimKot(claim)) await send(text) })
    .catch(() => { document.getElementById('msg').textContent = 'Auto-print failed. Check the printer, then use the Print button on the order.' })
    .then(() => new Promise(done => setTimeout(done, 800)));
}

// kotDone: the background service already printed this order's KOT.
export function autoPrint(key, incoming, kotDone) {
  const o = find(key);
  if (!o || !native) return;
  const dine = o.orderType === 'dine-in';
  const persons = dine && o.persons !== 'Not set' ? o.persons : '';
  // A follow-up order joins an open table bill, so only its own dishes go to the kitchen.
  const extra = dine && o.id !== key ? o.extras?.find(x => x.ts === Number(incoming?.timestamp)) || o.extras?.at(-1) : null;
  const done = json('kotAuto', []);
  if (!kotDone && enabled('autoKot', 'off') && enabled('autoKotNew', 'on') && !done.includes(key) && localStorage.setItem('kotAuto', JSON.stringify([...done, key].slice(-200))) === undefined) enqueue(kot({ id: o.id, extra: !!extra, customer: dine ? null : o, table: dine ? tableLine(billName(o)) : 'Delivery', persons, note: extra ? extra.cook : [o.cook, ...(dine ? [] : (o.extras || []).map(x => x.cook))].filter(Boolean).join('; '), time: extra ? extra.ts : o.ts, items: extra ? extra.items : merged(o.items) }), key);
  if (enabled('autoBill', 'off') && hasUnpriced(o)) document.getElementById('msg').textContent = 'Bill not auto-printed. ' + PRICE_FIRST + '.';
  else if (enabled('autoBill', 'off')) enqueue(bill({ id: o.id, time: o.ts, total: o.total, method: 'Credit', status: 'Unpaid', items: merged([...o.items, ...(o.extras || []).flatMap(x => x.items)]),
    customer: dine ? null : o, table: dine ? tableLine(billName(o)) : 'Delivery' }));
}
