// Delivery settings (/settings/delivery), order mode labels and minimum order checks.
import { SDK } from './firebase-config.js';
const KEY = 'deliveryConfig', $ = id => document.getElementById(id);
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } };
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const coords = o => String(o.gps || '').match(/q=(-?[\d.]+),(-?[\d.]+)/)?.slice(1).map(Number);
const km = (a, b) => { const r = x => x * Math.PI / 180, h = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)) };
const hostelOf = o => (read().hostels || []).find(h => (h.name && norm(o.addr).includes(norm(h.name))));
export const isTakeaway = o => o.deliveryType === 'takeaway' || o.mode === 'takeaway' || /\b(take ?away|pick ?up|parcel)\b/i.test(o.addr || '');
export const orderMode = o => isTakeaway(o) ? 'TAKEAWAY' : hostelOf(o) ? 'HOSTEL: ' + hostelOf(o).name : o.deliveryType === 'hostel' ? 'HOSTEL: ' + String(o.addr || '').trim() : 'DELIVERY';
// A warning for the owner; straight-line distance, only when the order carries a location.
export function shortfall(o) {
  const c = read(), at = coords(o);
  if (orderMode(o) !== 'DELIVERY' || !at || c.lat == null || c.lng == null) return '';
  const d = km([c.lat, c.lng], at), tier = (c.tiers || []).find(t => d <= t.km);
  if (c.maxKm && d > c.maxKm) return `${d.toFixed(1)} km: outside the ${c.maxKm} km delivery radius`;
  return c.minOrderEnabled === true && tier && o.total < tier.min ? `${d.toFixed(1)} km: below the ₹${tier.min} minimum` : '';
}
window.orderMode = orderMode;
// Stored as a very large distance so "up to km" lookups also cover the Beyond tier.
const BEYOND = 99999;
const list = () => Object.values(read().hostels || []).map(h => typeof h === 'string' ? { name: h } : h);
export const activeHostels = () => list().filter(h => h.name && h.enabled !== false).map(h => h.name);

$('locSlot').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b>Shop Location</b><span class="badge" id="dLocState" style="white-space:nowrap"></span></div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px"><button type="button" id="dHere">Use Current Location</button><button type="button" id="dPick">Pick on Map</button></div>
<a id="dLocLink" target="_blank" rel="noopener">View on Map</a>`;
const box = document.createElement('div');
box.innerHTML = `<details class="nest sub"><summary><span>Distance-Based Minimum Order</span><span class="badge" id="bMin"></span></summary>
<label class="switch">Enable Distance-Based Minimum Order<input id="dMinOn" type="checkbox" role="switch"></label>
<small id="dMinNote"></small>
<div id="dTierBox"><div class="tier"><span>Up to</span><input id="dKm1" type="number" min="0" step="any" inputmode="decimal" class="km" aria-label="Tier 1 limit in km"><span>km</span><span aria-hidden="true">→</span><span>Min ₹</span><input id="dMin1" type="number" min="0" step="any" inputmode="decimal" class="amt" aria-label="Tier 1 minimum order in rupees"></div><div class="tier"><span>Up to</span><input id="dKm2" type="number" min="0" step="any" inputmode="decimal" class="km" aria-label="Tier 2 limit in km"><span>km</span><span aria-hidden="true">→</span><span>Min ₹</span><input id="dMin2" type="number" min="0" step="any" inputmode="decimal" class="amt" aria-label="Tier 2 minimum order in rupees"></div><div class="tier"><span class="far">Beyond <span id="dFrom3">…</span> km</span><span aria-hidden="true">→</span><span>Min ₹</span><input id="dMin3" type="number" min="0" step="any" inputmode="decimal" class="amt" aria-label="Tier 3 minimum order in rupees"></div><small id="dPreview" aria-live="polite"></small></div>
<button type="button" class="wide go" id="dSave">Save minimum order</button></details>
<details class="nest sub"><summary><span>Hostel Names</span><span class="badge" id="bHostels"></span></summary>
<button type="button" class="wide" id="dHostelEdit">Edit Hostels</button>
<small id="dHostelNote"></small>
<fieldset id="dHostelSet" disabled style="border:0;padding:0;margin:0;min-width:0"><div id="dHostels"></div><button type="button" class="wide" id="dHostelAdd">Add hostel</button></fieldset></details>`;
$('shopSettings').append(box);
document.head.insertAdjacentHTML('beforeend', `<style>
.hrow{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #b8a88266}.hrow:last-child{border-bottom:0}
.hrow .hname{flex:1;min-width:0;margin:0}.hrow .htext{display:none;flex:1;min-width:0;overflow-wrap:anywhere}
#dHostelSet:disabled .hname{display:none}#dHostelSet:disabled .htext{display:block}#dHostelSet:disabled .hon{opacity:.6}
#settings #dHostels .hx{flex:none;width:28px;height:28px;min-width:0;min-height:0;margin:0;padding:0;border-radius:50%;font-size:13px;line-height:1}
#settings #dHostels .hx[hidden]{display:none}
#dTierBox .tier{display:flex;align-items:center;gap:5px;padding:6px 0;white-space:nowrap;font-size:14px;border-bottom:1px solid #b8a88266}
#settings #dTierBox .tier input{min-width:0;min-height:0;height:34px;margin:0;padding:2px 4px;text-align:center}
#settings #dTierBox .tier .km{flex:none;width:3.6em}#settings #dTierBox .tier .amt{flex:1;width:3em}
#dTierBox .far{min-width:9.2em}
</style>`);
const dlg = document.createElement('dialog');
dlg.id = 'mapPick';
dlg.style.cssText = 'width:min(94vw,520px);background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:12px;padding:12px';
dlg.innerHTML = `<b>Pick shop location</b><br><small id="mapNote">Tap the map or drag the pin onto your shop.</small><div id="map" style="height:55vh;margin:8px 0"></div><div class="row"><button type="button" id="mapNo">Cancel</button><button type="button" class="go" id="mapOk">Save location</button></div>`;
document.body.append(dlg);
let dirty = false;
// Hostel inputs are saved by their own button, so they do not mark the other fields as edited.
box.addEventListener('input', e => { if (e.target.closest('#dTierBox')) { dirty = true; preview() } });
let editing = false, loaded = false;
function addHostel(h = {}) {
  const row = document.createElement('div');
  row.className = 'hrow';
  row.innerHTML = `<input class="hname" maxlength="80" placeholder="Hostel name" aria-label="Hostel name" ><span class="htext"></span><label class="switch"><input class="hon" type="checkbox" role="switch" aria-label="Visible to customers"></label><button type="button" class="hx" aria-label="Remove hostel" title="Remove hostel">✕</button>`;
  row.querySelector('.hname').value = h.name ?? '';
  row.querySelector('.htext').textContent = h.name ?? '';
  row.querySelector('.hon').checked = h.enabled !== false;
  row.querySelector('button').onclick = () => row.remove();
  $('dHostels').append(row);
}
function showHostels() {
  $('dHostels').replaceChildren();
  list().forEach(addHostel);
}
function lockHostels(locked) {
  editing = !locked;
  $('dHostelSet').disabled = locked;
  $('dHostelEdit').textContent = locked ? 'Edit Hostels' : 'Save & Lock';
  $('dHostelEdit').classList.toggle('go', !locked);
  for (const b of $('dHostels').querySelectorAll('button')) b.hidden = locked;
  $('dHostelAdd').hidden = locked;
  $('dHostelNote').textContent = locked ? 'Locked. Tap Edit Hostels to make changes.' : 'Unlocked. Changes are saved only when you tap Save & Lock.';
}
const num = v => String(v ?? '').trim() === '' || !Number.isFinite(+v) ? null : +v;
function preview() {
  const [a, b] = ['dKm1', 'dKm2'].map(i => $(i).value || '…');
  const [x, y, z] = ['dMin1', 'dMin2', 'dMin3'].map(i => $(i).value || '…');
  $('dFrom3').textContent = b;
  $('dPreview').textContent = `Up to ${a} km: ₹${x} • ${a}–${b} km: ₹${y} • Beyond ${b} km: ₹${z}`;
}
function paintMin() {
  const on = $('dMinOn').checked, c = read();
  $('dTierBox').style.opacity = on ? '' : '.45';
  $('dMinNote').textContent = on ? 'On: home delivery orders must reach the amount for their distance.' : 'Off: no minimum order. Your tiers are kept.';
  $('bMin').textContent = !on ? 'Off' : c.lat != null && c.tiers?.length ? 'On' : 'Needs setup';
}
function show() {
  const c = read(), set = c.lat != null && c.lng != null;
  paintLists(c, set);
  if (dirty) return;
  const t = [...(c.tiers || [])].sort((a, b) => a.km - b.km);
  const beyond = t.length && t.at(-1).km >= BEYOND ? t.pop() : t[2];
  [1, 2].forEach(i => { $('dKm' + i).value = t[i - 1]?.km ?? ''; $('dMin' + i).value = t[i - 1]?.min ?? '' });
  $('dMin3').value = beyond?.min ?? '';
  preview();
}
function paintLists(c, set) {
  $('dMinOn').checked = c.minOrderEnabled === true; paintMin();
  if (!editing) { showHostels(); lockHostels(true) }
  $('bHostels').textContent = `${activeHostels().length} active`;
  $('dLocState').textContent = set ? '✅ Set' : '⚠️ Not Set';
  $('dLocLink').hidden = !set;
  if (set) $('dLocLink').href = `https://www.google.com/maps?q=${c.lat},${c.lng}`;
  dispatchEvent(new Event('hostels'));
}
lockHostels(true);
show();
const say = t => { $('msg').textContent = t };
let fb, ref;
async function saveLocation(lat, lng) {
  if (!ref) return say('Not connected yet. Try again in a moment.');
  const at = { lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
  try {
    await fb.update(ref, at);
    localStorage.setItem(KEY, JSON.stringify({ ...read(), ...at }));
    show(); say('Shop location saved.');
  } catch { say('Location not saved. Check the connection and database rules.') }
}
$('dHere').onclick = () => { say('Getting location…'); navigator.geolocation.getCurrentPosition(p => saveLocation(p.coords.latitude, p.coords.longitude), () => say('Location unavailable. Allow location access and try again.'), { enableHighAccuracy: true, timeout: 15000 }) };
// Leaflet is downloaded only when the map is first opened.
const LEAF = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet';
let leaf, map, pin, spot;
const loadLeaflet = () => leaf ||= new Promise((ok, no) => {
  document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="${LEAF}.min.css">`);
  const s = document.createElement('script');
  s.src = `${LEAF}.min.js`; s.onload = ok;
  s.onerror = () => { leaf = null; s.remove(); no() };
  document.head.append(s);
});
function place(at) {
  spot = at; $('mapOk').disabled = false;
  if (pin) return pin.setLatLng(at);
  pin = L.marker(at, { draggable: true, icon: L.divIcon({ className: '', html: '<div style="font-size:32px;line-height:32px">📍</div>', iconSize: [32, 32], iconAnchor: [16, 31] }) }).addTo(map);
  pin.on('dragend', () => { spot = pin.getLatLng() });
}
$('dPick').onclick = async () => {
  try { await loadLeaflet() } catch { return say('Map could not load. Check the internet connection.') }
  const c = read(), set = c.lat != null && c.lng != null;
  dlg.showModal();
  spot = null; $('mapOk').disabled = true;
  if (!map) {
    map = L.map('map');
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(map);
    map.on('click', e => place(e.latlng));
  }
  pin?.remove(); pin = null;
  map.invalidateSize();
  map.setView(set ? [c.lat, c.lng] : [20.59, 78.96], set ? 17 : 5);
  if (set) place(L.latLng(c.lat, c.lng));
  else navigator.geolocation.getCurrentPosition(p => { if (!spot) map.setView([p.coords.latitude, p.coords.longitude], 17) }, () => {});
};
$('mapNo').onclick = () => dlg.close();
$('mapOk').onclick = () => { if (!spot) return; const at = spot.wrap(); dlg.close(); saveLocation(at.lat, at.lng) };
// The switch saves on its own and leaves the saved tiers untouched.
$('dMinOn').onchange = async () => {
  const on = $('dMinOn').checked;
  paintMin();
  const undo = t => { $('dMinOn').checked = !on; paintMin(); say(t) };
  if (!ref) return undo('Not connected yet. Try again in a moment.');
  try {
    await fb.update(ref, { minOrderEnabled: on });
    const c = read();
    say(!on ? 'Minimum order turned off.' : c.tiers?.length && c.lat != null && c.lng != null ? 'Minimum order turned on.' : 'Turned on. Set the shop location and save the tiers.');
  } catch { undo('Not saved. Publish the new database rules.') }
};
$('dHostelAdd').onclick = () => addHostel();
$('dHostelEdit').onclick = async () => {
  if (!editing) {
    // Editing before the saved list arrives could overwrite it with an old copy.
    if (!loaded) return say('Hostel list not loaded yet. Try again in a moment.');
    showHostels();
    return lockHostels(false);
  }
  const hostels = [];
  for (const row of $('dHostels').children) {
    const name = row.querySelector('.hname').value.trim();
    if (!name) return say('Enter a name for every hostel, or remove the row.');
    hostels.push({ name, enabled: row.querySelector('.hon').checked });
  }
  $('dHostelEdit').disabled = $('dHostelSet').disabled = true;
  say('Saving hostels…');
  const before = activeHostels();
  try {
    await fb.update(ref, { hostels });
    localStorage.setItem(KEY, JSON.stringify({ ...read(), hostels }));
    lockHostels(true); show();
    const now = activeHostels();
    dispatchEvent(new CustomEvent('hostels-off', { detail: before.filter(n => !now.includes(n)) }));
    say('Hostels saved and locked.');
  } catch {
    $('dHostelSet').disabled = false;
    say('Hostels not saved. Check the connection and database rules.');
  }
  $('dHostelEdit').disabled = false;
};
$('dSave').onclick = async () => {
  if (!ref) return say('Not connected yet. Try again in a moment.');
  const [a, b, x, y, z] = ['dKm1', 'dKm2', 'dMin1', 'dMin2', 'dMin3'].map(i => num($(i).value));
  if ([a, b, x, y, z].includes(null) || Math.min(x, y, z) < 0) return say('Fill in both distances and all three amounts.');
  if (!(a > 0 && b > a && b < BEYOND)) return say('Tier 1 distance must be above 0, and Tier 2 must be larger than Tier 1.');
  const data = { tiers: [{ km: a, min: x }, { km: b, min: y }, { km: BEYOND, min: z }], maxKm: null, minOrderEnabled: $('dMinOn').checked };
  try {
    await fb.update(ref, data);
    localStorage.setItem(KEY, JSON.stringify({ ...read(), ...data }));
    dirty = false; show(); say('Minimum order saved.');
  } catch { say('Not saved. Check the connection and database rules.') }
};
// Waits for cloud.js to start Firebase.
(async function connect() {
  try {
    fb = await import(`${SDK}firebase-database.js`);
    ref = fb.ref(fb.getDatabase(), 'settings/delivery');
    fb.onValue(ref, s => { loaded = true; if (s.exists()) { localStorage.setItem(KEY, JSON.stringify(s.val())); show() } });
  } catch { ref = null; setTimeout(connect, 3000) }
})();
