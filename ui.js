import { orderMode, shortfall, isTakeaway } from './delivery.js';
// Phone layout for the tab bar, Online Orders and Dine-In. It rearranges the buttons the app already draws.
import { TABLES, joinedOf, billName, takenBy, freeSeats } from './seats.js';
import { hasUnpriced } from './price.js';
import { allLines } from './sync.js';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const rs = n => '₹' + Number(n).toLocaleString('en-IN');
const orders = () => { try { return JSON.parse(localStorage.getItem('orders')) || [] } catch { return [] } };
const el = (tag, cls, html = '') => Object.assign(document.createElement(tag), { className: cls, innerHTML: html });
const set = (select, value) => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })) };
const tap = (cls, text, run) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = e => run(b, e); return b };
const statusOf = o => ['Preparing', 'Out for Delivery', 'Delivered', 'Cancelled'].includes(o.status) ? o.status : 'New Order';

// Minutes since the order, amber from 20 and red from 35.
const age = ts => {
  const m = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  return { text: m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ${m % 60}m ago`, level: m >= 35 ? ' late' : m >= 20 ? ' warn' : '' };
};
const timer = ts => { const a = age(ts); return `<span class="age${a.level}" data-ts="${Number(ts)}">${a.text}</span>` };
// Online cards: the time badge stays muted, warming from 20 minutes and again from 35.
const ago = ts => { const a = age(ts); return { text: a.text, cls: 'ago' + a.level } };
const clock = ts => new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/[ap]m/i, x => x.toUpperCase());
setInterval(() => document.querySelectorAll('.ago[data-ts]').forEach(e => { const a = ago(Number(e.dataset.ts)); e.textContent = a.text; e.className = a.cls }), 15000);
// Line 3 of a card: how the order goes out and where, written once.
const place = (o, mode) => {
  let at = String(o.addr || '').trim();
  at = at.replace(/^((hostel|home)(\s+delivery)?\s*([:·]|\s[-–])\s*)+/i, '');
  if (mode.startsWith('HOSTEL')) return at || mode.slice(8);
  if (mode === 'TAKEAWAY') return /^(take ?away|pick ?up|parcel)( order)?$/i.test(at) || !at ? 'Takeaway' : `Takeaway · ${at}`;
  return at || 'Home delivery';
};
const mapUrl = v => {
  const s = String(v || '').trim(), c = s.match(/(?:q=|geo:)(-?[\d.]+),\s*(-?[\d.]+)/);
  return c ? `https://google.com/maps?q=${c[1]},${c[2]}` : 'https://' + s.replace(/^(https?:)?\/\//i, '');
};
const stored = key => { try { return localStorage.getItem(key) } catch { return null } };
const config = () => { try { return JSON.parse(stored('shopConfig')) || {} } catch { return {} } };
// Customer add-ons not yet opened on this phone.
const addedAt = o => Math.max(0, ...(o.extras || []).filter(x => x.add && x.items.length).map(x => x.got || x.ts));
const seenAddons = () => { try { return JSON.parse(localStorage.getItem('seenAddons')) || {} } catch { return {} } };
const unseen = o => !['Delivered', 'Cancelled'].includes(o.status) && addedAt(o) > (seenAddons()[o.id] || 0);
const markSeen = o => {
  const all = { ...seenAddons(), [o.id]: addedAt(o) };
  try { localStorage.setItem('seenAddons', JSON.stringify(Object.fromEntries(Object.entries(all).slice(-300)))) } catch {}
};
window.unseenAddon = unseen;
setInterval(() => document.querySelectorAll('.age[data-ts]').forEach(e => { const a = age(Number(e.dataset.ts)); e.textContent = a.text; e.className = 'age' + a.level }), 15000);

function start() {
  document.head.append(el('style', '', `
h1{display:none}
main{padding-bottom:84px}
nav{position:fixed;left:0;right:0;bottom:0;z-index:5;margin:0;display:grid!important;grid-template-columns:repeat(6,1fr)!important;gap:0;background:var(--card);border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom,0px)}
nav button{display:flex;flex-direction:column;align-items:center;gap:2px;border:0;border-radius:0;padding:6px 0;font-size:.7rem;min-height:52px}
nav svg,.act svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#call{bottom:calc(70px + env(safe-area-inset-bottom,0px))}
#pills{display:flex;flex-wrap:nowrap;overflow-x:auto;gap:8px;justify-content:flex-start;padding:10px 12px;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain;scrollbar-width:none}#pills::-webkit-scrollbar{display:none}#pills button{flex-shrink:0;white-space:nowrap}#pills b{margin-left:5px;opacity:.7}
#orders .box:not(.ticket){padding:8px}
.ticket{padding:10px}.top{display:flex;justify-content:space-between;gap:8px}.top>div{min-width:0;overflow-wrap:anywhere}
.act{display:flex;gap:6px;margin:6px 0}.act>*{flex:1;display:flex;align-items:center;justify-content:center;gap:5px;min-width:0;padding:6px}
a.call{border:1px solid var(--line);border-radius:6px;min-height:44px;color:inherit;text-decoration:none;font-weight:600}
details.more{position:relative;flex:none}details.more summary{list-style:none;cursor:pointer;min-width:44px;min-height:44px;display:grid;place-items:center;font-size:1.4rem}
details.more>div{position:absolute;right:0;z-index:3;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:6px;width:180px;display:grid;gap:6px;box-shadow:0 4px 18px #0004}
.pay{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}.pay b{font-size:1.35rem}
.chip{border-radius:22px;padding:4px 12px}.due{background:#ffe08a;color:#17261c}.done{background:var(--leaf);color:var(--on)}
.gone{display:none!important}
#dine .view{display:flex;gap:6px;margin-bottom:8px}#dine .view button{border-radius:22px;padding:6px 14px;font-size:.9rem}#dine .view .on{background:var(--leaf);color:var(--on);border-color:var(--leaf)}
.age{display:inline-block;border:1px solid var(--line);border-radius:20px;padding:0 8px;font-size:.8rem;font-weight:600;white-space:nowrap}.age.warn{background:#ffb300;border-color:#ffb300;color:#17261c}.age.late{background:#b3372b;border-color:#b3372b;color:#fff}
#tables{display:none}#grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.tile{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:7px 9px;min-height:86px;display:flex;flex-direction:column;justify-content:space-between;text-align:left}
.tile.busy{border:2px solid var(--gold);background:color-mix(in srgb,var(--gold) 14%,var(--card))}.tile div{display:flex;justify-content:space-between;align-items:center;gap:4px}
.tile button{min-height:36px;padding:2px 10px}.tile .open{all:unset;cursor:pointer;display:block;flex:1}.tile .open{display:flex;flex-direction:column;flex:1 0 auto;gap:6px}.tile .open>div{flex-wrap:wrap}.tile .open .age{margin-bottom:8px}.tile>button:not(.open){flex:none}
.k{border-radius:20px;padding:0 8px;font-size:.8rem;font-weight:600;color:#fff;background:#2f6fb3}.k.Served{background:#14603a}
#sheet{position:fixed;inset:0;z-index:10;background:#0008;display:flex;align-items:flex-end}
#sheet>div{background:var(--card);width:100%;max-width:600px;margin:auto auto 0;max-height:88%;overflow:auto;border-radius:14px 14px 0 0;padding:8px 8px calc(8px + env(safe-area-inset-bottom,0px))}
#sheet .box{border:0;margin:0;padding:6px}
nav{position:fixed!important;bottom:0;left:0;right:0;top:auto;z-index:40!important;margin:0!important}main{padding-bottom:calc(84px + env(safe-area-inset-bottom,0px))!important}#sheet{z-index:50!important}#call{z-index:41}#sheet>div{padding-top:0!important}#discard{width:min(92vw,400px);background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:12px;padding:16px}#discard::backdrop{background:#0008}#sheet .wide{width:100%;margin-inline:0}#sheet .pay{display:grid;grid-template-columns:1fr 1fr;gap:10px;width:100%}#sheet .pay>button{width:100%;margin:0;min-width:0}#sheet .stick{position:sticky;top:0;z-index:10;background:var(--card);padding:8px 0 6px;border-bottom:1px solid var(--line)}
#orders .ticket{padding:12px;border:1px solid var(--line);border-left:3px solid var(--stripe,var(--line));border-radius:10px;margin-bottom:10px}
#orders .ticket[data-state="New Order"]{--stripe:#9A7B3E}#orders .ticket[data-state="Preparing"]{--stripe:#5B6E8C}#orders .ticket[data-state="Out for Delivery"]{--stripe:#1C3B2B}#orders .ticket[data-state="Delivered"]{--stripe:#A9B3A4}#orders .ticket[data-state="Cancelled"]{--stripe:#A8736B}
:root[data-app=premium] #orders .ticket{background:#FFFFFF;border-color:#D8CCB4;border-left-color:var(--stripe,#D8CCB4)}
:root[data-app=premium] #orders .ticket.isnew{background:#FAF6EE;border-color:#9A7B3E;border-left-color:#9A7B3E}
.ticket .act{margin:10px 0}.ticket .act.contact>a{min-height:40px;font-size:1.15rem;padding:4px}.ticket .act.tools>button{min-height:36px;padding:4px 6px;font-size:.85rem}
.prep{display:flex;align-items:center;gap:6px;margin:10px 0}.prep span{flex:1;min-width:0;font-size:.9rem;font-weight:600}.prep button{min-height:36px;padding:2px 12px;font-size:.85rem}
.ticket .payline{margin:12px 0}.ticket>.go.wide{margin:0}
#orders .chip.due{background:#F5EFE2;color:#6f5626;border-color:#9A7B3E}
#queue{padding:6px 12px;margin-bottom:8px}#queue summary{display:flex;align-items:center;gap:8px;cursor:pointer;min-height:32px;align-content:center;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#queue summary span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}#queue summary button{flex:none;min-height:32px;padding:2px 8px;font-size:.8rem}#queue[open] summary,#queue[open] summary span{white-space:normal}
:root[data-app=premium] #queue{background:#FAF6EE;border-color:#D8CCB4}
#orders .ticket.shut{padding:10px 12px}.ticket.shut>:not(.fold){display:none!important}
.fold{display:grid;gap:3px;width:100%;text-align:left;border:0;background:none;padding:0;font-weight:400}.fold>span{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px 8px;min-width:0}.fold b{min-width:0;overflow-wrap:anywhere}.fold>.who{justify-content:flex-start;gap:4px 12px}.fold>.where{font-weight:700;justify-content:flex-start;overflow-wrap:anywhere}.fold .when{font-weight:700;display:flex;align-items:center;gap:8px}
.sortrow{display:flex;align-items:center;gap:8px;font-weight:700;margin-bottom:8px;white-space:nowrap}.sortrow select{margin:0;min-width:0}
.addon{display:block}.aline{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0}
#orders .ticket.flash{border:3px solid #22a55a;animation:flash 1s ease-in-out 4}@keyframes flash{0%,100%{box-shadow:0 0 0 0 #22a55a00}50%{box-shadow:0 0 0 7px #22a55a80}}
html.order-pop{overflow:hidden}
#orders .ticket.pop{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:45;width:92%;max-width:420px;max-height:78vh;margin:0;overflow-y:auto;overscroll-behavior:contain;opacity:1;border:1px solid #c5b896;border-radius:18px;box-shadow:0 18px 48px rgba(10,20,14,.35);padding:0 14px 14px}
.popveil{position:fixed;inset:0;z-index:44;background:rgba(18,30,24,.45);touch-action:none}
:root[data-app=premium] #orders .ticket.pop.pop{background:#faf8f2!important}
:root:not([data-app=premium]) #orders .ticket.pop{background:var(--card)}
.pop>.fold{display:none}
.popbar{position:sticky;top:0;z-index:4;display:flex;align-items:center;gap:8px;background:inherit;padding:10px 0 8px;margin-bottom:8px;border-bottom:1px solid var(--line)}.popbar h2{flex:1;min-width:0;margin:0;font-size:1.1rem}.popbar button{flex:none;min-height:44px}
.pop>.pophead{margin-bottom:8px;overflow-wrap:anywhere}.pophead>div{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px}
#orders .fold>span:first-child>b{font-weight:700}#orders .fold>.who>b,#orders .fold>.foot>b{font-weight:500}#orders .fold>.who .ph{font-weight:400;color:var(--mute)}
#orders .fold>.where{font-weight:400;font-size:.9rem;color:var(--mute)}
:is(.fold,.popbar) .state,:is(.age,.ago){display:inline-block;border:1px solid transparent;border-radius:20px;padding:0 8px;font-size:.8rem;font-weight:600;color:#fff;background:#46546b;white-space:nowrap}:is(.fold,.popbar) .state.s0{background:#14603a}:is(.fold,.popbar) .state.s1{background:#2f6fb3}:is(.fold,.popbar) .state.s2{background:#9a5b00}:is(.fold,.popbar) .state.s3{background:#b3372b}:is(.fold,.popbar) .state.s4{background:#6b3fa0}:is(.fold,.popbar) .state.s5{background:#3f4a44}:is(.fold,.popbar) .state.add{background:#7a4b84}:is(.age,.ago).warn{background:#ffb300;color:#17261c}:is(.age,.ago).late{background:#b3372b;color:#fff}
#orders .fold .state:not(.add),#orders .fold .ago{font-weight:600}
#orders .fold>.foot{border-top:1px solid #c5b89680;margin-top:5px;padding-top:8px}#orders .fold .when{font-weight:400}#orders .fold>.foot>b{font-weight:800;font-size:1.1rem;color:var(--leaf)}
:root[data-app=premium] #orders .fold>.where{color:#6b7058}:root[data-app=premium] #orders .fold>.foot>b{color:#1b3b2b}
html.order-pop #online{z-index:46}html.order-pop #call{z-index:47;bottom:calc(10px + env(safe-area-inset-bottom,0px))}html.order-pop #toast{bottom:calc(10px + env(safe-area-inset-bottom,0px))}`));
  // Shared fixed-size popup, dine-in summary cards and table code chips.
  document.head.append(el('style', '', `
#orders .ticket.pop,#sheet>div{box-sizing:border-box;width:92%;max-width:420px;height:76vh;max-height:580px;display:flex;flex-direction:column;overflow:hidden;border-radius:18px}
#orders .ticket.pop{padding:0}#sheet{align-items:center;justify-content:center;background:rgba(18,30,24,.45)}
#sheet>div{margin:0;padding:0!important}#sheet>div>.box.occupied{display:flex;flex-direction:column;flex:1;min-height:0;margin:0!important;padding:0!important;border:0!important}
.phead{flex-shrink:0;position:relative;z-index:3;padding:0 14px 8px;border-bottom:1px solid var(--line)}.phead .popbar{position:static}.phead>.head{display:flex;align-items:center;gap:8px;padding-top:10px}.phead>.head h2{flex:1;min-width:0;margin:0;font-size:1.1rem}
.phead>label{display:inline-block;margin:4px 0 0}.phead>label select{width:auto;min-height:36px;margin:0;padding:2px 8px}
.pmid{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:6px 14px}
.pfoot{flex-shrink:0;padding:8px 14px 12px;border-top:1px solid var(--line)}.pfoot .tools{display:flex;gap:6px;margin:0}.pfoot .tools button{flex:1;width:auto;min-width:0;min-height:40px;margin:0;border-radius:22px}
.pfoot .payline{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;margin:8px 0}.pfoot .payline>b{font-size:1.25rem;font-weight:800}.pfoot .payline button,.pfoot .payline .chip{width:auto;min-height:40px;margin:0 0 0 4px;border-radius:22px;padding:0 14px}.pfoot .payline span.chip{display:inline-flex;align-items:center}
.pfoot>.go{width:100%;min-height:48px;margin:0}
#grid .tile.busy{grid-column:1/-1;position:relative}.tile.busy .r1{justify-content:flex-start;gap:8px;min-height:36px;padding-right:78px}.tile.busy .r2>span{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.tile.busy .r2 small{opacity:.7}.tile.busy .open .age{margin:0}.tile.busy .r2>b{font-size:1.2rem;font-weight:800;color:#1b3b2b;margin-left:auto}:root:not([data-app=premium]) .tile.busy .r2>b{color:var(--leaf)}
#grid .tile.busy>button:not(.open){position:absolute;top:7px;right:8px;width:auto;min-height:32px;margin:0;padding:0 12px;border-radius:20px;font-size:.8rem}
#tableCodes .codes{display:flex;flex-wrap:nowrap;overflow-x:auto;gap:8px;margin-top:6px;-webkit-overflow-scrolling:touch;scrollbar-width:none}#tableCodes .codes::-webkit-scrollbar{display:none}#tableCodes .codes button{flex:0 0 auto;white-space:nowrap;width:auto;min-height:36px;margin:0;padding:0 12px;border-radius:20px;font-weight:400}#tableCodes .codes strong{font-weight:700}#tableCodes .codes button.busy{background:#f3e3b5;border-color:#b8943f;color:#1b3b2b}
#sheet .pfoot .payline{display:flex;flex-wrap:nowrap;align-items:center;justify-content:space-between;gap:6px}#sheet .pfoot .payline>b{min-width:0;white-space:nowrap}#sheet .pfoot .payline>span{display:flex;flex-wrap:nowrap;flex:none;gap:6px;margin-left:auto}#sheet .pfoot .payline>span>*{width:auto;margin:0;padding:6px 12px;font-size:13px;white-space:nowrap}`));
  // Splits a popup into a pinned header, a scrolling dish list and a pinned footer.
  const sections = (card, head, foot) => {
    const h = el('div', 'phead'), m = el('div', 'pmid'), f = el('div', 'pfoot');
    h.append(...head.filter(Boolean)); f.append(...foot.filter(Boolean));
    m.append(...[...card.children].filter(n => !n.matches('.fold,.quick')));
    card.append(h, m, f);
  };
  let flashId = null;

  // One-tap footer button on each Online card, and the payment sheet behind its Unpaid pill.
  document.head.append(el('style', '', '#orders .ticket.shut>.quick{display:block!important;width:100%;min-height:40px;margin:8px 0 0;padding:6px 10px}#orders .ticket.pop>.quick{display:none}#orders .fold .pm.unpaid{position:relative;cursor:pointer}#orders .fold .pm.unpaid::after{content:"";position:absolute;inset:-10px -8px}#paySheet{width:min(92vw,400px);background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:12px;padding:16px}#paySheet::backdrop{background:#0008}#paySheet h2{margin:0 0 10px}#paySheet>:is(button,a){display:flex;align-items:center;justify-content:center;width:100%;min-height:44px;margin:8px 0 0}#paySheet small{display:block;margin-top:8px}'));
  const paySheet = el('dialog', '');
  paySheet.id = 'paySheet';
  paySheet.onclick = e => { e.stopPropagation(); if (e.target === paySheet) paySheet.close() };
  document.body.append(paySheet);
  // The card may be redrawn under a second tap, so the same order ignores taps for a moment.
  const justTapped = new Set();
  const quick = (id, patch, printKot) => {
    if (justTapped.has(id)) return;
    justTapped.add(id); setTimeout(() => justTapped.delete(id), 900);
    window.quickOrder(id, patch, printKot);
  };
  // Accept & KOT: no second copy when Auto-Print, or the KOT button, has already covered the order.
  const list = key => { try { return JSON.parse(localStorage.getItem(key)) || [] } catch { return [] } };
  document.addEventListener('click', e => {
    const id = e.target.closest('#list [data-act=printKot]')?.dataset.id;
    if (id) try { localStorage.setItem('kotManual', JSON.stringify([...list('kotManual'), id].slice(-200))) } catch {}
  }, true);
  const kotDone = async o => {
    if (list('kotManual').includes(o.id)) return true;
    // Orders typed in at the counter are never auto-printed.
    if (!o.online) return false;
    if (list('kotAuto').includes(o.id)) return true;
    // With call confirmation on, an order confirmed on the other phone is not auto-printed, so proof is needed.
    const auto = window.Capacitor?.isNativePlatform?.() && stored('autoKot') === 'on' && stored('autoKotNew') !== 'off';
    if (auto && !config().callConfirm) return true;
    return !!await window.billCounter?.kotPrinted?.(o.id);
  };
  const accepting = new Set();
  const accept = async (o, patch) => {
    if (accepting.has(o.id)) return;
    accepting.add(o.id);
    const done = await kotDone(o);
    accepting.delete(o.id);
    quick(o.id, patch, !done);
    if (done) setTimeout(() => { $('msg').textContent = 'Preparing. KOT already printed, so no second copy. Tap KOT to reprint.' }, 300);
  };
  const billText = (o, number) => {
    const upi = config().upiId;
    return ['Green Chillies', `Order ${number}`, '', ...allLines(o).map(i => `${i.q} × ${i.n} - ${rs(i.p * i.q)}`), '', `Total: ${rs(o.total)}`, ...(upi ? [`Pay by UPI: ${upi}`] : [])].join('\n');
  };
  function openPay(o, number) {
    if (hasUnpriced(o)) return window.quickOrder(o.id, { paid: 'Paid' });
    const phone = String(o.phone).replace(/\D/g, '').slice(-10);
    const pick = method => () => { paySheet.close(); quick(o.id, { paid: 'Paid', method }) };
    paySheet.innerHTML = `<h2>${esc(number)} · ${rs(o.total)}</h2>`;
    paySheet.append(tap('go', 'Mark Cash Paid', pick('Cash')), tap('go', 'Mark UPI Paid', pick('UPI')));
    if (phone.length === 10) {
      const send = el('a', 'call', 'Send Bill &amp; UPI on WhatsApp');
      send.href = `https://wa.me/91${phone}?text=${encodeURIComponent(billText(o, number))}`;
      send.target = '_blank'; send.rel = 'noopener';
      send.addEventListener('click', () => setTimeout(() => paySheet.close()));
      paySheet.append(send);
      if (!config().upiId) paySheet.append(el('small', '', 'No UPI ID saved in Settings, so the bill goes without one.'));
    }
    paySheet.append(tap('', 'Close', () => paySheet.close()));
    paySheet.showModal();
  }
  // The list holds summary rows only. The tapped order opens over it as a popup.
  // The popup is the card itself, so its buttons and live updates keep working.
  let openCard = null, listY = 0, popY = 0, typing = null;
  const spacer = el('div', 'popgap'), root = document.documentElement;
  // Dimmed backdrop. It lives inside the spacer, so it comes and goes with the popup.
  const veil = el('div', 'popveil');
  veil.onclick = () => closeOrder();
  spacer.append(veil);
  const fold = () => {
    let popped = null;
    for (const card of $('list').querySelectorAll('.ticket[data-id]')) {
      const open = card.dataset.id === openCard;
      // Holds the row's place, so the list behind does not move.
      if (open && !card.classList.contains('pop')) {
        card.classList.add('shut');
        spacer.style.height = card.offsetHeight + 'px';
        spacer.style.marginBottom = getComputedStyle(card).marginBottom;
        card.before(spacer);
      }
      card.classList.toggle('pop', open);
      card.classList.toggle('shut', !open);
      card.querySelector('.fold').setAttribute('aria-expanded', open);
      if (open) popped = card;
    }
    root.classList.toggle('order-pop', !!popped);
    if (!popped) return spacer.remove();
    popped.setAttribute('role', 'dialog');
    popped.setAttribute('aria-modal', 'true');
    const list = popped.querySelector('.pmid');
    list.scrollTop = popY;
    list.onscroll = () => { popY = list.scrollTop };
    // A redraw while a price is being typed gives the box back its cursor.
    if (typing) [...popped.querySelectorAll('[data-price]')].find(i => i.dataset.price === typing)?.focus({ preventScroll: true });
  };
  document.addEventListener('focusin', e => { typing = e.target.dataset?.price || null });
  function openOrder(id) {
    if (!openCard) listY = scrollY;
    openCard = id; popY = 0; typing = null;
    if (!history.state?.orderPop) history.pushState({ orderPop: true }, '');
    fold();
  }
  // restore is false when another tab is taking over the screen.
  function closeOrder(restore = true) {
    if (!openCard) return false;
    const o = orders().find(x => x.id === openCard);
    openCard = typing = null;
    // Add-ons that arrived while it was open have been seen.
    if (o && unseen(o)) markSeen(o);
    spacer.remove();
    root.classList.remove('order-pop');
    window.redrawOrders?.();
    fold();
    if (history.state?.orderPop) history.back();
    // After the redrawn cards have been folded.
    if (restore) queueMicrotask(() => scrollTo({ top: listY, behavior: 'instant' }));
    return true;
  }
  window.openOrderId = () => openCard;
  window.closeOrderPop = closeOrder;
  history.scrollRestoration = 'manual';
  if (history.state?.orderPop) history.replaceState(null, '');
  addEventListener('popstate', () => {
    if (!openCard || history.state?.orderPop) return;
    // Back closes a question on top of the popup first.
    const dialog = document.querySelector('dialog[open]');
    if (dialog) { dialog.close(); history.pushState({ orderPop: true }, ''); return }
    closeOrder();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) closeOrder() });
  new MutationObserver(() => { if ($('orders').hidden) { closeOrder(false); document.documentElement.classList.remove('batch-on') } }).observe($('orders'), { attributeFilter: ['hidden'] });
  // The new-order alert changes the filter, so it leaves the popup.
  $('onlineView').addEventListener('click', () => closeOrder(false), true);

  const icons = { new: 'M12 5v14M5 12h14', orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', dine: 'M3 9h18M5 9l-2 11M19 9l2 11M12 9v11', menu: 'M4 6h16M4 12h16M4 18h16', reports: 'M5 20V10M12 20V4M19 20v-7', settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6' };
  const names = { new: 'New', orders: 'Online', dine: 'Dine-In', menu: 'Menu', reports: 'Reports', settings: 'Settings' };
  for (const b of document.querySelectorAll('nav button')) b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[b.dataset.tab]}"/></svg>${names[b.dataset.tab]}`;

  // Filters in one row, with date and phone search behind a toggle.
  const pills = $('pills'), search = $('date').closest('.box'), labels = { '': 'All', 'New Order': 'New', Preparing: 'Preparing', 'Out for Delivery': 'Out for Delivery', Delivered: 'Delivered', pending: 'Pending', Cancelled: 'Cancelled' };
  for (const [value, text] of Object.entries(labels)) { const b = pills.querySelector(`[data-filter="${value}"]`); b.innerHTML = text + '<b></b>'; pills.append(b) }
  search.hidden = true;
  const dayKey = (back = 0) => { const d = new Date(); d.setDate(d.getDate() - back); return d.toLocaleDateString('en-CA') };
  const toggle = tap('', 'Search / Date ▾', () => { search.hidden = !search.hidden; mark() });
  const sel = $('sort'), sortBox = el('div', 'box sortgrid');
  const short = { old: 'Oldest', new: 'Newest', status: 'Status', name: 'Name', loc: 'Location', mode: 'Mode' };
  const full = { old: 'Oldest First', new: 'Newest First', status: 'Status Priority', name: 'Customer A–Z', loc: 'Location / Hostel', mode: 'Order Mode' };
  sel.closest('label').style.display = 'none'; sortBox.hidden = true;
  for (const o of sel.options) { const b = tap('', full[o.value] || o.textContent, () => { sel.value = o.value; sortBox.hidden = true; sel.onchange(); mark() }); b.dataset.v = o.value; sortBox.append(b) }
  const sortBtn = tap('', 'Sort ▾', () => { sortBox.hidden = !sortBox.hidden; mark() });
  const mark = () => {
    toggle.textContent = `Search / Date ${search.hidden ? '▾' : '▴'}${$('date').value || $('q').value || window.dayScope() ? ' •' : ''}`;
    sortBtn.textContent = `Sort: ${short[sel.value] || 'Status'} ${sortBox.hidden ? '▾' : '▴'}`;
    toggle.setAttribute('aria-expanded', !search.hidden); sortBtn.setAttribute('aria-expanded', !sortBox.hidden);
    const d = $('date').value, on = !window.dayScope() && !(!d && $('q').value);
    today.setAttribute('aria-pressed', on && (!d || d === dayKey()));
    yesterday.setAttribute('aria-pressed', on && d === dayKey(1));
    for (const b of sortBox.children) b.setAttribute('aria-pressed', b.dataset.v === sel.value);
  };
  const today = tap('', 'Today', () => window.setDay('')), yesterday = tap('', 'Yesterday', () => window.setDay(dayKey(1)));
  const days = el('div', 'toolbar'); days.append(today, yesterday); days.style.marginBottom = '8px';
  search.prepend(days);
  // Batch Dispatch: tick several Preparing orders and send them out together.
  let batching = false;
  const picked = new Set();
  const batchBtn = tap('', 'Batch Dispatch', () => {
    batching = !batching;
    picked.clear();
    window.redrawOrders?.();
  });
  batchBtn.hidden = true;
  const batchBar = el('div', 'batchbar');
  batchBar.hidden = true;
  const send = tap('go', '', async () => {
    const ids = [...picked];
    send.disabled = true; batching = false; picked.clear(); drawBatchBar();
    await window.batchDispatch(ids);
    send.disabled = false;
    window.redrawOrders?.();
  });
  batchBar.append(send);
  $('orders').append(batchBar);
  const drawBatchBar = () => {
    batchBar.hidden = !picked.size;
    document.documentElement.classList.toggle('batch-on', !!picked.size && !$('orders').hidden);
    send.textContent = `Send ${picked.size} Out for Delivery`;
    $('orders').style.paddingBottom = picked.size ? '60px' : '';
  };
  document.head.append(el('style', '', '.toolbar.three{grid-template-columns:repeat(3,minmax(0,1fr))}.toolbar.three button{font-size:.82rem;padding:6px 2px}.batchbar{position:fixed;left:0;right:0;bottom:calc(62px + env(safe-area-inset-bottom,0px));z-index:41;padding:8px 12px}.batchbar button{display:block;width:100%;max-width:600px;min-height:48px;margin:0 auto;box-shadow:0 4px 18px #0004}#orders .ticket.shut>.pick{border-radius:22px}html.order-pop .batchbar{display:none}html.batch-on #toast{bottom:calc(128px + env(safe-area-inset-bottom,0px))!important}'));
  const tools = el('div', 'toolbar'); tools.append(sortBtn, toggle, batchBtn);
  document.head.append(el('style', '', '.toolbar{display:grid;grid-template-columns:1fr 1fr;gap:8px}#orders>.toolbar{margin-bottom:8px}.toolbar button,.sortgrid button{width:100%;min-width:0;min-height:44px;margin:0;padding:6px 8px}.sortgrid:not([hidden]){display:grid;grid-template-columns:1fr 1fr;gap:8px}.sortgrid button{border-radius:22px;font-size:.9rem}:is(.toolbar,.sortgrid) button[aria-pressed=true]{background:var(--leaf);color:var(--on);border-color:var(--leaf)}.pm{margin-left:auto;border:1px solid var(--line);border-radius:20px;padding:0 8px;font-size:.8rem;font-style:normal;font-weight:600}.pm.unpaid{background:#F5EFE2;color:#6f5626;border-color:#9A7B3E}'));
  const card = document.createElement('div'); card.className = 'box'; card.style.cssText = 'padding:0;margin-bottom:8px';
  search.before(card, tools, sortBox); card.append(pills); pills.style.margin = '0';

  // Dishes still to cook across every open online order.
  const queue = el('details', 'box');
  queue.id = 'queue'; queue.open = stored('queueOpen') === '1';
  queue.addEventListener('toggle', () => { try { localStorage.setItem('queueOpen', queue.open ? '1' : '0') } catch {} });
  $('orders').prepend(queue);
  function drawQueue(all) {
    const count = states => {
      const totals = new Map();
      for (const o of all) if (o.orderType !== 'dine-in' && states.includes(statusOf(o)))
        for (const i of allLines(o)) if (!i.nokot && i.n !== 'Delivery Charge') totals.set(i.n, (totals.get(i.n) || 0) + i.q);
      return [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    };
    const rows = count(['New Order', 'Preparing']);
    const groups = [['🆕 Just Arrived (New)', 'JUST ARRIVED (NEW)', count(['New Order'])], ['🔥 Already Preparing', 'ALREADY PREPARING', count(['Preparing'])]].filter(g => g[2].length);
    queue.innerHTML = `<summary><span>Cooking Queue: ${rows.map(([n, q]) => `${q}× ${esc(n)}`).join(' • ') || 'nothing waiting'}</span>${rows.length ? '<button type="button">🖨️ Print Queue</button>' : ''}</summary>${groups.map(([title, , list]) => `<div class="sub">${title}</div>${list.map(([n, q]) => `<div class="line"><span>${esc(n)}</span><b>${q}×</b></div>`).join('')}`).join('')}`;
    const print = queue.querySelector('summary button');
    if (print) print.onclick = e => {
      e.preventDefault();
      const slip = ['KITCHEN BATCH SLIP', new Date().toLocaleString('en-GB'), ...groups.flatMap(([, title, list]) => ['', `--- ${title} ---`, ...list.map(([n, q]) => `${q} X ${n.toUpperCase()}`)])].join('\n');
      window.printSlip?.(slip.replace(/[^\x20-\x7e\n]/g, ' ') + '\n\n\n\n');
    };
  }

  function drawOnline() {
    const all = orders(), q = $('q').value.replace(/\D/g, '');
    const online = all.filter(o => o.orderType !== 'dine-in' && String(o.phone).includes(q) && window.inDayView(o));
    for (const b of pills.children) {
      const f = b.dataset.filter;
      b.querySelector('b').textContent = online.filter(o => !f || (f === 'pending' ? o.paid === 'Pending' && statusOf(o) !== 'Cancelled' : statusOf(o) === f)).length;
    }
    mark();
    drawQueue(all);
    const canBatch = ['', 'Preparing'].includes(pills.querySelector('.on')?.dataset.filter);
    if (!canBatch) batching = false;
    batchBtn.hidden = !canBatch;
    batchBtn.setAttribute('aria-pressed', batching);
    tools.classList.toggle('three', canBatch);
    const shown = new Set();
    // Number today's orders oldest first.
    for (const o of all.filter(o => o.orderType !== 'dine-in' && new Date(o.ts).toLocaleDateString('en-CA') === dayKey()).sort((a, b) => a.ts - b.ts)) if (statusOf(o) !== 'Cancelled') window.invoiceNo?.(o.id, o.ts);
    for (const card of $('list').querySelectorAll('.ticket')) {
      const del = card.querySelector('[data-act=delOrder]'), o = all.find(x => x.id === del?.dataset.id);
      if (!o) continue;
      const status = card.querySelector('[data-k=status]'), method = card.querySelector('[data-k=method]'), paid = card.querySelector('[data-k=paid]');
      const phone = String(o.phone).replace(/\D/g, '').slice(-10), state = statusOf(o);
      card.dataset.id = o.id; card.dataset.state = state;
      card.classList.toggle('isnew', state === 'New Order');
      const top = el('div', 'top', `<div><small>${new Date(o.ts).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })}${o.online ? ' · Online order' : ''}</small>${o.note ? `<div class="danger">${esc(o.note)}</div>` : ''}</div>`);
      const more = el('details', 'more', '<summary aria-label="More actions">⋮</summary><div></div>');
      if (state !== 'Cancelled') more.lastChild.append(tap('', 'Cancel order', b => b.dataset.sure ? set(status, 'Cancelled') : (b.dataset.sure = 1, b.textContent = 'Tap again to cancel')));
      if (state !== 'New Order' && state !== 'Cancelled') more.lastChild.append(tap('', 'Move back to New', () => set(status, 'New Order')));
      if (o.paid === 'Paid') more.lastChild.append(tap('', 'Revert to Unpaid', () => {
        more.open = false;
        if (confirm(`Are you sure you want to mark this bill as Unpaid? This will deduct ${rs(o.total)} from today's paid revenue until settled again.`)) set(paid, 'Pending');
      }));
      del.className = 'danger'; del.innerHTML = 'Delete order'; more.lastChild.append(del); top.append(more);
      const link = (href, icon, label, extra = 'target="_blank" rel="noopener"') => `<a class="call" href="${href}" aria-label="${label}" title="${label}" ${extra}>${icon}</a>`;
      const contact = el('div', 'act contact', (stored('hideCall') === 'on' ? link(`https://wa.me/?text=${encodeURIComponent(`Customer: ${o.name || 'Customer'}\nOrder ID: ${window.invoiceNo?.(o.id, o.ts) || '-'}\nPhone: +91 ${phone}`)}`, '📲', 'Forward Number') : link(`tel:${phone}`, '📞', 'Call', '')) + link(`https://wa.me/91${phone}`, '💬', 'WhatsApp'));
      if (o.gps) {
        const text = `Delivery\nName: ${o.name || 'Customer'}\nPhone: ${o.phone}\nAddress: ${o.addr}\nTotal: ₹${o.total} (${o.paid === 'Paid' ? 'paid' : 'collect'})\nLocation:\n${mapUrl(o.gps)}`;
        contact.insertAdjacentHTML('beforeend', link(esc(mapUrl(o.gps)), '📍', 'Map') + link(`https://wa.me/?text=${encodeURIComponent(text)}`, '↗️', 'Share Location'));
      }
      const norm = v => String(v || '').trim().toLowerCase().replace(/\s+/g, ' '), ten = v => String(v || '').replace(/\D/g, '').slice(-10);
      const verified = norm(o.name) && phone.length === 10 && all.some(x => x.id !== o.id && x.ts < o.ts && x.status === 'Delivered' && norm(x.name) === norm(o.name) && ten(x.phone) === phone);
      const mode = orderMode(o), number = window.invoiceNo?.(o.id, o.ts) || `#${String(o.id).replace(/[^a-z0-9]/gi, '').slice(-5).toUpperCase()}`;
      const waiting = o.status === 'awaiting_call';
      const stateText = waiting ? 'Awaiting Call' : { 'New Order': 'New', Preparing: 'Preparing', 'Out for Delivery': 'Out for Delivery', Delivered: 'Delivered', Cancelled: 'Cancelled' }[state];
      const label = state === 'Out for Delivery' && isTakeaway(o) ? 'Ready' : stateText;
      const tone = waiting ? 's4' : { 'New Order': 's0', Preparing: 's1', 'Out for Delivery': 's2', Delivered: 's5', Cancelled: 's3' }[state];
      const since = state === 'Delivered' || state === 'Cancelled' ? '' : `<span class="${ago(o.ts).cls}" data-ts="${Number(o.ts)}">${ago(o.ts).text}</span>`;
      const head = tap('fold', `<span><b>${esc(number)}</b><span><span class="state ${tone}">${label}</span>${unseen(o) ? ' <span class="state add">+ Add-on</span>' : ''}</span></span><span class="who"><b>${verified ? '<span title="Delivered before" aria-label="Verified repeat customer">✓ </span>' : ''}${esc(o.name || 'Customer')}</b><span class="ph">${esc(o.phone)}</span></span><span class="where">${esc(place(o, mode))}</span><span class="foot"><span class="when">${clock(o.ts)}${since}</span>${state === 'Cancelled' && o.paid !== 'Paid' ? '' : `<i class="pm${o.paid === 'Paid' ? '' : ' unpaid'}">${o.paid === 'Paid' ? esc(o.method || 'Paid') : 'Unpaid'}</i>`}<b>${rs(o.total)}</b></span>`, (b, e) => {
        if (e.target.closest('.pm.unpaid')) { e.stopPropagation(); return openPay(o, number) }
        openOrder(o.id);
        // Once seen, the row drops back to its sorted place behind the popup.
        if (unseen(o)) { markSeen(o); window.redrawOrders?.() }
      });
      if (shortfall(o)) top.firstElementChild.insertAdjacentHTML('beforeend', `<div class="danger">${esc(shortfall(o))}</div>`);
      for (const old of [card.querySelector('.head'), card.querySelector('.head+small')]) old?.remove();
      // The old name, address and note lines are replaced by the header above.
      for (const old of [...card.children]) { if (old.matches('.line,.mark')) break; old.remove() }
      // Popup header and customer details. Hidden on summary rows.
      const bar = el('div', 'popbar', `<h2>${esc(number)}</h2><span class="state ${tone}">${label}</span>`);
      bar.append(tap('', '✕ Close', () => closeOrder()));
      const who = el('div', 'pophead', `<div><b>${verified ? '✓ ' : ''}${esc(o.name || 'Customer')}</b><a href="tel:${phone}">${esc(o.phone)}</a>${unseen(o) ? '<span class="chip due">+ Add-on</span>' : ''}</div><div><b>📍 ${esc(place(o, mode))}</b></div><div><small>${clock(o.ts)}</small>${since}</div>`);
      // The phone is already hidden from callers when Forward Number is on.
      if (stored('hideCall') === 'on') who.querySelector('a').removeAttribute('href');
      card.prepend(head, bar, who, top, contact);
      const row = el('div', 'act tools');
      for (const [act, text] of [['printKot', 'KOT'], ['printBill', 'Bill'], ['editOrder', '+ Edit']]) {
        const b = card.querySelector(`[data-act=${act}]`); b.textContent = text; b.className = ''; row.append(b);
      }
      card.querySelector('.printrow').remove();
      const pay = el('div', 'pay payline', `<b>${rs(o.total)}</b>`), pills2 = el('span', '');
      for (const m of ['Cash', 'UPI']) {
        const b = tap('chip' + (o.method === m ? ' done' : ''), m, () => { if (o.method !== m) set(method, m) });
        b.setAttribute('aria-pressed', o.method === m); pills2.append(b, ' ');
      }
      // Both directions ask first. The card may be redrawn while the question is open, so the select is looked up again.
      const status2 = tap('chip ' + (o.paid === 'Paid' ? 'done' : 'due'), o.paid, async () => {
        const was = o.paid === 'Paid';
        if (!await window.menuSure(was ? 'Revert to Pending? Sure?' : `Mark ${rs(o.total)} as Paid? Are you sure?`)) return;
        const live = [...$('list').querySelectorAll('[data-k=paid]')].find(s => s.dataset.id === o.id);
        if (live) set(live, was ? 'Pending' : 'Paid');
      });
      status2.disabled = o.paid !== 'Paid' && hasUnpriced(o);
      pills2.append(status2);
      pay.append(pills2);
      const next = { 'New Order': ['Start Preparing', 'Preparing'], Preparing: isTakeaway(o) ? ['Mark Delivered', 'Delivered'] : ['Out for Delivery', 'Out for Delivery'], 'Out for Delivery': ['Mark Delivered', 'Delivered'], Cancelled: ['Reopen order', 'New Order'] }[state];
      const go = tap('go wide', next ? next[0] : 'Delivered ✓', () => set(status, next[1]));
      go.disabled = !next;
      card.querySelector('.mark').remove();
      status.closest('label').classList.add('gone'); method.closest('.row').classList.add('gone');
      card.append(row);
      if (o.online && (state === 'New Order' || state === 'Preparing')) {
        const c = config(), mins = o.prepMins ?? (c.prepMins || 25), id = esc(o.id);
        card.append(el('div', 'prep', `<span>Prep ${Number(mins)}m${c.prepTimerEnabled ? '' : ' · timer off'}</span><button type="button" data-adj="-5" data-id="${id}">-5m</button><button type="button" data-adj="10" data-id="${id}">⏱ +10m</button>`));
      }
      const proof = [o.upiVerified && o.paid === 'Paid' && '<span class="chip done">✓ Verified via UPI Alert</span>', o.upiDup && o.paid !== 'Paid' && '<span class="chip due">Check GPay — Duplicate Match</span>', o.upiRef && `<small>UPI ref ${esc(o.upiRef)}</small>`].filter(Boolean);
      if (proof.length) card.append(el('div', 'pay', proof.join('')));
      // A swap after payment leaves money to collect or give back.
      const due = o.paid === 'Paid' && o.paidAmount != null ? o.total - o.paidAmount : 0;
      if (due) card.append(el('div', 'pay', `<b class="danger">Paid ${rs(o.paidAmount)} (${esc(o.method)}). ${due > 0 ? 'Collect' : 'Refund'} ${rs(Math.abs(due))}</b><button type="button" data-settle="${esc(o.id)}">Settled</button>`));
      card.append(pay, go);
      if (o.status === 'awaiting_call') {
        go.hidden = true;
        // Reuses the card's own button (moved to the footer below), so there is only one.
        card.querySelector(':scope>[data-confirm]')?.classList.add('wide');
      }
      sections(card, [bar, who, top, contact], [row, pay, go, card.querySelector(':scope>[data-confirm]')]);
      card.classList.toggle('flash', o.id === flashId);
      const unpaid = o.paid !== 'Paid';
      const step = waiting ? null : {
        'New Order': ['Accept & KOT', { status: 'Preparing' }, true],
        Preparing: [isTakeaway(o) ? 'Ready' : 'Out for Delivery', { status: 'Out for Delivery' }],
        'Out for Delivery': unpaid ? ['Collect & Deliver', { status: 'Delivered', paid: 'Paid', method: 'Cash' }] : ['Mark Delivered', { status: 'Delivered' }],
      }[state];
      // Takeaway orders are collected, so they are left out of a dispatch batch.
      if (batching && state === 'Preparing' && !isTakeaway(o)) {
        const on = picked.has(o.id);
        shown.add(o.id);
        const box = tap('quick pick', on ? '☑ Selected' : '☐ Select', (b, e) => {
          e.stopPropagation();
          picked.has(o.id) ? picked.delete(o.id) : picked.add(o.id);
          b.setAttribute('aria-checked', picked.has(o.id)); b.setAttribute('aria-pressed', picked.has(o.id));
          b.textContent = picked.has(o.id) ? '☑ Selected' : '☐ Select';
          drawBatchBar();
        });
        box.setAttribute('role', 'checkbox'); box.setAttribute('aria-checked', on); box.setAttribute('aria-pressed', on);
        card.append(box);
      } else if (step) card.append(tap('go quick', esc(step[0]), (b, e) => { e.stopPropagation(); step[2] ? accept(o, step[1]) : quick(o.id, step[1]) }));
    }
    // Orders no longer on screen drop out of the selection.
    for (const id of picked) if (!shown.has(id)) picked.delete(id);
    drawBatchBar();
    fold();
  }

  // Dine-In: a two-column grid, with each bill opening in a bottom sheet.
  const grid = el('div', ''), sheet = el('div', '', '<div></div>'), paidBox = el('details', 'box');
  grid.id = 'grid'; sheet.id = 'sheet'; sheet.hidden = true;
  $('tables').after(grid, paidBox); document.body.append(sheet);
  let openId = null, busyOnly = false;
  try { busyOnly = localStorage.getItem('dine-view') === 'occupied' } catch {}
  const views = el('div', 'view');
  views.append(...[[true, 'Occupied Only'], [false, 'All Tables']].map(([value, text]) => {
    const b = tap('', text, () => { busyOnly = value; try { localStorage.setItem('dine-view', value ? 'occupied' : 'all') } catch {} drawDine() });
    b.dataset.only = value; return b;
  }));
  grid.before(views);
  const close = () => { openId = shown = null; sheet.hidden = true };
  sheet.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (e.target === sheet || b?.dataset.close) close();
    else if (['tableAdd', 'tableNew'].includes(b?.dataset.act)) setTimeout(close);
  });

  let shown = null;
  function drawSheet() {
    const source = openId && [...$('tables').querySelectorAll('.occupied')].find(c => c.querySelector('[data-k=persons]').dataset.id === openId);
    if (!source) return close();
    const card = source.cloneNode(true), kitchen = card.querySelector('[data-k=kitchen]'), now = kitchen.value;
    const shut = tap('shut', '✕ Close', () => {}); shut.dataset.close = 1;
    const more = el('details', 'more', '<summary aria-label="More actions">⋮</summary><div></div>');
    more.lastChild.append(card.querySelector('[data-act=tableMove]'), card.querySelector('[data-act=tableClear]'));
    card.querySelector('.badge').replaceWith(more, shut);
    kitchen.closest('label').classList.add('gone');
    const own = a => card.querySelector(`:scope>[data-act=${a}]`), row = el('div', 'act tools');
    for (const [a, text] of [['printKot', 'KOT'], ['printBill', 'Bill'], ['tableAdd', '+ Edit'], ['tableSplit', 'Split']]) {
      const b = own(a); if (!b) continue;
      b.textContent = text; b.className = ''; row.append(b);
    }
    const sum = card.querySelector(':scope>.mark.sum'), old = card.querySelector(':scope>.row.pay');
    const pay = el('div', 'pay payline'), methods = el('span', '');
    pay.append(el('b', '', esc(sum.lastElementChild.textContent)), methods);
    for (const [a, text] of [['payCash', 'Cash'], ['payUPI', 'UPI']]) {
      const b = old.querySelector(`[data-act=${a}]`); b.textContent = text; b.className = 'chip'; methods.append(b);
    }
    methods.append(el('span', 'chip due', 'Pending'));
    old.previousElementSibling.remove(); old.remove(); sum.remove();
    const go = tap('go wide', `Kitchen: ${now}`, () => set(kitchen, now === 'Served' ? 'Preparing' : 'Served'));
    const persons = card.querySelector('[data-k=persons]');
    for (const o of persons.options) { const v = o.value; o.value = v; if (/^\d+$/.test(v)) o.textContent = `${v} ${v === '1' ? 'person' : 'persons'}` }
    persons.setAttribute('aria-label', 'Number of persons');
    const label = persons.closest('label'); label.replaceChildren(persons);
    sections(card, [card.querySelector('.head'), card.querySelector(':scope>small'), label], [row, pay, go]);
    const y = shown === openId ? sheet.querySelector('.pmid')?.scrollTop : 0;
    shown = openId;
    sheet.firstChild.replaceChildren(card); sheet.hidden = false;
    card.querySelector('.pmid').scrollTop = y || 0;
  }

  const cooking = t => [t.kitchen, ...(t.extras || []).filter(x => x.items.length).map(x => x.kitchen || t.kitchen)].includes('Preparing');
  function drawDine() {
    const open = orders().filter(o => o.orderType === 'dine-in' && !o.closedAt);
    grid.replaceChildren(...TABLES.flatMap(n => {
      const host = open.find(o => joinedOf(o).includes(n));
      const bills = open.filter(o => o.tableNumber === n).sort((a, b) => (a.seat || '').localeCompare(b.seat || ''));
      if (!bills.length && host) {
        const tile = el('div', 'tile busy');
        tile.append(tap('open', `<div><b>Table ${n}</b></div><div><b>Joined → Table ${host.tableNumber}</b></div>`, () => { openId = host.id; drawSheet() }));
        return tile;
      }
      if (!bills.length) return busyOnly ? [] : el('div', 'tile', `<div><b>Table ${n}</b><small>Empty</small></div><button data-act="tableNew" data-id="${n}">+ Add</button>`);
      return bills.map((t, i) => {
        const tile = el('div', 'tile busy');
        const dishes = [t, ...(t.extras || [])].flatMap(x => x.items || []).reduce((n, x) => n + (Number(x.q) || 0), 0);
        const body = tap('open', `<div class="r1"><b>${esc(billName(t))}</b><span class="k ${cooking(t) ? '' : 'Served'}">${cooking(t) ? 'Preparing' : 'Served'}</span></div><div class="r2"><span><small>${esc(t.persons || '?')} ${String(t.persons) === '1' ? 'person' : 'persons'} · ${dishes} ${dishes === 1 ? 'dish' : 'dishes'}</small>${timer(t.ts)}</span><b>${rs(t.total)}</b></div>`, () => { openId = t.id; drawSheet() });
        tile.append(body);
        if (i === bills.length - 1 && !host && freeSeats(takenBy(bills.map(b => ({ seat: b.seat || '' }))), n).length) tile.append(el('button', '', '+ Seat'));
        Object.assign(tile.querySelector('button:not(.open)')?.dataset || {}, { act: 'tableNew', id: n });
        return tile;
      });
    }));
    for (const b of views.children) b.classList.toggle('on', b.dataset.only === String(busyOnly));
    if (!grid.children.length) grid.append(el('small', '', 'No occupied tables.'));
    const paid = [...$('tables').querySelectorAll(':scope>.box')].find(b => b.querySelector('h2')?.textContent === 'Paid today');
    paidBox.hidden = !paid;
    if (paid) paidBox.replaceChildren(el('summary', '', '<b>Paid today</b>'), ...[...paid.querySelectorAll('.line')].map(l => l.cloneNode(true)));
    if (openId) drawSheet();
  }

  new MutationObserver(records => {
    if (records.some(r => [...r.addedNodes, ...r.removedNodes].some(n => n !== spacer))) drawOnline();
  }).observe($('list'), { childList: true });
  new MutationObserver(drawDine).observe($('tables'), { childList: true });

  // The table code strip returns to the start when redrawn, so put it back where it was scrolled to.
  let codesLeft = 0;
  const codeStrip = () => document.querySelector('#tableCodes .codes');
  document.addEventListener('scroll', e => { if (e.target === codeStrip() && e.target.clientWidth) codesLeft = e.target.scrollLeft; }, true);
  new MutationObserver(() => {
    const strip = codesLeft && codeStrip();
    if (strip && !strip.scrollLeft) strip.scrollLeft = codesLeft;
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });

  // Opens the order of a tapped notification. Returns false until it is saved and drawn.
  const goTab = name => document.querySelector(`nav button[data-tab="${name}"]`).click();
  function showOrder(t) {
    const all = orders();
    let o = all.find(x => x.id === t.orderId);
    if (t.orderType === 'dine-in' || o?.orderType === 'dine-in') {
      const open = all.filter(x => x.orderType === 'dine-in' && !x.closedAt);
      o = open.find(x => x.id === t.orderId) || open.find(x => x.tableNumber === Number(t.tableNumber) && (x.seat || '') === (t.seat || ''));
      if (!o) return false;
      goTab('dine');
      openId = o.id;
      drawSheet();
      return !sheet.hidden;
    }
    if (!o) return false;
    close();
    goTab('orders');
    const when = new Date(o.ts).toLocaleDateString('en-CA');
    $('q').value = '';
    window.setDay(when === new Date().toLocaleDateString('en-CA') ? '' : when);
    pills.querySelector('[data-filter=""]').click();
    const card = () => [...$('list').querySelectorAll('[data-act=delOrder]')].find(b => b.dataset.id === o.id)?.closest('.ticket');
    if (!card()) return false;
    closeOrder(false);
    card()?.scrollIntoView({ block: 'center' });
    flashId = o.id;
    markSeen(o);
    openOrder(o.id);
    card().classList.add('flash');
    setTimeout(() => { flashId = null; card()?.classList.remove('flash') }, 4500);
    return true;
  }
  let retry;
  window.openOrderTarget = () => {
    clearTimeout(retry);
    const target = window.orderTarget, until = Date.now() + 30000;
    const attempt = () => {
      if (!target || window.orderTarget !== target) return;
      if (showOrder(target) || Date.now() > until) window.orderTarget = null;
      else retry = setTimeout(attempt, 500);
    };
    attempt();
  };
  // If the counter starts doing something else, do not jump away later.
  document.addEventListener('pointerdown', () => { window.orderTarget = null }, true);
  window.openOrderTarget();
}

// Closing a collapsible also closes everything inside it.
document.addEventListener('toggle', e => {
  if (e.target.tagName === 'DETAILS' && !e.target.open) for (const d of e.target.querySelectorAll('details[open]')) d.open = false;
}, true);

// Opens and Closes: labels in one column, clock boxes lined up in the other.
document.head.append(el('style', '', '.times{display:flex!important;flex-direction:column;align-items:stretch;gap:0}.times>div{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid #b8a88266}.times>div:last-child{border-bottom:0}#settings .times input[type=time]{flex:none;width:8.6em;min-height:0;height:34px;margin:0;padding:2px 10px;border-radius:17px;text-align:center}.sync{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:8px 0}.sync .badge{min-width:0}'));

// Last menu sync, with a manual button, on the Menu tab and in Settings > Sync Menu.
let syncing = false;
const syncRows = [el('div', 'sync'), el('div', 'sync')];
for (const row of syncRows) {
  const now = tap('', 'Sync Now', async () => {
    syncing = true; drawSync();
    try { await window.menuSync.now(); $('msg').textContent = 'Published. The online menu is synced.' }
    catch (e) { $('msg').textContent = window.menuSync ? e.message : 'Online ordering has not loaded.' }
    syncing = false; drawSync();
  });
  row.append(el('span', 'badge'), now);
}
$('menu').prepend(syncRows[0]);
$('syncCard').append(syncRows[1]);
function drawSync() {
  let at = 0;
  try { at = Number(localStorage.getItem('lastMenuSyncedAt')) || 0 } catch {}
  const time = at ? new Date(at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/[ap]m/i, x => x.toUpperCase()) : 'never';
  const waiting = window.menuSync?.waiting() || 0;
  for (const row of syncRows) {
    row.firstChild.textContent = `Last synced: ${time}${waiting ? ` · ${waiting} waiting` : ''}`;
    row.lastChild.textContent = syncing ? 'Syncing…' : row === syncRows[1] ? 'Sync Menu Now' : 'Sync Now';
    row.lastChild.disabled = syncing;
  }
}
window.addEventListener('menusync', drawSync);
drawSync();

// The browser preview inside Claude keeps records elsewhere, so it keeps the old layout.
if (!window.claude) start();

// Tapping anywhere outside an open ⋮ menu closes it.
document.addEventListener('pointerdown', e => { for (const d of document.querySelectorAll('details.more[open]')) if (!d.contains(e.target)) d.open = false }, true);

// Keeps a focused Settings field (and the Sign In button) above the on-screen keyboard.
{
  const page = document.getElementById('settings');
  const typing = t => !!t?.matches?.('textarea, input:not([type=checkbox],[type=radio],[type=file],[type=button],[type=time],[type=date])');
  let scroll, restore;
  page.addEventListener('focusin', e => {
    if (!typing(e.target)) return;
    clearTimeout(scroll); clearTimeout(restore);
    page.style.paddingBottom = '45vh';
    scroll = setTimeout(() => (e.target.closest('#signIn') || e.target).scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
  });
  // Removed late, so the page does not jump while Sign In is being tapped.
  page.addEventListener('focusout', () => {
    restore = setTimeout(() => { if (!(page.contains(document.activeElement) && typing(document.activeElement))) page.style.paddingBottom = '' }, 400);
  });
}
