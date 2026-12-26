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
  if (orderMode(o) !== 'DELIVERY' || !at || c.lat == null) return '';
  const d = km([c.lat, c.lng], at), tier = (c.tiers || []).find(t => d <= t.km);
  if (c.maxKm && d > c.maxKm) return `${d.toFixed(1)} km: outside the ${c.maxKm} km delivery radius`;
  return tier && o.total < tier.min ? `${d.toFixed(1)} km: below the ₹${tier.min} minimum` : '';
}
window.orderMode = orderMode;

const box = document.createElement('div');
box.innerHTML = `<hr><b>Delivery distance and hostels</b>
<div class="row"><input id="dLat" inputmode="decimal" placeholder="Shop latitude" aria-label="Shop latitude"><input id="dLng" inputmode="decimal" placeholder="Shop longitude" aria-label="Shop longitude"></div>
<button type="button" class="wide" id="dHere">Use Current Location</button>
<label>Minimum order tiers, one per line: up to km = ₹<textarea id="dTiers" rows="3" style="width:100%;font:inherit"></textarea></label>
<label>Maximum radius (km)<input id="dMax" type="number" min="0" step="any"></label>
<label>Whitelisted hostels, one per line: name, latitude, longitude (location optional)<textarea id="dHostels" rows="4" style="width:100%;font:inherit"></textarea></label>
<button type="button" class="wide go" id="dSave">Save delivery settings</button>`;
$('shopSettings').append(box);
let dirty = false;
box.addEventListener('input', () => { dirty = true });
function show() {
  if (dirty) return;
  const c = read();
  $('dLat').value = c.lat ?? ''; $('dLng').value = c.lng ?? ''; $('dMax').value = c.maxKm ?? '';
  $('dTiers').value = (c.tiers || [{ km: 2, min: 150 }, { km: 5, min: 300 }]).map(t => `${t.km} = ${t.min}`).join('\n');
  $('dHostels').value = (c.hostels || []).map(h => [h.name, h.lat, h.lng].filter(v => v != null).join(', ')).join('\n');
}
show();
const say = t => { $('msg').textContent = t };
$('dHere').onclick = () => navigator.geolocation.getCurrentPosition(p => { $('dLat').value = p.coords.latitude.toFixed(6); $('dLng').value = p.coords.longitude.toFixed(6); dirty = true }, () => say('Location unavailable. Allow location access and try again.'), { enableHighAccuracy: true, timeout: 15000 });
let fb, ref;
$('dSave').onclick = async () => {
  if (!ref) return say('Not connected yet. Try again in a moment.');
  const num = v => String(v ?? '').trim() === '' || !Number.isFinite(+v) ? null : +v, lines = id => $(id).value.split('\n').map(l => l.trim()).filter(Boolean);
  const tiers = lines('dTiers').map(l => { const [k, m] = l.split('=').map(num); return { km: k, min: m } });
  if (tiers.some(t => !(t.km > 0) || !(t.min >= 0))) return say('Write each tier like: 2 = 150');
  const hostels = lines('dHostels').map(l => { const [name, a, b] = l.split(','), lat = num(a), lng = num(b); return { name: name.trim(), ...(lat != null && lng != null ? { lat, lng } : {}) } });
  const data = { lat: num($('dLat').value), lng: num($('dLng').value), maxKm: num($('dMax').value), tiers: tiers.sort((a, b) => a.km - b.km), hostels };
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
