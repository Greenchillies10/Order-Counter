// 80mm receipts: 48 monospaced characters per line, plain ASCII so any thermal printer can print it.
import './search.js';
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

export function kot({ title, place, persons, time, items }) {
  return [...center(title), RULE, ...wrap(place, W), ...(persons ? [`Persons: ${persons}`] : []), `Time: ${ascii(when(time))}`, RULE, 'QTY  ITEM',
    ...items.flatMap(i => wrap(i.n, W - 5).map((l, k) => (k ? '' : String(i.q)).padEnd(5) + l)), RULE].join('\n') + END;
}

export function bill({ time, details, items, total, payment }) {
  const row = (n, q, r, a) => n.padEnd(22) + String(q).padStart(4) + String(r).padStart(10) + String(a).padStart(12);
  return [...center('GREEN CHILLIES'), RULE, `Date: ${ascii(when(time))}`, ...details.flatMap(d => wrap(d, W)), RULE, row('ITEM', 'QTY', 'PRICE', 'AMOUNT'), RULE,
    ...items.flatMap(i => wrap(i.n, 21).map((l, k) => k ? l : row(l, i.q, i.p, i.p * i.q))), RULE,
    sides('GRAND TOTAL', `Rs.${total}`), sides('Payment', payment), RULE, ...center('Thank you!')].join('\n') + END;
}

export const base64 = text => btoa('\x1b@' + text);   // ESC @ resets the printer first
