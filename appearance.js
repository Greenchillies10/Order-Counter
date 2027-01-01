// Owner App text appearance (this app only). The menu card and printed receipts are never touched.
(()=>{
const KEY='appearance',root=document.documentElement;
const ZONES={base:'All App Text',cat:'Categories & Headings',item:'Dish Items & Sub-items',num:'Prices, Invoices & Numbers'};
const FONTS=['Inter','Poppins','Roboto','Plus Jakarta Sans','DM Sans','Nunito','Lato','Montserrat','Lora','Playfair Display','Merriweather','JetBrains Mono'];
const SYSTEM={'System Sans':'system-ui,sans-serif','System Serif':'ui-serif,Georgia,serif'};
const SWATCH=['#1C3B2B','#000000','#7A1F1F','#1F4E8C','#9A7B3E','#FFFFFF'];
const SKIP='#mc,[class^="mc-"],#printArea,#preview,pre,script,style,option';
const FILLED='nav,.go,.on,[aria-pressed=true],.chip,.paypick,.danger,#msg';
const okName=n=>/^[A-Za-z0-9 ]{2,40}$/.test(n);
let conf;
function read(){
 let d={};try{d=JSON.parse(localStorage.getItem(KEY))||{}}catch{}
 const fonts=(Array.isArray(d.fonts)?d.fonts:[]).filter(n=>typeof n==='string'&&okName(n));
 const z={};
 for(const k in ZONES){
  const v=d.z?.[k]||{},o=z[k]={};
  if(SYSTEM[v.f]||FONTS.includes(v.f)||fonts.includes(v.f))o.f=v.f;
  if(v.s>=80&&v.s<=130&&v.s!==100)o.s=+v.s;
  if(/^#[0-9a-f]{6}$/i.test(v.c))o.c=v.c;
 }
 return{z,fonts};
}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(conf))}catch{}};

const loads={};
function load(name){
 if(SYSTEM[name])return Promise.resolve();
 const fam=encodeURIComponent(name).replace(/%20/g,'+');
 const link=q=>new Promise((ok,no)=>{const l=document.createElement('link');l.rel='stylesheet';l.href=`https://fonts.googleapis.com/css2?family=${fam}${q}&display=swap`;l.onload=ok;l.onerror=()=>{l.remove();no()};document.head.append(l)});
 // Some families have a single weight, so retry without one.
 return loads[name]||=link(':wght@400;600;700').catch(()=>link('')).catch(e=>{delete loads[name];throw e});
}

function zoneOf(el,text){
 if(el.dataset.zone)return el.dataset.zone;
 if(el.type==='number'||/₹|INV-|\d{1,2}:\d{2}|^\W*\d[\d,.]*\W*$/.test(text))return'num';
 if(el.closest('.dn,.cline,.aline,#suggest,#oos .list')||(el.closest('.line>span:first-child')&&!el.closest('.rep,#settings')))return'item';
 if(el.closest('h1,h2,h3,.cat,.cathead,.sub,summary'))return'cat';
 return'base';
}
const touched=new Map(); // element -> its own inline styles before ours
function paint(){
 for(const [el,old] of touched)for(const [p,v,pri] of old)el.style.setProperty(p,v,pri);
 touched.clear();
 if(!Object.values(conf.z).some(o=>o.f||o.s||o.c))return;
 const jobs=[];
 for(const el of document.body.querySelectorAll('*')){
  if(el instanceof SVGElement||el.closest(SKIP)||/^(checkbox|radio|color|file)$/.test(el.type))continue;
  const text=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.data).join('').trim();
  if(!text&&!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName))continue;
  const k=zoneOf(el,text),o={...conf.z.base,...conf.z[k]},set=[];
  if(o.f)set.push(['font-family',`var(--font-${k},var(--font-base))`]);
  if(o.s)set.push(['font-size',`calc(${parseFloat(getComputedStyle(el).fontSize)}px * var(--size-${k},var(--size-base,1)))`]);
  if(o.c&&!el.closest(FILLED))set.push(['color',`var(--color-${k},var(--color-base))`]);
  if(set.length)jobs.push([el,set]);
 }
 // Measured first, applied after, so a parent's new size is never counted twice.
 for(const [el,set] of jobs){
  touched.set(el,set.map(([p])=>[p,el.style.getPropertyValue(p),el.style.getPropertyPriority(p)]));
  for(const [p,v] of set)el.style.setProperty(p,v,'important');
 }
}
let queued=0;
const later=()=>{queued||=requestAnimationFrame(()=>{queued=0;paint()})};
function apply(){
 for(const k in ZONES){
  const o=conf.z[k],put=(n,v)=>v?root.style.setProperty(`--${n}-${k}`,v):root.style.removeProperty(`--${n}-${k}`);
  put('font',o.f&&(SYSTEM[o.f]||`'${o.f}',system-ui,sans-serif`));
  put('size',o.s&&String(o.s/100));
  put('color',o.c);
  if(o.f)load(o.f).catch(()=>{});
 }
 paint();
}

conf=read();
const box=document.getElementById('appearance');
box.innerHTML=`<hr><div class="sub">App Text Appearance</div><small>This device only. The menu card and receipts stay unchanged.</small>
<label>Target Zone<select id="apZone">${Object.entries(ZONES).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
<label>Font Family<select id="apFont"></select></label>
<div class="lock"><input id="apName" placeholder="Google Font name, e.g. Cinzel" aria-label="Custom Google Font name" maxlength="40" autocomplete="off"><button type="button" id="apAdd">Add</button></div><small id="apNote" role="status"></small>
<div class="row" role="group" aria-label="Text size"><span style="flex:1">Text Size</span><button type="button" data-ap="-5" aria-label="Smaller text">−</button><b id="apSize"></b><button type="button" data-ap="5" aria-label="Larger text">+</button><button type="button" data-ap="0">100%</button></div>
<div class="row" style="margin:8px 0" role="group" aria-label="Text color">${SWATCH.map(c=>`<button type="button" data-color="${c}" aria-label="Color ${c}" style="width:40px;height:40px;min-height:40px;padding:0;border-radius:50%;background:${c}"></button>`).join('')}<input type="color" id="apColor" aria-label="Custom color" style="flex:0 0 52px;padding:4px"></div>
<div class="box" aria-label="Preview"><div data-zone="cat" class="cat">VEG SOUP</div><div data-zone="item">Manchow Veg Soup</div><div data-zone="num">₹80 · INV-270102-0001</div></div>
<div class="row"><button type="button" id="apReset">Reset Zone</button><button type="button" id="apResetAll">Reset All to Default</button></div>`;
const $=id=>document.getElementById(id),zone=()=>conf.z[$('apZone').value],note=t=>{$('apNote').textContent=t};
function show(){
 const o=zone();
 $('apFont').innerHTML=['',...FONTS,...Object.keys(SYSTEM),...conf.fonts.filter(f=>!FONTS.includes(f))].map(f=>`<option value="${f}">${f||'Default Theme'}</option>`).join('');
 $('apFont').value=o.f||'';
 $('apSize').textContent=(o.s||100)+'%';
 $('apColor').value=o.c||'#1c3b2b';
 box.querySelectorAll('[data-color]').forEach(b=>b.style.outline=b.dataset.color.toLowerCase()===o.c?.toLowerCase()?'3px solid var(--gold)':'');
}
const commit=()=>{save();apply();show()};
$('apZone').onchange=()=>{note('');show()};
$('apFont').onchange=e=>{const f=e.target.value;zone().f=f||undefined;commit();if(f)load(f).catch(()=>note('Could not load this font. Check the internet connection.'))};
$('apAdd').onclick=async()=>{
 let n=$('apName').value.trim().replace(/\s+/g,' ');
 if(!okName(n))return note('Enter a font name using letters and numbers.');
 if(n===n.toLowerCase())n=n.replace(/\b\w/g,c=>c.toUpperCase());
 const target=zone();note('Loading…');
 try{await load(n)}catch{return note('Font not loaded. Check the exact spelling and your internet.')}
 if(!FONTS.includes(n)&&!conf.fonts.includes(n))conf.fonts.push(n);
 target.f=n;$('apName').value='';note(`${n} added.`);commit();
};
$('apColor').oninput=e=>{zone().c=e.target.value;commit()};
box.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 const o=zone();
 if(b.dataset.color)o.c=b.dataset.color;
 else if(b.dataset.ap){const d=+b.dataset.ap,s=d?Math.min(130,Math.max(80,(o.s||100)+d)):100;o.s=s===100?undefined:s}
 else if(b.id==='apReset')conf.z[$('apZone').value]={};
 else if(b.id==='apResetAll')for(const k in ZONES)conf.z[k]={};
 else return;
 commit();
});
show();apply();
new MutationObserver(later).observe(document.body,{childList:true,subtree:true});
addEventListener('resize',later);
// A theme switch changes the base sizes.
new MutationObserver(later).observe(root,{attributes:true,attributeFilter:['data-app','data-theme']});
})();
