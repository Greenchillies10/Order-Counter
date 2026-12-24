// 80mm receipts: 48 monospaced characters per line, plain ASCII so any thermal printer can print it.
import './search.js';
import './ui.js';
const W = 48, RULE = '-'.repeat(W);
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
const center = t => wrap(t, W).map(l => ' '.repeat(Math.floor((W - l.length) / 2)) + l);
const sides = (left, right) => ascii(left).padEnd(W - ascii(right).length) + ascii(right);
const when = t => new Date(t).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const END = '\n'.repeat(6);   // five blank lines, so the paper clears the cutter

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

export function kot({ title, place, persons, time, items }) {
  items = items.filter(i => i.n !== 'Delivery Charge');
  return [...center(title), RULE, ...wrap(place, W), ...(persons ? [`Persons: ${persons}`] : []), `Time: ${ascii(when(time))}`, RULE, 'QTY  ITEM',
    ...items.flatMap(i => wrap(dishName(i.n), W - 5).map((l, k) => (k ? '' : String(i.q)).padEnd(5) + l)), RULE].join('\n') + END;
}

export function bill({ time, details, items, total, payment }) {
  const row = (n, q, r, a) => n.padEnd(22) + String(q).padStart(4) + String(r).padStart(10) + String(a).padStart(12);
  return [...center('GREEN CHILLIES'), RULE, `Date: ${ascii(when(time))}`, ...details.flatMap(d => wrap(d, W)), RULE, row('ITEM', 'QTY', 'PRICE', 'AMOUNT'), RULE,
    ...items.flatMap(i => wrap(dishName(i.n), 21).map((l, k) => k ? l : row(l, i.q, i.p, i.p * i.q))), RULE,
    sides('GRAND TOTAL', `Rs.${total}`), sides('Payment', payment), RULE, ...center((() => { try { return localStorage.getItem('billFooter') } catch {} })() || 'Thank you for ordering from Green Chillies!')].join('\n') + END;
}

export const base64 = text => btoa('\x1b@' + text);   // ESC @ resets the printer first
