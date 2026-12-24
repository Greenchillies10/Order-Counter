// Seats and joined tables. The same file is used by Order-Counter and Dine-In-Menu. Keep both copies identical.
// A bill's seat is '' for the whole table, or its seat letters in order: 'A', 'AB', 'ABC', 'D' ...
export const SEATS = ['A', 'B', 'C', 'D'];
export const TABLES = Array.from({ length: 10 }, (_, i) => i + 1);
export const PERSONS = Array.from({ length: 15 }, (_, i) => String(i + 1));
export const isSeat = s => typeof s === 'string' && /^A?B?C?D?$/.test(s);
export const seatText = s => !s ? 'Whole Table' : s.length === 1 ? 'Seat ' + s : `Seats ${[...s.slice(0, -1)].join(', ')} & ${s.at(-1)}`;
export const joinedOf = o => [...new Set(Object.values(o?.joinedTables || {}).map(Number))]
  .filter(n => TABLES.includes(n) && n !== o.tableNumber).slice(0, 2).sort((a, b) => a - b);
export const tableName = o => `Table ${[o.tableNumber, ...joinedOf(o)].join(' + ')}`;
export const billName = o => o.seat ? `${tableName(o)} — ${seatText(o.seat)}` : tableName(o);
// Seats in use across a table's open bills: a list of letters, or 'WHOLE'.
export const takenBy = bills => bills.some(b => !b.seat) ? 'WHOLE' : SEATS.filter(x => bills.some(b => b.seat.includes(x)));
export const freeSeats = taken => taken === 'WHOLE' ? [] : SEATS.filter(x => !taken.includes(x));
// The seats for a new party: '' is the whole table, null means no seat is free.
export function autoSeat(persons, taken) {
  const free = freeSeats(taken);
  if (!free.length) return null;
  if (free.length === SEATS.length && Number(persons) >= 4) return '';
  return free.slice(0, Number(persons)).join('');
}
