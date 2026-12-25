// Matches money-received notifications to unpaid UPI orders. Pure logic: no page or phone access.
const BEFORE = 10 * 60 * 1000;   // paid, then the order was placed
const AFTER = 30 * 60 * 1000;    // ordered, then paid
const TWIN = 3 * 60 * 1000;      // one payment reported by two apps

const tagOf = text => /GC[-\s]?(\d{4})(?!\d)/i.exec(text || '')?.[1];
const clean = v => String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const named = (text, name) => clean(name).length >= 3 && ` ${clean(text)} `.includes(` ${clean(name)} `);

// The UPI app and the bank SMS both report one payment. Only the first of each such pair counts.
export function distinct(events) {
  const kept = [];
  for (const e of [...events].sort((a, b) => a.time - b.time || String(a.key).localeCompare(b.key))) {
    const first = kept.find(k => k.amount === e.amount && !k.also.has(e.pkg) && k.pkg !== e.pkg && e.time - k.time <= TWIN
      && !(tagOf(k.text) && tagOf(e.text) && tagOf(k.text) !== tagOf(e.text)));
    if (first) { first.also.set(e.pkg, e.key); first.text += ' ' + e.text }
    else kept.push({ ...e, also: new Map() });
  }
  return kept.map(k => ({ ...k, keys: [k.key, ...k.also.values()] }));
}

const open = o => o.orderType !== 'dine-in' && o.method === 'UPI' && o.paid === 'Pending' && o.status !== 'Cancelled'
  && !o.upiKey && o.total > 0 && !(o.items || []).some(i => !(i.p > 0));

// Returns { changes: [orders to save], used: [notification keys that are now spent] }.
export function match(orders, events, used = []) {
  const spent = new Set(used), changes = new Map(), done = [];
  const now = o => changes.get(o.id) || o;
  for (const e of distinct(events)) {
    // A late second report of a spent payment is spent too.
    if (e.keys.some(k => spent.has(k))) { done.push(...e.keys.filter(k => !spent.has(k))); continue }
    const near = orders.map(now).filter(o => open(o) && Math.abs(o.total - e.amount) < 0.005
      && e.time >= o.ts - BEFORE && e.time <= o.ts + AFTER).sort((a, b) => a.ts - b.ts);
    const tag = tagOf(e.text);
    let hit = tag ? near.find(o => o.upiRef === 'GC-' + tag) : null;
    // A tag that belongs to an order not here yet waits for that order.
    if (!hit && tag) continue;
    if (!hit) {
      const byName = near.filter(o => named(e.text, o.name));
      const pool = byName.length ? byName : near.slice(0, 1);
      const twins = pool.length ? near.filter(o => clean(o.name) === clean(pool[0].name)) : [];
      if (twins.length > 1) {
        for (const o of twins) changes.set(o.id, { ...o, upiDup: true });
        done.push(...e.keys);
        continue;
      }
      hit = pool[0];
    }
    if (!hit) continue;
    changes.set(hit.id, { ...hit, paid: 'Paid', upiVerified: true, upiDup: false, upiKey: e.key });
    done.push(...e.keys);
  }
  return { changes: [...changes.values()], used: done };
}
