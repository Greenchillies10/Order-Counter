// Merging one order edited on two phones. Pure logic: no page or database access.
// base is the copy both phones last agreed on, mine is this phone's, theirs is the database's.
const same = (a, b) => stable(a) === stable(b);
export const stable = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(key => [key, x[key]])) : x);

const lineKey = i => [i.n, i.p, !!i.nokot, !!i.custom].join('|');
// Quantities are merged by what each phone added or removed, so two edits to one list both count.
function mergeLines(base = [], mine = [], theirs = []) {
  if (same(mine, theirs) || same(theirs, base)) return mine;
  if (same(mine, base)) return theirs;
  const count = list => list.reduce((m, i) => m.set(lineKey(i), { ...i, q: (m.get(lineKey(i))?.q || 0) + i.q }), new Map());
  const b = count(base), a = count(mine), t = count(theirs), out = [];
  for (const k of new Set([...t.keys(), ...a.keys()])) {
    const was = b.get(k)?.q || 0, m = a.get(k)?.q || 0, o = t.get(k)?.q || 0;
    const q = m === o ? m : m === was ? o : o === was ? m : o + m - was;
    if (q > 0) out.push({ ...(t.get(k) || a.get(k)), q });
  }
  return out;
}

// Added batches are matched by their online order key or their time.
const batchKey = x => x.key || x.add || String(x.ts);
function mergeBatches(base = [], mine = [], theirs = []) {
  const map = list => new Map(list.map(x => [batchKey(x), x]));
  const b = map(base), a = map(mine), t = map(theirs), out = [];
  for (const k of new Set([...t.keys(), ...a.keys()])) {
    const was = b.get(k), m = a.get(k), o = t.get(k);
    // Gone on one side and untouched on the other: it was removed.
    if (!m || !o) { if (!was || !same(m || o, was)) out.push(m || o); continue }
    const batch = was && !same(m, was) ? { ...o, ...m } : { ...m, ...o };
    batch.items = mergeLines(was?.items, m.items, o.items);
    out.push(batch);
  }
  return out.sort((x, y) => x.ts - y.ts);
}

export const allLines = o => [...(o.items || []), ...['extras', 'added'].flatMap(k => (o[k] || []).flatMap(x => x.items))];
const sum = o => allLines(o).reduce((t, i) => t + i.p * i.q, 0);

// null means there is no copy on that side. Deletes made on the other phone arrive as a marker, handled by the caller.
export function mergeOrder(base, mine, theirs) {
  // Deleted here: stays deleted. Missing in the database: this phone's copy is new or has been tidied away.
  if (!mine) return base ? null : theirs;
  if (!theirs) return mine;
  if (same(mine, theirs)) return mine;
  if (base && same(mine, base)) return theirs;
  if (base && same(theirs, base)) return mine;
  const out = {};
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    let v;
    if (k === 'items') v = mergeLines(base?.items, mine.items, theirs.items);
    else if (k === 'extras' || k === 'added') v = mergeBatches(base?.[k], mine[k], theirs[k]);
    else if (k === 'keys' || k === 'addIds') v = [...new Set([...(theirs[k] || []), ...(mine[k] || [])])];
    else if (k === 'revised') v = [...new Map([...(theirs.revised || []), ...(mine.revised || [])].map(r => [r.id, r])).values()];
    // A field this phone changed is kept; anything else takes the database copy.
    else v = base && !same(mine[k], base[k]) ? mine[k] : k in theirs ? theirs[k] : base && k in base ? undefined : mine[k];
    if (v !== undefined) out[k] = v;
  }
  out.total = sum(out);
  // Dishes added on one phone while the other took payment: the bill opens again, so they are not lost.
  if (base && !base.closedAt && out.closedAt && out.status !== 'Cancelled') {
    const paidSide = mine.closedAt ? mine : theirs;
    if (out.total > sum(paidSide) + .001) {
      delete out.closedAt;
      Object.assign(out, { paid: 'Pending', method: '', status: 'New Order' });
    }
  }
  return out;
}
