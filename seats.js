// Seats and joined tables. The same file is used by Order-Counter and Dine-In-Menu. Keep both copies identical.
// A bill's seat is '' for the whole table, or its seat letters in order: 'A', 'AB', 'ABC', 'D' ...
export const SEATS = ['A', 'B', 'C', 'D'];
export const TABLES = Array.from({ length: 10 }, (_, i) => i + 1);
export const PERSONS = Array.from({ length: 15 }, (_, i) => String(i + 1));
// Tables 1-5 are fixed 4-seaters. Table 6 is a combinable 4-seater and 7-10 are combinable 2-seaters.
export const canCombine = n => n >= 6 && n <= 10;
export const seatsAt = n => n >= 7 ? SEATS.slice(0, 2) : SEATS;
// The most persons at one table, counting extra chairs.
export const maxAlone = n => n >= 7 ? 4 : 6;
export const maxParty = n => canCombine(n) ? 15 : maxAlone(n);
export const personsFor = n => PERSONS.slice(0, maxParty(n));
export const capacity = (n, joined = []) => Math.min(15, [n, ...joined].reduce((t, m) => t + maxAlone(m), 0));
// Free tables to join so that the party fits, nearest table numbers first.
export function suggestJoins(table, persons, free) {
  const joined = [];
  if (!canCombine(table)) return joined;
  for (const m of free.filter(m => canCombine(m) && m !== table).sort((a, b) => Math.abs(a - table) - Math.abs(b - table) || a - b)) {
    if (capacity(table, joined) >= Number(persons)) break;
    joined.push(m);
  }
  return joined.sort((a, b) => a - b);
}
export const isSeat = s => typeof s === 'string' && /^A?B?C?D?$/.test(s);
export const seatText = s => !s ? 'Whole Table' : s.length === 1 ? 'Seat ' + s : `Seats ${[...s.slice(0, -1)].join(', ')} & ${s.at(-1)}`;
export const joinedOf = o => [...new Set(Object.values(o?.joinedTables || {}).map(Number))]
  .filter(n => canCombine(n) && canCombine(Number(o.tableNumber)) && n !== Number(o.tableNumber)).sort((a, b) => a - b).slice(0, 4);
export const tableName = o => `Table ${[o.tableNumber, ...joinedOf(o)].join(' + ')}`;
export const billName = o => o.seat ? `${tableName(o)} — ${seatText(o.seat)}` : tableName(o);
// Seats in use across a table's open bills: a list of letters, or 'WHOLE'.
export const takenBy = bills => bills.some(b => !b.seat) ? 'WHOLE' : SEATS.filter(x => bills.some(b => b.seat.includes(x)));
export const freeSeats = (taken, table) => taken === 'WHOLE' ? [] : seatsAt(table).filter(x => !taken.includes(x));
// The seats for a new party: '' is the whole table, null means no seat is free.
export function autoSeat(persons, taken, table) {
  const free = freeSeats(taken, table), all = seatsAt(table).length;
  if (!free.length) return null;
  if (free.length === all && Number(persons) >= all) return '';
  return free.slice(0, Number(persons)).join('');
}
