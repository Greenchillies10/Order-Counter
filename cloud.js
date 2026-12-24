// Online menu and incoming customer orders. The counter keeps working if this cannot load.
import { firebaseConfig, MENU_PATH, ORDERS_PATH, SDK, isConfigured, keyOf } from './firebase-config.js';
import { autoPrint, hasOrder } from './autoprint.js';
import { joinedOf, takenBy } from './seats.js';

const QUEUE = 'menuQueue';
// Online order settings (call button and Sunday rules), read by the customer page.
const CONFIG_PATH = 'public_config', CONFIG = 'shopConfig', CONFIG_PENDING = 'shopConfigPending';
export const readConfig = () => { try { return JSON.parse(localStorage.getItem(CONFIG)) || {} } catch { return {} } };
const read = () => { try { return JSON.parse(localStorage.getItem(QUEUE)) || {} } catch { return {} } };
const write = q => { try { localStorage.setItem(QUEUE, JSON.stringify(q)) } catch {} };
// Dishes without a price stay off the customer page.
const publicDish = m => m.p > 0 ? { n: m.n, p: m.p, c: m.c || 'Other', o: m.o ?? 1e12, on: m.on !== false, catOff: !!m.coff, inStock: m.on !== false && !m.coff } : null;
const replacing = () => { try { return !!localStorage.getItem('menuReplace') } catch { return false } };
const replaced = () => { try { localStorage.removeItem('menuReplace') } catch {} };
// Each table's taken seats and unpaid bills, read from the orders saved on this phone.
function occupiedTables() {
  const open = JSON.parse(localStorage.getItem('orders') || '[]').filter(o => o.orderType === 'dine-in' && !o.closedAt);
  const tables = {}, part = o => ({ seat: o.seat || '', persons: o.persons || '1' });
  for (const o of open) {
    const t = tables['table_' + o.tableNumber] ||= { occupied: true, persons: o.persons || '1', bills: [] };
    t.bills.push(part(o));
    t.seats = takenBy(t.bills);
  }
  for (const o of open) for (const n of joinedOf(o))
    tables['table_' + n] ||= { occupied: true, persons: o.persons || '1', seats: 'WHOLE', joinedTo: o.tableNumber, bills: [part(o)] };
  return tables;
}

export function createCloud({ getMenu, onAdopt, onOrder, onConfig, status }) {
  let api = null, database = null, auth = null, user = null, stopListening = null, stopConfig = null, sentTables = null;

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

  // Settings changed on this phone wait until the server confirms them. Otherwise the online copy wins.
  const pendingConfig = () => { try { return !!localStorage.getItem(CONFIG_PENDING) } catch { return false } };
  function flushConfig() {
    if (!user || !pendingConfig()) return;
    const sent = readConfig(), json = JSON.stringify(sent);
    api.set(api.ref(database, CONFIG_PATH), sent).then(() => {
      if (JSON.stringify(readConfig()) === json) localStorage.removeItem(CONFIG_PENDING);
    }).catch(() => status('Online order settings were not saved. Publish the new database rules.', user));
  }
  function saveConfig(config) {
    try { localStorage.setItem(CONFIG, JSON.stringify(config)); localStorage.setItem(CONFIG_PENDING, '1') } catch {}
    flushConfig();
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
    flushConfig();
    stopConfig?.();
    stopConfig = api.onValue(api.ref(database, CONFIG_PATH), snap => {
      if (pendingConfig() || !snap.exists()) return;
      try { localStorage.setItem(CONFIG, JSON.stringify(snap.val())) } catch {}
      onConfig(snap.val());
    }, () => status('Online order settings could not be read. Publish the new database rules.', user));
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
        stopConfig?.(); stopConfig = null;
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
    saveConfig,
    signIn: (email, password) => auth ? api.signInWithEmailAndPassword(auth, email, password) : Promise.reject(new Error('offline')),
    signOut: () => api.signOut(auth)
  };
}
