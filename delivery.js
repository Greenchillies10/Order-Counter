// Delivery settings (/settings/delivery), order mode labels and minimum order checks.
import { SDK } from './firebase-config.js';
const KEY = 'deliveryConfig', $ = id => document.getElementById(id);
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } };
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const coords = o => String(o.gps || '').match(/q=(-?[\d.]+),(-?[\d.]+)/)?.slice(1).map(Number);
const km = (a, b) => { const r = x => x * Math.PI / 180, h = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)) };
const hostelOf = o => (read().hostels || []).find(h => (h.name && norm(o.addr).includes(norm(h.name))) || (h.lat != null && coords(o) && km(coords(o), [h.lat, h.lng]) <= .1));
export const isTakeaway = o => o.mode === 'takeaway' || /\b(take ?away|pick ?up|parcel)\b/i.test(o.addr || '');
export const orderMode = o => isTakeaway(o) ? 'TAKEAWAY' : hostelOf(o) ? 'HOSTEL: ' + hostelOf(o).name : 'DELIVERY';
// A warning for the owner; straight-line distance, only when the order carries a location.
export function shortfall(o) {
  const c = read(), at = coords(o);
  if (orderMode(o) !== 'DELIVERY' || !at || c.lat == null || c.lng == null) return '';
  const d = km([c.lat, c.lng], at), tier = (c.tiers || []).find(t => d <= t.km);
  if (c.maxKm && d > c.maxKm) return `${d.toFixed(1)} km: outside the ${c.maxKm} km delivery radius`;
  return c.minOrderEnabled === true && tier && o.total < tier.min ? `${d.toFixed(1)} km: below the ₹${tier.min} minimum` : '';
}
window.orderMode = orderMode;

const box = document.createElement('div');
box.innerHTML = `<hr><b>Delivery distance and hostels</b>
<div class="row"><input id="dLat" inputmode="decimal" placeholder="Shop latitude" aria-label="Shop latitude"><input id="dLng" inputmode="decimal" placeholder="Shop longitude" aria-label="Shop longitude"></div>
<button type="button" class="wide" id="dHere">Use Current Location</button>
<div style="border:2px solid var(--leaf);border-radius:10px;padding:10px;margin:10px 0">
<label class="switch">Enable Distance-Based Minimum Order<input id="dMinOn" type="checkbox" role="switch"></label>
<small id="dMinNote"></small>
<div id="dTierBox"><div id="dTiers"></div><button type="button" class="wide" id="dAdd">Add tier</button></div>
</div>
<label>Maximum radius (km)<input id="dMax" type="number" min="0" step="any"></label>
<label>Whitelisted hostels, one per line: name, latitude, longitude (location optional)<textarea id="dHostels" rows="4" style="width:100%;font:inherit"></textarea></label>
<button type="button" class="wide go" id="dSave">Save delivery settings</button>`;
$('shopSettings').append(box);
let dirty = false;
box.addEventListener('input', e => { if (e.target.id !== 'dMinOn') dirty = true });
function paintMin() {
  const on = $('dMinOn').checked;
  $('dTierBox').style.opacity = on ? '' : '.45';
  $('dMinNote').textContent = on ? 'On: home delivery orders must reach the amount for their distance.' : 'Off: no minimum order. Your tiers are kept.';
}
function addTier(t = {}) {
  const row = document.createElement('div');
  row.className = 'dtier';
  row.style.cssText = 'display:flex;gap:8px;align-items:end;margin:8px 0';
  row.innerHTML = `<label style="flex:1;min-width:0">Distance up to (km)<input class="tkm" type="number" min="0" step="any" inputmode="decimal" style="width:100%;margin:0"></label><label style="flex:1;min-width:0">Minimum amount (₹)<input class="tmin" type="number" min="0" step="any" inputmode="decimal" style="width:100%;margin:0"></label><button type="button">Remove</button>`;
  row.querySelector('.tkm').value = t.km ?? '';
  row.querySelector('.tmin').value = t.min ?? '';
  row.querySelector('button').onclick = () => { row.remove(); dirty = true };
  $('dTiers').append(row);
}
function show() {
  const c = read();
  $('dMinOn').checked = c.minOrderEnabled === true; paintMin();
  if (dirty) return;
  $('dLat').value = c.lat ?? ''; $('dLng').value = c.lng ?? ''; $('dMax').value = c.maxKm ?? '';
  $('dTiers').replaceChildren();
  (c.tiers || (c.lat == null ? [{ km: 2, min: 150 }, { km: 5, min: 300 }] : [])).forEach(addTier);
  $('dHostels').value = (c.hostels || []).map(h => [h.name, h.lat, h.lng].filter(v => v != null).join(', ')).join('\n');
}
show();
const say = t => { $('msg').textContent = t };
$('dHere').onclick = () => navigator.geolocation.getCurrentPosition(p => { $('dLat').value = p.coords.latitude.toFixed(6); $('dLng').value = p.coords.longitude.toFixed(6); dirty = true }, () => say('Location unavailable. Allow location access and try again.'), { enableHighAccuracy: true, timeout: 15000 });
let fb, ref;
$('dAdd').onclick = () => { addTier(); dirty = true };
// The switch saves on its own and leaves the saved tiers untouched.
$('dMinOn').onchange = async () => {
  const on = $('dMinOn').checked;
  paintMin();
  const undo = t => { $('dMinOn').checked = !on; paintMin(); say(t) };
  if (!ref) return undo('Not connected yet. Try again in a moment.');
  try {
    await fb.update(ref, { minOrderEnabled: on });
    const c = read();
    say(!on ? 'Minimum order turned off.' : c.tiers?.length && c.lat != null && c.lng != null ? 'Minimum order turned on.' : 'Turned on. Set the shop location and tiers, then Save delivery settings.');
  } catch { undo('Not saved. Publish the new database rules.') }
};
$('dSave').onclick = async () => {
  if (!ref) return say('Not connected yet. Try again in a moment.');
  const num = v => String(v ?? '').trim() === '' || !Number.isFinite(+v) ? null : +v, lines = id => $(id).value.split('\n').map(l => l.trim()).filter(Boolean);
  const tiers = [...$('dTiers').children].map(r => ({ km: num(r.querySelector('.tkm').value), min: num(r.querySelector('.tmin').value) }));
  if (tiers.some(t => !(t.km > 0) || t.min === null || t.min < 0)) return say('Fill in a distance above 0 and an amount for every tier, or remove the row.');
  const hostels = lines('dHostels').map(l => { const [name, a, b] = l.split(','), lat = num(a), lng = num(b); return { name: name.trim(), ...(lat != null && lng != null ? { lat, lng } : {}) } });
  const data = { lat: num($('dLat').value), lng: num($('dLng').value), maxKm: num($('dMax').value), tiers: tiers.sort((a, b) => a.km - b.km), hostels, minOrderEnabled: $('dMinOn').checked };
  try { await fb.set(ref, data); dirty = false; say('Delivery settings saved.') } catch { say('Not saved. Publish the new database rules.') }
};
// Waits for cloud.js to start Firebase.
(async function connect() {
  try {
    fb = await import(`${SDK}firebase-database.js`);
    ref = fb.ref(fb.getDatabase(), 'settings/delivery');
    fb.onValue(ref, s => { if (s.exists()) { localStorage.setItem(KEY, JSON.stringify(s.val())); show() } });
  } catch { ref = null; setTimeout(connect, 3000) }
})();
