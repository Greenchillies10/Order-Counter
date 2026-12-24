// Prints the KOT and/or bill when a customer order arrives.
import { kot, bill, base64 } from './receipt.js';
import { billName } from './seats.js';

const get = k => { try { return localStorage.getItem(k) } catch { return null } };
const json = (k, fallback) => { try { return JSON.parse(get(k)) ?? fallback } catch { return fallback } };
const enabled = (k, initial) => (get(k) ?? initial) === 'on';
const native = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins.CounterNative : null;

// Two switches under Settings > Printing.
for (const [key, initial, text] of [['autoKot', 'off', 'Auto-print KOT when a new order arrives'], ['autoBill', 'off', 'Auto-print Customer Bill when a new order arrives']]) {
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
const merged = items => [...items.reduce((m, i) => { const k = i.n + '|' + i.p; m.set(k, { ...i, q: (m.get(k)?.q || 0) + i.q }); return m }, new Map()).values()];

async function send(text) {
  if (get('btprint') === 'off') return native.printText({ text, name: 'Green Chillies' });
  const printer = json('printer', null);
  if (printer) return native.printDirect({ address: printer.address, data: base64(text) });
  return native.rawbt({ data: base64(text) });
}

let queue = Promise.resolve();
function enqueue(text) {
  queue = queue.then(() => send(text))
    .catch(() => { document.getElementById('msg').textContent = 'Auto-print failed. Check the printer, then use the Print button on the order.' })
    .then(() => new Promise(done => setTimeout(done, 800)));
}

export function autoPrint(key, incoming) {
  const o = find(key);
  if (!o || !native) return;
  const dine = o.orderType === 'dine-in', number = String(o.id).replace(/[^a-z0-9]/gi, '').slice(-5).toUpperCase();
  const place = dine ? billName(o).toUpperCase() : `Online Order #${number}`;
  const persons = dine && o.persons !== 'Not set' ? o.persons : '';
  // A follow-up order joins an open table bill, so only its own dishes go to the kitchen.
  const extra = dine && o.id !== key ? o.extras?.find(x => x.ts === Number(incoming?.timestamp)) || o.extras?.at(-1) : null;
  if (enabled('autoKot', 'off')) enqueue(kot({ title: `GREEN CHILLIES — ${extra ? 'ADDITIONAL ' : ''}KOT`, place, persons, time: extra ? extra.ts : o.ts, items: extra ? extra.items : merged(o.items) }));
  if (enabled('autoBill', 'off')) enqueue(bill({ time: o.ts, total: o.total, payment: 'Unpaid', items: merged([...o.items, ...(o.extras || []).flatMap(x => x.items)]),
    details: dine ? [place, persons && `Persons: ${persons}`, `Bill #${number}`].filter(Boolean) : [place, o.name, o.phone, o.addr].filter(Boolean) }));
}
