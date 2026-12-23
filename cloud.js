// Online menu and incoming customer orders. The counter keeps working if this cannot load.
import { firebaseConfig, MENU_PATH, ORDERS_PATH, SDK, isConfigured, keyOf } from './firebase-config.js';
import { autoPrint, hasOrder } from './autoprint.js';

const QUEUE = 'menuQueue';
const read = () => { try { return JSON.parse(localStorage.getItem(QUEUE)) || {} } catch { return {} } };
const write = q => { try { localStorage.setItem(QUEUE, JSON.stringify(q)) } catch {} };
// Dishes without a price stay off the customer page.
const publicDish = m => m.p > 0 ? { n: m.n, p: m.p, c: m.c || 'Other', o: m.o ?? 1e12, on: m.on !== false, catOff: !!m.coff, inStock: m.on !== false && !m.coff } : null;
const replacing = () => { try { return !!localStorage.getItem('menuReplace') } catch { return false } };
const replaced = () => { try { localStorage.removeItem('menuReplace') } catch {} };
// Tables and seats with an unpaid bill, read from the orders saved on this phone.
const occupiedTables = () => Object.fromEntries(JSON.parse(localStorage.getItem('orders') || '[]')
  .filter(o => o.orderType === 'dine-in' && !o.closedAt)
  .map(o => [`table_${o.tableNumber}${o.seat ? '_Seat_' + o.seat : ''}`, { occupied: true, persons: o.persons || '1' }]));

export function createCloud({ getMenu, onAdopt, onOrder, status }) {
  let api = null, database = null, auth = null, user = null, stopListening = null, sentTables = null;

  // Writes table_status only when it changes. A paid or cleared table drops out, which deletes it.
  function syncTables() {
    if (!user) return;
    let tables, json;
    try { tables = occupiedTables(); json = JSON.stringify(tables) } catch { return }
    if (json === sentTables) return;
    sentTables = json;
    api.set(api.ref(database, 'table_status'), tables).catch(() => {
      status('Table status was not updated. Publish the new database rules.', user);
      setTimeout(() => { sentTables = null }, 30000);
    });
  }

  // Menu changes wait here until the server confirms them, so none are lost while offline.
  function queue(id, value) { const q = read(); q[keyOf(id)] = value; write(q); flush() }
  function flush() {
    if (!user) return;
    for (const [key, value] of Object.entries(read())) {
      api.set(api.ref(database, MENU_PATH + '/' + key), value).then(() => {
        const q = read();
        if (JSON.stringify(q[key]) === JSON.stringify(value)) { delete q[key]; write(q) }
      }).catch(() => status('The online menu was not updated. Check the database rules.', user));
    }
  }
  const whole = () => Object.fromEntries(getMenu().filter(publicDish).map(m => [keyOf(m.id), publicDish(m)]));
  async function publishAll() { await api.set(api.ref(database, MENU_PATH), whole()); write({}); replaced() }

  async function listen() {
    const menuRef = api.ref(database, MENU_PATH);
    try {
      const remote = (await api.get(menuRef)).val();
      if (remote && localStorage.getItem('menuSeeded')) onAdopt(remote, read());
      localStorage.removeItem('menuSeeded');
      if (getMenu().length && (replacing() || !remote)) await publishAll();
    } catch { status('Could not reach the online menu. It will retry when you reopen the app.', user) }
    flush();
    stopListening = api.onChildAdded(api.ref(database, ORDERS_PATH), async snap => {
      // Remove from the queue only after the order is safely saved on this phone.
      const value = snap.val(), known = hasOrder(snap.key);
      if (await onOrder(snap.key, value)) {
        if (!known) autoPrint(snap.key, value);
        api.remove(snap.ref).catch(() => {}); syncTables();
      }
    }, () => { stopListening = null; status('This account cannot read online orders. Check the UID in the database rules.', user) });
  }

  async function start() {
    if (!isConfigured()) return status('Online ordering is not set up: the database address in firebase-config.js is incomplete.', null);
    try {
      const [app, db, au] = await Promise.all(['app', 'database', 'auth'].map(n => import(`${SDK}firebase-${n}.js`)));
      api = { ...db, ...au };
      const fb = app.initializeApp(firebaseConfig);
      database = db.getDatabase(fb);
      auth = au.initializeAuth(fb, { persistence: au.indexedDBLocalPersistence });
      au.onAuthStateChanged(auth, u => {
        user = u;
        sentTables = null;
        stopListening?.(); stopListening = null;
        status(u ? 'Signed in. Customer orders arrive while the app is open.' : 'Sign in to publish your menu and receive customer orders.', u);
        if (u) listen();
      });
      setInterval(syncTables, 2000);
    } catch { status('Could not connect. Check the internet, then reopen the app.', null) }
  }

  return {
    start,
    save: m => queue(m.id, publicDish(m)),
    remove: id => queue(id, null),
    publishAll,
    signIn: (email, password) => auth ? api.signInWithEmailAndPassword(auth, email, password) : Promise.reject(new Error('offline')),
    signOut: () => api.signOut(auth)
  };
}
