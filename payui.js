// Settings > Online Payments, and marking orders paid from the notifications the phone has seen.
import { match } from './upi.js';

const $ = id => document.getElementById(id);
const valid = v => /^[\w.-]{2,}@[a-zA-Z][a-zA-Z0-9.-]+$/.test(v);
const masked = v => { const [name, bank] = v.split('@'); return `${name.slice(0, name.length > 5 ? 5 : 2)}****@${bank}` };
const get = (k, d) => { try { return localStorage.getItem(k) ?? d } catch { return d } };
const set = (k, v) => { try { localStorage.setItem(k, v); return true } catch { return false } };
const digest = async v => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('owner:' + v)))].map(b => b.toString(16).padStart(2, '0')).join('');

// The 4-digit Owner Security PIN, used where there is no screen lock. The first use sets it.
function ownerPin() {
  const saved = get('ownerPin', '');
  const box = document.createElement('dialog');
  box.style.cssText = 'width:min(92vw,360px);background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:12px;padding:16px';
  box.innerHTML = `<h2>${saved ? 'Enter' : 'Create a'} 4-digit Owner Security PIN</h2><input type="password" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="Owner Security PIN"><small class="danger" role="alert"></small><div class="row"><button type="button" class="go">OK</button><button type="button">Cancel</button></div>`;
  document.body.append(box);
  box.showModal();
  return new Promise(done => {
    const input = box.querySelector('input'), [ok, cancel] = box.querySelectorAll('button');
    const end = result => { box.close(); box.remove(); done(result) };
    cancel.onclick = () => end(false);
    box.addEventListener('cancel', e => { e.preventDefault(); end(false) });
    ok.onclick = async e => {
      e.stopPropagation();
      if (!/^\d{4}$/.test(input.value)) return box.querySelector('.danger').textContent = 'Enter exactly 4 digits.';
      const hash = await digest(input.value);
      if (!saved) return end(set('ownerPin', hash));
      if (hash === saved) return end(true);
      input.value = '';
      box.querySelector('.danger').textContent = 'Wrong PIN.';
    };
  });
}

export function payments({ getOrders, put, save, say, native }) {
  let config = {}, sent = null, busy = false, last = 0;
  const auto = () => get('upiAuto', 'on') !== 'off';
  const verifying = () => !!native && config.upiCheckoutEnabled === true && auto();

  async function status() {
    let access = false;
    try { access = !!native && (await native.upiStatus()).access } catch {}
    $('upiAccess').textContent = access ? 'Active' : 'Not Enabled';
    $('upiAccess').style.cssText = access ? 'background:var(--leaf);color:var(--on)' : '';
  }
  function draw() {
    const id = config.upiId || '';
    $('upiOn').checked = !!config.upiCheckoutEnabled;
    $('upiShown').textContent = id ? masked(id) : 'Not set';
    $('upiAuto').checked = !!config.upiCheckoutEnabled && auto();
    $('upiAuto').disabled = !config.upiCheckoutEnabled;
    $('bPay').textContent = !config.upiCheckoutEnabled ? 'UPI checkout off' : id ? 'UPI checkout on' : 'Set UPI ID';
    if (native && sent !== verifying()) {
      sent = verifying();
      native.setUpiVerify({ enabled: sent }).catch(() => { sent = null });
    }
    status();
  }
  const editing = on => {
    $('upiEdit').hidden = !on; $('upiId').disabled = !on; $('upiChange').hidden = on;
    $('upiId').value = on ? config.upiId || '' : '';
  };

  $('upiOn').onchange = () => {
    save({ upiCheckoutEnabled: $('upiOn').checked });
    if ($('upiOn').checked && !config.upiId) say('Now set your UPI ID. Customers see no change until then.');
  };
  $('upiAuto').onchange = () => { set('upiAuto', $('upiAuto').checked ? 'on' : 'off'); draw() };
  $('upiChange').onclick = async () => {
    try {
      // No screen lock, or the web version: the owner PIN is the check.
      const method = native ? (await native.authenticateOwner()).method : 'pin';
      if (method === 'pin' && !await ownerPin()) return;
    } catch (e) { return say(e?.message || 'Not verified.') }
    editing(true); $('upiId').focus();
  };
  $('upiCancel').onclick = () => editing(false);
  $('upiSave').onclick = () => {
    const id = $('upiId').value.trim();
    if (id && !valid(id)) return say('Enter a UPI ID like name@bank.');
    editing(false);
    save({ upiId: id });
  };
  $('upiGrant').onclick = async () => {
    if (!native) return say('Notification access works only in the Android app.');
    try { await native.openNotificationAccess() } catch (e) { say(e.message) }
  };

  async function run() {
    // A short wait after new orders, so a batch arriving together is compared together.
    if (busy || document.hidden || !verifying() || Date.now() - last < 3000) return;
    busy = true;
    try {
      let used = []; try { used = JSON.parse(get('upiUsed', '[]')) } catch {}
      const result = match(getOrders(), (await native.upiPayments()).payments || [], used);
      for (const c of result.changes) {
        const o = getOrders().find(x => x.id === c.id);
        // Skips an order that was marked by hand a moment ago.
        if (!o || o.paid !== 'Pending') continue;
        if (o.upiDup && c.upiDup) continue;
        if (!await put('orders', { ...o, paid: c.paid, upiDup: c.upiDup, ...(c.upiKey ? { upiKey: c.upiKey, upiVerified: true } : {}) })) return;
        say(c.paid === 'Paid' ? `₹${o.total} from ${o.name || o.phone} verified via UPI alert.` : `Check GPay: two ₹${o.total} orders look the same.`);
      }
      if (result.used.length) set('upiUsed', JSON.stringify([...used, ...result.used].slice(-600)));
    } catch {} finally { busy = false }
  }
  setInterval(run, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { status(); run() } });
  draw();

  return {
    show(c) { config = c || {}; draw() },
    arrived() { last = Date.now() }
  };
}
