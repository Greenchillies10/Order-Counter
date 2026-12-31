// 80mm receipts: 48 monospaced characters per line, plain ASCII so any thermal printer can print it.
import './search.js';
import './ui.js';
const ascii = s => String(s ?? '').replace(/[\u00a0\u202f]/g, ' ').replace(/[\u2013\u2014]/g, '-').replace(/\u20b9/g, 'Rs.').replace(/[^\x20-\x7e]/g, '?');
const wrap = (text, width) => {
  const lines = [''];
  for (let word of ascii(text).split(' ')) {
    while (word.length > width) { if (lines.at(-1)) lines.push(''); lines[lines.length - 1] = word.slice(0, width); word = word.slice(width); lines.push('') }
    const next = lines.at(-1) ? lines.at(-1) + ' ' + word : word;
    if (next.length > width) lines.push(word); else lines[lines.length - 1] = next;
  }
  return lines.filter(Boolean);
};

// Printouts show the full dish name in capitals and no category. "Chicken" under Non-Veg Fried Rice prints as CHICKEN FRIED RICE.
const TYPES = { 'Veg Soup': 'Soup', 'Non-Veg Soup': 'Soup', 'Veg Fried Rice': 'Fried Rice', 'Non-Veg Fried Rice': 'Fried Rice', 'Veg Noodles': 'Noodles', 'Non-Veg Noodles': 'Noodles',
  Biriyani: 'Biriyani', Maggi: 'Maggi', Wraps: 'Wrap', Rolls: 'Roll', Sandwiches: 'Sandwich', Burgers: 'Burger', Pasta: 'Pasta', Salads: 'Salad', Mushroom: 'Mushroom', Paneer: 'Paneer', Gobi: 'Gobi', Potato: 'Potato',
  'Al Faham': 'Al Faham', Tandoori: 'Tandoori', 'Fresh Juice': 'Juice', Shakes: 'Shake', 'Ice Cream': 'Ice Cream', 'Cold Beverages with Ice Cream': 'with Ice Cream' };
const savedMenu = () => { try { return JSON.parse(localStorage.getItem('menu')) || [] } catch { return [] } };
export function dishName(text) {
  const menu = savedMenu(), tagged = String(text).match(/^(.*) \(([^()]*)\)$/);
  let name = String(text), category = '';
  if (tagged && (TYPES[tagged[2]] || menu.some(m => m.c === tagged[2]))) [, name, category] = tagged;
  else { const found = menu.filter(m => m.n === name); if (found.length === 1) category = found[0].c }
  const type = TYPES[category];
  let full = name;
  if (type && !name.toLowerCase().includes(type.toLowerCase()) && !(type === 'Juice' && /lassi|milk/i.test(name))) full += ' ' + type;
  // Veg and Non-Veg lists share names such as Schezwan and Special, so those keep the diet word.
  const diet = category.match(/^(Non-Veg|Veg) (.*)$/);
  if (diet && !name.startsWith(diet[1]) && menu.some(m => m.n === name && m.c === (diet[1] === 'Veg' ? 'Non-Veg ' : 'Veg ') + diet[2])) full = diet[1] + ' ' + full;
  return full.toUpperCase();
}

const B = 46;   // bill width, plus a 1-space left margin
export const DEFAULTS = { name: 'Green Chillies', addr: 'NEAR VINAYAKA MISSION MEDICAL COLLEGE, SEERAGAPADI, SALEM', email: 'greenchillies@gmail.com', phone: '7708978230', foot: 'Thank you for choosing greenchillies restaurant' };
export const load = (k, f) => { try { return JSON.parse(localStorage.getItem(k)) ?? f } catch { return f } };
const stamp = t => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).formatToParts(new Date(t)).map(p => [p.type, p.value]));
// One number per bill: a reprint keeps the number it was first given.
export function today() {
  const now = stamp(Date.now()), ddmm = now.year.slice(2) + now.month + now.day;
  return { ddmm, day: ddmm + now.year };
}
const saveNumbers = d => {
  const keys = Object.keys(d.map);
  for (const k of keys.slice(0, Math.max(0, keys.length - 1000))) delete d.map[k];
  try { localStorage.setItem('billNos', JSON.stringify(d)) } catch {}
};
// A number issued by the shared counter. Returns false if this bill already has one.
export function adoptNumber(id, { n, ddmm, day }) {
  const d = load('billNos', {}), now = today();
  d.map ||= {};
  if (d.map[id]) return false;
  d.map[id] = { n, ddmm };
  if (d.day !== now.day) Object.assign(d, { day: now.day, last: 0, off: 0 });
  if (typeof n === 'number' && (!day || day === now.day)) d.last = Math.max(d.last || 0, n);
  saveNumbers(d);
  return true;
}
export function deviceTag() {
  let tag = load('deviceTag', '');
  if (!tag) {
    tag = 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)] + (2 + Math.floor(Math.random() * 8));
    try { localStorage.setItem('deviceTag', JSON.stringify(tag)) } catch {}
  }
  return tag;
}
const shared = () => { try { return localStorage.getItem('cloudNumbers') === 'on' } catch { return false } };
function issue(id, offline) {
  const now = today(), d = load('billNos', {});
  d.map ||= {};
  if (d.day !== now.day) Object.assign(d, { day: now.day, last: 0, off: 0 });
  if (!d.map[id]) {
    // Offline numbers carry this phone's tag, such as K7-1, so two phones cannot issue the same one.
    d.map[id] = { n: offline ? `${deviceTag()}-${d.off = (d.off || 0) + 1}` : ++d.last, ddmm: now.ddmm };
    saveNumbers(d);
  }
  return d.map[id];
}
export const offlineNumber = id => issue(id, true);
// A customer order that arrived with its own invoiceNo keeps it and never takes a number from the daily counter.
export const cleanInvoice = v => typeof v === 'string' && /^[\w\/-]{1,40}$/.test(v.trim()) ? v.trim() : '';
export const ownNumber = id => cleanInvoice(load('orders', []).find(o => o.id === id)?.invoiceNo);
const sequential = no => `INV-${no.ddmm}-${String(no.n).padStart(4, '0')}`;
// invoice is the printed number. token is its last part for a customer number, such as A1B2C.
const billNumber = id => {
  const own = ownNumber(id);
  if (own) return { invoice: own, token: own.split('-').pop() };
  const no = load('billNos', {}).map?.[id] || issue(id, shared());
  return { invoice: sequential(no), token: no.n };
};
const SAMPLE = () => { const d = stamp(Date.now()); return { invoice: sequential({ n: 1, ddmm: d.year.slice(2) + d.month + d.day }), token: 1 } };
// Rows are { t, size, mid } or { logo }, so the printer and the preview share one layout.
export function billRows({ id, time, items, total, method, status, customer, table }, sample) {
  const info = { ...DEFAULTS, ...load('rcpt', {}) }, show = load('rcptShow', {}), on = k => show[k] !== false;
  const rows = [], add = (t, size = 0, mid = false) => rows.push({ t, size, mid });
  const mid = (t, size) => wrap(t, size === 17 ? 23 : 48).forEach(l => add(l, size, true));
  const lr = (l, r, size) => add(ascii(l).padEnd(B - ascii(r).length) + ascii(r), size);
  const rule = c => add(c.repeat(B)), money = n => Number(n).toFixed(2);
  const no = sample ? SAMPLE() : billNumber(id);
  const d = stamp(time), logo = load('logo', null);
  if (on('logo') && logo) rows.push({ logo });
  if (on('billShop')) mid(info.name, 1);
  if (on('contact')) { mid(info.addr); mid(`Email: ${info.email}`); mid(`Phone: ${info.phone}`) }
  add(''); mid('INVOICE', 1); rule('=');
  const dated = `Date: ${d.day}-${d.month}-${d.year} ${d.hour}:${d.minute} ${d.dayPeriod.toUpperCase()}`, numbered = `No: ${no.invoice}`;
  if (dated.length + numbered.length < B) lr(dated, numbered); else { add(dated); add(numbered) }
  rule('=');
  if (customer && on('customer')) {
    for (const [k, v] of [['Customer', customer.name], ['Phone', customer.phone], ['Address', customer.addr]]) wrap(v || '-', B - 11).forEach((l, n) => add((n ? ' '.repeat(11) : k.padEnd(8) + ' : ') + l));
    rule('-');
  }
  const cols = (n, q, r, a) => add(n.padEnd(22) + String(q).padStart(4) + String(r).padStart(9) + String(a).padStart(11));
  cols('ITEM', 'QTY', 'RATE', 'TOTAL'); rule('-');
  for (const i of items) wrap(i.custom ? i.n.toUpperCase() : dishName(i.n), 21).forEach((l, k) => k ? add(l) : cols(l, i.q, money(i.p), money(i.p * i.q)));
  rule('-');
  add(`Items : ${items.reduce((n, i) => n + i.q, 0)}`); lr('Sub Total :', `INR ${money(total)}`); add('');
  lr('Total :', `INR ${money(total)}`, 1); add(''); rule('-');
  if (on('payment')) { mid('PAYMENT'); lr('Method:', method); lr('Status:', status) }
  rule('.');
  if (on('token')) mid(`Token: #${no.token}`, 17);
  mid((customer && globalThis.orderMode?.(customer)) || table || 'Delivery', 17);
  mid(info.foot);
  return rows;
}
export function kotRows({ id, time, items, extra, customer, persons, table, note }, sample) {
  const info = { ...DEFAULTS, ...load('rcpt', {}) }, show = load('rcptShow', {});
  const list = items.filter(i => !i.nokot && i.n !== 'Delivery Charge');
  if (!list.length) return [];
  const rows = [], add = (t, size = 0, mid = false, bold = false) => rows.push({ t, size, mid, bold });
  const mid = (t, size) => wrap(t, 48).forEach(l => add(l, size, true));
  const no = sample ? SAMPLE() : billNumber(id), d = stamp(time);
  if (show.kShop === true) mid(info.name, 1);
  if (extra) mid('ADDITIONAL KOT', 1);
  if (show.kToken !== false) mid(`Token: #${no.token}`, 1);
  mid(!table || table === 'Delivery' ? (customer && globalThis.orderMode?.(customer)) || 'Delivery - Online' : `${table} - Dine-in`, 1);
  if (show.kNo !== false) mid(`Date: ${d.day}-${d.month}-${d.year} ${+d.hour}:${d.minute} ${d.dayPeriod.toUpperCase()}`);
  if (show.kName === true && customer?.name) mid(`Customer: ${customer.name}`);
  if (show.kPersons === true && persons) mid(`Persons: ${persons}`);
  add('-'.repeat(B));
  for (const i of list) wrap(`${i.q} X ${(i.custom ? i.n : dishName(i.n)).toUpperCase()}`, B).forEach(l => add(l, 1, false, true));
  if (note) wrap(`NOTE: ${String(note).toUpperCase()}`, B).forEach(l => add(l, 0, false, true));
  add('-'.repeat(B));
  if (show.kNo !== false) mid(`Invoice Number: ${no.invoice}`);
  mid(`Total Items: ${list.length} | Total Qty: ${list.reduce((n, i) => n + i.q, 0)}`);
  return rows;
}
// Slips for an order the kitchen already has: customer add-ons, and swaps of unavailable dishes.
const dishText = i => (i.custom ? i.n : dishName(i.n)).toUpperCase();
function runningRows(o, table, title, body) {
  const rows = [], add = (t, size = 0, mid = false, bold = false) => rows.push({ t, size, mid, bold });
  const mid = (t, size) => wrap(t, 48).forEach(l => add(l, size, true));
  const line = (t, size = 1) => wrap(t, B).forEach(l => add(l, size, false, true));
  const no = billNumber(o.id), d = stamp(o.ts), dine = o.orderType === 'dine-in';
  title.forEach(t => mid(t, 1));
  line(`Order ID: ${no.invoice}`, 0);
  line(`Customer: ${o.name || (dine ? table : 'Customer')}`, 0);
  line(dine ? `${table} - Dine-in` : globalThis.orderMode?.(o) || 'Delivery - Online', 0);
  line(`Original Order Time: ${d.day}-${d.month}-${d.year} ${+d.hour}:${d.minute} ${d.dayPeriod.toUpperCase()}`, 0);
  add('-'.repeat(B));
  body(line);
  add('-'.repeat(B));
  return rows;
}
export function addonKot(o, batch, table) {
  const list = batch.items.filter(i => !i.nokot && i.n !== 'Delivery Charge');
  if (!list.length) return '';
  return render(runningRows(o, table, ['*** ADDITIONAL ORDER KOT ***'], line => {
    for (const i of list) line(`${i.q} X ${dishText(i)}`);
    if (batch.cook) line(`NOTE: ${String(batch.cook).toUpperCase()}`, 0);
  }));
}
export function revisedKot(o, change, table) {
  return render(runningRows(o, table, ['*** REVISED / REPLACEMENT KOT', '(ALREADY RUNNING) ***'], line => {
    line(`UNAVAILABLE: ${change.gone.q} X ${dishText(change.gone)}`, 0);
    if (!change.next.length) return line('NO REPLACEMENT - DO NOT MAKE THIS ITEM');
    line('REPLACEMENT:', 0);
    for (const i of change.next) line(`${i.q} X ${dishText(i)}`);
  }));
}
// GS ! sets the size (1 = double height, 17 = double height and width). GS v 0 prints the logo.
export const kot = data => render(kotRows(data));
export const bill = data => render(billRows(data));
const render = rows => !rows.length ? '' : rows.map(r => r.logo
  ? '\x1ba\x01\x1dv0\x00' + String.fromCharCode(r.logo.w / 8, 0, r.logo.h & 255, r.logo.h >> 8) + atob(r.logo.bits) + '\n\x1ba\x00'
  : (r.mid ? '\x1ba\x01' : ' ') + (r.size ? '\x1d!' + String.fromCharCode(r.size) : '') + (r.bold ? '\x1bE\x01' : '') + r.t + (r.bold ? '\x1bE\x00' : '') + (r.size ? '\x1d!\x00' : '') + '\n' + (r.mid ? '\x1ba\x00' : '')).join('') + '\n'.repeat(4);
// Today's orders get their number as soon as they are listed; older ones only show a number they already have.
window.invoiceNo = (id, ts) => {
  const own = ownNumber(id);
  if (own) return own;
  const day = t => { const d = stamp(t); return d.day + d.month + d.year };
  let no = load('billNos', {}).map?.[id];
  if (!no && day(ts) === day(Date.now())) {
    // With phones sharing one counter, the number is asked for and appears a moment later.
    if (shared()) window.billCounter?.request(id);
    else no = issue(id, false);
  }
  return no ? sequential(no) : '';
};
export const tableLine = name => name.replace(/^Table /, 'Table: T').replace(/ \+ /g, ' + T').replace(' — ', ' / ');
// The Android print screen takes plain text, without printer commands or the logo.
export const plain = text => text.replace(/\x1ba\x01\x1dv0\x00[\s\S]*?\n\x1ba\x00/g, '').replace(/\x1d![\s\S]|\x1b[aE][\s\S]/g, '');

export const base64 = text => btoa('\x1b@' + text);   // ESC @ resets the printer first
