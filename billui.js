// Settings > 80mm Bluetooth Printing: printer, receipt details and what the bill shows.
import { DEFAULTS, load, billRows, kotRows } from './receipt.js';
import './autoprint.js';
const $ = id => document.getElementById(id);
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true } catch { $('msg').textContent = 'Could not save.'; return false } };
const el = (tag, html, parent) => { const e = document.createElement(tag); e.innerHTML = html; parent?.append(e); return e };
const box = $('bt').closest('.box');
el('style', '#preview{width:min(96vw,420px);background:#fff;color:#000;border:0;padding:8px}#preview pre{font:11px/1.35 monospace;margin:0;white-space:pre}#preview img{display:block;margin:auto;max-width:50%}#logoRow{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}#logoThumb{display:block;min-width:0;max-width:50%}#logoRow button{flex:none}#preview button{width:100%}', document.head);

box.querySelector('summary').after(...box.querySelectorAll(':scope>label.switch'));
const previewBtn = el('button', 'Preview Sample Bill', box); previewBtn.type = 'button'; previewBtn.className = 'wide';
const dialog = el('dialog', '', document.body); dialog.id = 'preview';
const preview = rows => {
  dialog.innerHTML = '';
  show(rows);
};
const kotBtn = el('button', 'Preview Sample KOT', box); kotBtn.type = 'button'; kotBtn.className = 'wide';
kotBtn.onclick = () => preview(kotRows({ time: Date.now(), items: [{ n: 'Chicken 65', q: 1 }, { n: 'Chicken Fried Rice', q: 2 }], table: 'Table: T1 / Seat A', persons: '2' }, true));
previewBtn.onclick = () => preview(billRows({ time: Date.now(), total: 300, method: 'Credit', status: 'Unpaid', items: [{ n: 'Chicken 65', q: 1, p: 180 }, { n: 'Chicken Fried Rice', q: 1, p: 120 }], customer: { name: 'Sample Customer', phone: '9000000000', addr: 'Sample location' } }, true));
const show = rows => {
  for (const r of rows) {
    if (r.logo) { el('img', '', dialog).src = r.logo.url; continue }
    const line = el('pre', '', dialog);
    line.textContent = (r.mid ? '' : ' ') + r.t || ' ';
    if (r.mid) line.style.textAlign = 'center';
    if (r.bold) line.style.fontWeight = 'bold';
    if (r.size) { line.style.fontWeight = 'bold'; line.style.fontSize = r.size === 17 ? '20px' : '11px'; if (r.size === 1) line.style.lineHeight = '2' }
  }
  const close = el('button', 'Close', dialog); close.onclick = () => dialog.close();
  dialog.showModal();
};
// The auto-print switches are added after this file loads.
setTimeout(() => {
  const shop = el('label', 'Print Shop Name on Customer Bill<input type="checkbox" role="switch">', box); shop.className = 'switch';
  const shopBox = shop.querySelector('input');
  shopBox.checked = load('rcptShow', {}).billShop !== false;
  shopBox.onchange = () => save('rcptShow', { ...load('rcptShow', {}), billShop: shopBox.checked });
  const sec = el('details', '<summary>Receipt Logo &amp; Header</summary>', box); sec.className = 'nest';
  const pick = el('label', 'Upload Logo<input type="file" accept="image/*">', sec).querySelector('input');
  const thumb = el('img', '', sec); thumb.id = 'logoThumb';
  const logoRow = el('div', '', sec); logoRow.id = 'logoRow'; logoRow.append(thumb);
  const remove = el('button', 'Remove Logo', logoRow); remove.type = 'button';
  const showLogo = () => { const l = load('logo', null); logoRow.hidden = !l; if (l) thumb.src = l.url };
  remove.onclick = () => { try { localStorage.removeItem('logo') } catch {} pick.value = ''; showLogo() };
  pick.onchange = async () => {
    try {
      const img = await createImageBitmap(pick.files[0]);
      const scale = Math.min(320 / img.width, 200 / img.height), w = Math.ceil(img.width * scale / 8) * 8, h = Math.round(img.height * scale);
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      const px = g.getImageData(0, 0, w, h), bits = new Uint8Array(w / 8 * h);
      for (let i = 0; i < w * h; i++) {
        const p = i * 4, dark = px.data[p] * .3 + px.data[p + 1] * .59 + px.data[p + 2] * .11 < 150;
        if (dark) bits[i >> 3] |= 128 >> (i % 8);
        px.data[p] = px.data[p + 1] = px.data[p + 2] = dark ? 0 : 255;
      }
      g.putImageData(px, 0, 0);
      save('logo', { w, h, bits: btoa(String.fromCharCode(...bits)), url: c.toDataURL() }); showLogo();
    } catch { $('msg').textContent = 'Could not read that picture.' }
  };
  showLogo();
  for (const [key, label] of [['name', 'Restaurant Name'], ['addr', 'Address'], ['email', 'Email'], ['phone', 'Receipt Phone'], ['foot', 'Footer Text']]) {
    el('label', label, sec);
    const row = el('div', '<input maxlength="100" disabled><button type="button">Edit</button><button type="button" class="go" hidden>Confirm</button><button type="button" hidden>Cancel</button>', sec);
    row.className = 'lock';
    const [input, edit, ok, no] = row.children;
    input.setAttribute('aria-label', label);
    const reset = () => { input.value = { ...DEFAULTS, ...load('rcpt', {}) }[key]; input.disabled = true; edit.hidden = false; ok.hidden = no.hidden = true };
    edit.onclick = () => { input.disabled = false; edit.hidden = true; ok.hidden = no.hidden = false; input.focus() };
    ok.onclick = () => { save('rcpt', { ...load('rcpt', {}), [key]: input.value.trim() || DEFAULTS[key] }); reset() };
    no.onclick = reset;
    reset();
  }
  el('hr', '', sec); el('h3', 'Bill Visibility', sec);
  for (const [key, text] of [['logo', 'Print Logo'], ['contact', 'Show Address &amp; Contact'], ['customer', 'Show Customer Details (Delivery)'], ['payment', 'Show Payment Method &amp; Status'], ['token', 'Show Token Number']]) {
    const row = el('label', `${text}<input type="checkbox" role="switch">`, sec); row.className = 'switch';
    const input = row.querySelector('input');
    input.checked = load('rcptShow', {})[key] !== false;
    input.onchange = () => save('rcptShow', { ...load('rcptShow', {}), [key]: input.checked });
  }
  el('h3', 'KOT', sec);
  for (const [key, text, initial] of [['kShop', 'Show Shop Name on KOT', false], ['kNo', 'Show Invoice No. &amp; Time on KOT', true], ['kName', 'Show Customer Name on Delivery KOT', false], ['kPersons', 'Show Persons Count on Dine-In KOT', false], ['kToken', 'Show Token Number on KOT', true]]) {
    const row = el('label', `${text}<input type="checkbox" role="switch">`, sec); row.className = 'switch';
    const input = row.querySelector('input');
    input.checked = load('rcptShow', {})[key] ?? initial;
    input.onchange = () => save('rcptShow', { ...load('rcptShow', {}), [key]: input.checked });
  }
  // Live printer status: on the Printing header and inside Direct Bluetooth Print.
  const direct = $('testBt').closest('details.nest');
  const pills = [el('span', '', box.querySelector('summary')), el('div', '', direct)];
  const check = el('button', 'Check Connection', direct); check.type = 'button'; check.className = 'wide';
  let busy;
  const ping = async () => {
    if (busy) return; busy = true;
    let ok = false;
    try { const p = load('printer', null), plugin = window.Capacitor?.Plugins?.CounterNative; if (p && plugin) { await plugin.ping({ address: p.address }); ok = true } } catch {}
    for (const e of pills) { e.textContent = ok ? '🟢 Connected' : '🔴 Not Connected'; e.style.color = ok ? '#1f9d55' : '#d64545'; e.style.fontWeight = '700' }
    busy = false;
  };
  check.onclick = ping;
  const visible = () => { if (!document.hidden && !$('settings').hidden) ping() };
  document.querySelector('nav [data-tab=settings]').addEventListener('click', () => setTimeout(visible));
  $('printer').addEventListener('change', () => setTimeout(ping));
  setInterval(visible, 20000);
  ping();
  // Two taps, so the counter is not reset by accident.
  const reset = el('button', 'Reset Daily Counter', box); reset.type = 'button'; reset.className = 'wide';
  let armed;
  reset.onclick = () => {
    if (!armed) { reset.textContent = 'Tap again to restart at 0001'; armed = setTimeout(() => { armed = 0; reset.textContent = 'Reset Daily Counter' }, 4000); return }
    clearTimeout(armed); armed = 0; reset.textContent = 'Reset Daily Counter';
    save('billNos', { ...load('billNos', {}), last: 0 });
    window.billCounter?.reset();
    $('msg').textContent = 'The next new bill will be 0001.';
  };
});
