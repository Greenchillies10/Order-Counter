// Owner App text appearance (this app only). The menu card and printed receipts are never touched.
(()=>{
const KEY='appearance',root=document.documentElement;
const ZONES={head:'Page & Section Headings',cat:'Category Headers',item:'Dish & Item Names',num:'Prices & Totals',inv:'Invoices & Timestamps',cust:'Customer & Table Info'};
const H={f:'Cormorant Garamond',w:700,u:'uppercase'},M={f:'JetBrains Mono'},P={f:'Plus Jakarta Sans',w:700},D={f:'DM Sans',w:400},PO={f:'Poppins',w:600},N={f:'Nunito'};
const PRESETS={def:['Default',{}],
 bistro:['Classic Bistro',{head:H,cat:H,item:{f:'Inter',w:400},num:M,inv:M,cust:{f:'Inter',w:400}}],
 pos:['Crisp POS',{head:P,cat:P,item:D,num:M,inv:M,cust:D}],
 clean:['Modern Clean',{head:PO,cat:PO,item:{...N,w:400},num:N,inv:N,cust:N}]};
const FONTS=['Inter','Poppins','Roboto','Plus Jakarta Sans','DM Sans','Nunito','Lato','Montserrat','Lora','Playfair Display','Merriweather','JetBrains Mono','Cormorant Garamond'];
const SYSTEM={'System Sans':'system-ui,sans-serif','System Serif':'ui-serif,Georgia,serif'};
const SWATCH=[['#1B3B2B','Forest Green'],['#333333','Charcoal'],['#3B241A','Deep Espresso'],['#6E1F2F','Burgundy'],['#1F2F5C','Royal Navy'],['#9A7B3E','Warm Gold'],['#B4532F','Terracotta'],['#5C6B2F','Olive'],['#5A6472','Slate Grey'],['#7E9479','Muted Sage']];
const SKIP='#mc,[class^="mc-"],#printArea,#preview,pre,script,style,option,#appearance .ap-ui';
const FILLED='nav,.go,.on,[aria-pressed=true],.chip,.paypick,.danger,#msg,.ago,.age.warn,.age.late,.state,.k';
const okName=n=>/^[A-Za-z0-9 ]{2,40}$/.test(n);
let conf;
function read(){
 let d={};try{d=JSON.parse(localStorage.getItem(KEY))||{}}catch{}
 const fonts=(Array.isArray(d.fonts)?d.fonts:[]).filter(n=>typeof n==='string'&&okName(n));
 const z={};
 for(const k in ZONES){
  // Settings saved before the six zones: "All App Text" fills every zone, then the old zone on top.
  const old={head:'cat',inv:'num'}[k]||k;
  const v=d.v===2?d.z?.[k]||{}:{...d.z?.base,...d.z?.[old]},o=z[k]={};
  if(SYSTEM[v.f]||FONTS.includes(v.f)||fonts.includes(v.f))o.f=v.f;
  if([400,500,600,700].includes(v.w))o.w=v.w;
  if(v.u==='uppercase'||v.u==='none')o.u=v.u;
  if(v.s>=80&&v.s<=130&&v.s!==100)o.s=+v.s;
  if(/^#[0-9a-f]{6}$/i.test(v.c))o.c=v.c;
 }
 return{v:2,p:Object.hasOwn(PRESETS,d.p)?d.p:'',z,fonts};
}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(conf))}catch{}};

const loads={};
function load(name){
 if(SYSTEM[name])return Promise.resolve();
 const fam=encodeURIComponent(name).replace(/%20/g,'+');
 const link=q=>new Promise((ok,no)=>{const l=document.createElement('link');l.rel='stylesheet';l.href=`https://fonts.googleapis.com/css2?family=${fam}${q}&display=swap`;l.onload=ok;l.onerror=()=>{l.remove();no()};document.head.append(l)});
 // Some families have a single weight, so retry without one.
 return loads[name]||=link(':wght@400;500;600;700').catch(()=>link(':wght@400;700')).catch(()=>link('')).catch(e=>{delete loads[name];throw e});
}

function zoneOf(el,text){
 if(el.dataset.zone)return el.dataset.zone;
 if(el.matches('.age,.ago')||/INV-|\d{1,2}:\d{2}|\d{1,2}\/\d{1,2}\/\d{4}/.test(text))return'inv';
 if(el.matches('#phone,#name,#addr,[type=tel]')||/^(Table \d+|\+?\d{10}$)/.test(text)||el.closest('a[href^="tel:"],.who,.pophead>div:first-child,.tile>button>div:first-child'))return'cust';
 if(el.type==='number'||/₹|^\W*\d[\d,.]*\W*$/.test(text))return'num';
 if(el.closest('.dn,.cline,.aline,#oos .list')||(el.closest('.line>span:first-child')&&!el.closest('.rep,#settings')))return'item';
 if(el.closest('#suggest'))return'cust';
 if(el.closest('.cat,.cathead'))return'cat';
 if(el.closest('h1,h2,h3,div.sub,summary'))return'head';
 return'';
}
const touched=new Map(); // element -> its own inline styles before ours
const custom=o=>Object.values(o).some(v=>v!==undefined);
function paint(){
 for(const [el,old] of touched)for(const [p,v,pri] of old)el.style.setProperty(p,v,pri);
 touched.clear();
 if(!Object.values(conf.z).some(custom))return;
 const jobs=[];
 for(const el of document.body.querySelectorAll('*')){
  if(el instanceof SVGElement||el.closest(SKIP)||/^(checkbox|radio|color|file)$/.test(el.type))continue;
  const text=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.data).join('').trim();
  if(!text&&!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName))continue;
  const k=zoneOf(el,text),o=conf.z[k],set=[];
  if(!o)continue;
  if(o.f)set.push(['font-family',`var(--font-${k})`]);
  if(o.f&&(k==='num'||k==='inv'))set.push(['font-variant-numeric','tabular-nums']);
  if(o.w)set.push(['font-weight',String(o.w)]);
  if(o.u&&!/^(INPUT|TEXTAREA)$/.test(el.tagName))set.push(['text-transform',o.u]);
  if(o.s)set.push(['font-size',`calc(${parseFloat(getComputedStyle(el).fontSize)}px * var(--size-${k}))`]);
  if(o.c&&!el.closest(FILLED))set.push(['color',`var(--color-${k})`]);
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
const box=document.getElementById('appearance'),pills=(a,attr)=>a.map(([v,t])=>`<button type="button" data-${attr}="${v}">${t}</button>`).join('');
const A='#settings #appearance';
document.head.insertAdjacentHTML('beforeend',`<style>
${A} .ap-g{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px;align-items:center}
${A} .ap-g button{flex:1;min-height:44px;padding:6px 10px;border-radius:22px}
${A} .ap-2{display:grid;grid-template-columns:1fr 1fr}
${A} .ap-ui button[aria-pressed=true]{background:var(--leaf);color:var(--on);border-color:var(--leaf)}
${A} .ap-ui button.dot::after{content:'';display:inline-block;width:7px;height:7px;margin-left:6px;border-radius:50%;background:var(--gold)}
${A} .apv [data-zone]{display:block;padding:4px 8px;border:2px dashed transparent;border-radius:6px;overflow-wrap:anywhere}
${A} .apv [data-sel]{border-color:var(--gold);background:rgba(154,123,62,.14)}
${A} .apv [data-zone=head]{font-size:20px;font-weight:700}
${A} .apv [data-zone=cat]{font-weight:700;color:var(--leaf)}
${A} .apv [data-zone=num]{font-size:18px;font-weight:700}
${A} .apv [data-zone=inv]{font-size:12px;color:var(--mute)}
${A} .ap-ui h4{margin:12px 0 2px;font-size:11px;letter-spacing:.1em;color:var(--mute)}
${A} .ap-line{border-top:1px solid var(--line);padding-top:12px}
${A} .ap-ui button.dot::after{background:#1b3b2b;box-shadow:0 0 0 2px #c9a24e}
${A} .ap-4{display:grid;grid-template-columns:repeat(4,1fr)}
${A} .ap-4 button{padding:4px 2px;font-size:12px}
${A} .ap-sw{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:4px}
${A} .ap-sw [data-color]{flex:0 0 28px;flex-shrink:0;width:28px;height:28px;min-width:28px;max-width:28px;min-height:28px;padding:0;border-radius:50%}
${A} .ap-sw #apCustom{flex:0 0 auto;min-height:36px;padding:4px 12px;font-size:13px}
${A} .ap-sw button[aria-pressed=true]{box-shadow:0 0 0 2px #faf8f2,0 0 0 4px #1b3b2b}
${A} [aria-label="Text zone"]{grid-template-columns:repeat(2,minmax(0,1fr))}
${A} [aria-label="Text zone"] button{display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;font-size:12px;padding:6px 4px}
${A} [aria-label="Text zone"] button.dot::after{margin:0;flex-shrink:0}
${A} .ap-font{display:flex;align-items:flex-end;gap:6px}
${A} .ap-font label{flex:1;min-width:0}
${A} .ap-font select{width:100%}
${A} #apDel{flex:0 0 auto;padding:6px 10px;font-size:12px;margin-bottom:10px}
${A} .apv [data-zone]{cursor:pointer}
${A} #apPick{width:min(320px,92vw);max-height:92vh;overflow:auto;padding:16px;border:1px solid #d8ccae;border-radius:18px;background:#faf8f2;color:#1b3b2b}
#apPick::backdrop{background:rgba(10,25,17,.55)}
${A} #apPad{position:relative;height:150px;margin:0 0 10px;border-radius:12px;touch-action:none;cursor:crosshair;background:linear-gradient(transparent,#fff),linear-gradient(90deg,red,#ff0,#0f0,#0ff,#00f,#f0f,red)}
${A} #apPad i{position:absolute;width:18px;height:18px;margin:-9px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 1px #000}
${A} #apPick input{width:100%;background:#fff;color:#1b3b2b;accent-color:#1b3b2b}
${A} #apSample{padding:10px;border:1px solid #d8ccae;border-radius:10px;background:#faf8f2;font-weight:600}
${A} #apWarn{min-height:2.6em;margin:6px 0;font-size:13px;color:#a92d22}
${A} #apPick button{background:#fff;color:#1b3b2b;border:1px solid #1b3b2b}
${A} #apPick #apOk{background:#1b3b2b;color:#faf8f2}
</style>`);
box.innerHTML=`<div class="ap-ui"><small>This device only. The menu card and receipts stay unchanged.</small>
<h4>QUICK PRESETS</h4>
<div class="ap-g ap-2" role="group" aria-label="Font presets">${pills(Object.entries(PRESETS).map(([k,v])=>[k,v[0]]),'preset')}</div>
<h4 class="ap-line">CUSTOMIZE BY TEXT ZONE</h4>
<div class="ap-g ap-2" role="group" aria-label="Text zone">${pills(Object.entries(ZONES),'zone')}</div>
<div class="ap-font"><label>Font Family<select id="apFont"></select></label><button type="button" id="apDel" hidden>✕ Remove</button></div>
<div class="lock"><input id="apName" placeholder="Google Font name, e.g. Cinzel" aria-label="Custom Google Font name" maxlength="40" autocomplete="off"><button type="button" id="apAdd">Add</button></div><small id="apNote" role="status"></small>
<div class="ap-g ap-4" role="group" aria-label="Font weight">${pills([[400,'Regular 400'],[500,'Medium 500'],[600,'SemiBold 600'],[700,'Bold 700']],'w')}</div>
<div class="ap-g ap-2" role="group" aria-label="Text case">${pills([['none','Normal'],['uppercase','UPPERCASE']],'u')}</div>
<div class="ap-g" role="group" aria-label="Text size"><button type="button" data-size="-5" aria-label="Smaller text">−</button><button type="button" data-size="0" id="apSize" aria-label="Reset text size"></button><button type="button" data-size="5" aria-label="Larger text">+</button></div>
<div class="ap-g ap-sw" role="group" aria-label="Text color">${SWATCH.map(([c,n])=>`<button type="button" data-color="${c}" aria-label="${n}" title="${n}" style="background:${c}"></button>`).join('')}<button type="button" id="apCustom">+ Custom</button></div>
<dialog id="apPick" aria-label="Custom text color"><div id="apPad"><i></i></div>
<label>Brightness<input type="range" id="apVal" min="0" max="100"></label>
<label>Hex<input id="apHex" maxlength="7" autocomplete="off" spellcheck="false"></label>
<div id="apSample">Manchow Veg Soup ₹480</div><p id="apWarn" role="status"></p>
<div class="ap-g ap-2"><button type="button" id="apCancel">Cancel</button><button type="button" id="apOk">Apply</button></div></dialog></div>
<div class="box apv" aria-label="Live preview"><div data-zone="head" role="button" tabindex="0">All Dishes</div><div data-zone="cat" role="button" tabindex="0">Veg Soup</div><div data-zone="item" role="button" tabindex="0">Manchow Veg Soup</div><div data-zone="num" role="button" tabindex="0">Grand Total ₹480</div><div data-zone="inv" role="button" tabindex="0">INV-270102-0001 · 7:45 pm · 12m</div><div data-zone="cust" role="button" tabindex="0">Anita · 98765 43210 · Table 4</div></div>
<div class="ap-ui"><div class="ap-g"><button type="button" id="apReset">Reset Selected Zone</button><button type="button" id="apResetAll">Reset All</button></div></div>`;
const $=id=>document.getElementById(id),note=t=>{$('apNote').textContent=t};
let sel='head';
const zone=()=>conf.z[sel],family=f=>SYSTEM[f]||(f?`'${f}',system-ui,sans-serif`:'inherit');
const press=(attr,test)=>box.querySelectorAll(`[data-${attr}]`).forEach(b=>b.setAttribute('aria-pressed',String(test(b.dataset[attr]))));
function show(){
 const o=zone(),s=$('apFont');
 s.innerHTML=['',...FONTS,...Object.keys(SYSTEM),...conf.fonts.filter(f=>!FONTS.includes(f))].map(f=>`<option value="${f}" style="font-family:${family(f).replace(/"/g,'')}">${f||'Default Theme'}</option>`).join('');
 s.value=o.f||'';s.style.setProperty('font-family',family(o.f),'important');
 press('preset',v=>v===(Object.values(conf.z).some(custom)?conf.p:'def'));press('zone',v=>v===sel);
 box.querySelectorAll('[data-zone]').forEach(e=>{
  if(e.tagName==='BUTTON')e.classList.toggle('dot',custom(conf.z[e.dataset.zone]));
  else e.toggleAttribute('data-sel',e.dataset.zone===sel);
 });
 $('apSize').textContent=(o.s||100)+'%';
 // Without an override, highlight what the preview line actually renders.
 const cs=getComputedStyle(box.querySelector(`.apv [data-zone=${sel}]`));
 const w=o.w||Math.min(700,Math.max(400,Math.round((+cs.fontWeight||400)/100)*100)),u=o.u||(cs.textTransform==='uppercase'?'uppercase':'none');
 press('w',v=>+v===w);press('u',v=>v===u);
 box.querySelectorAll('[data-color]').forEach(b=>{const on=b.dataset.color.toLowerCase()===o.c?.toLowerCase();b.setAttribute('aria-pressed',String(on))});
 $('apCustom').setAttribute('aria-pressed',String(!!o.c&&!SWATCH.some(([c])=>c.toLowerCase()===o.c.toLowerCase())));
 $('apDel').hidden=!o.f||FONTS.includes(o.f)||!conf.fonts.includes(o.f);
}
const commit=()=>{save();apply();show()};
const edit=()=>{conf.p='';note('');commit()};
$('apFont').onchange=e=>{const f=e.target.value;zone().f=f||undefined;edit();if(f)load(f).catch(()=>note('Could not load this font. Check the internet connection.'))};
$('apAdd').onclick=async()=>{
 let n=$('apName').value.trim().replace(/\s+/g,' ');
 if(!okName(n))return note('Enter a font name using letters and numbers.');
 if(n===n.toLowerCase())n=n.replace(/\b\w/g,c=>c.toUpperCase());
 const target=zone();note('Loading…');
 try{await load(n)}catch{return note('Font not loaded. Check the exact spelling and your internet.')}
 if(!FONTS.includes(n)&&!conf.fonts.includes(n))conf.fonts.push(n);
 target.f=n;$('apName').value='';edit();note(`${n} added.`);
};
// Colour popover: pad = hue (across) and saturation (down), slider = brightness.
const dlg=$('apPick'),pad=$('apPad');
let h=0,sv=0,v=0,hex='#1b3b2b';
const toHex=()=>'#'+[5,3,1].map(n=>{const k=(n+h/60)%6;return Math.round(255*v*(1-sv*Math.max(0,Math.min(k,4-k,1)))).toString(16).padStart(2,'0')}).join('');
const lum=c=>[1,3,5].reduce((t,i,n)=>{const x=parseInt(c.slice(i,i+2),16)/255;return t+[.2126,.7152,.0722][n]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4)},0);
function draw(typing){
 if(!typing)$('apHex').value=hex.toUpperCase();
 const r=(lum('#faf8f2')+.05)/(lum(hex)+.05);
 $('apWarn').textContent=r<3?'Too pale on cream. This text will be hard to read.':r<4.5?'Low contrast. Small text may be hard to read on cream.':'';
 $('apSample').style.color=hex;
 const i=pad.firstElementChild.style;i.left=h/3.6+'%';i.top=(1-sv)*100+'%';i.background=hex;
 pad.style.filter=`brightness(${Math.max(v,.25)})`;$('apVal').value=Math.round(v*100);$('apOk').disabled=false;
}
function from(c){
 hex=c.toLowerCase();
 const [r,g,b]=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255),max=Math.max(r,g,b),d=max-Math.min(r,g,b);
 v=max;sv=max?d/max:0;
 h=d?60*(max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4):0;
}
const move=e=>{const r=pad.getBoundingClientRect(),at=x=>Math.min(1,Math.max(0,x));h=at((e.clientX-r.left)/r.width)*360;sv=1-at((e.clientY-r.top)/r.height);if(v<.15)v=.6;hex=toHex();draw()};
pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);move(e)};
pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))move(e)};
$('apVal').oninput=e=>{v=e.target.value/100;hex=toHex();draw()};
$('apHex').oninput=e=>{const m=e.target.value.trim().match(/^#?([0-9a-f]{6})$/i);if(m){from('#'+m[1]);draw(true)}else{$('apOk').disabled=true;$('apWarn').textContent='Enter 6 hex digits, such as #1B3B2B.'}};
$('apCustom').onclick=()=>{from(zone().c||'#1b3b2b');draw();dlg.showModal()};
$('apCancel').onclick=()=>dlg.close();
$('apOk').onclick=()=>{zone().c=hex;dlg.close();edit()};
box.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('.apv [data-zone]')){e.preventDefault();e.target.click()}});
box.addEventListener('click',e=>{
 const b=e.target.closest('button,.apv [data-zone]');if(!b)return;
 const d=b.dataset,o=zone();
 if(d.zone){sel=d.zone;note('');return show()}
 if(d.preset){for(const k in ZONES)conf.z[k]={...PRESETS[d.preset][1][k]};conf.p=d.preset;note('');return commit()}
 if(b.id==='apDel'){const f=o.f;conf.fonts=conf.fonts.filter(x=>x!==f);for(const k in ZONES)if(conf.z[k].f===f)delete conf.z[k].f;edit();return note(`${f} removed.`)}
 if(d.color)o.c=d.color;
 else if(d.w)o.w=+d.w;
 else if(d.u)o.u=d.u;
 else if(d.size){const n=+d.size,s=n?Math.min(130,Math.max(80,(o.s||100)+n)):100;o.s=s===100?undefined:s}
 else if(b.id==='apReset')conf.z[sel]={};
 else if(b.id==='apResetAll'){for(const k in ZONES)conf.z[k]={};conf.p='def';note('');return commit()}
 else return;
 edit();
});
// Load the dropdown fonts only when the section is opened, for their previews.
box.closest('details')?.addEventListener('toggle',e=>{if(e.target.open)FONTS.forEach(f=>load(f).catch(()=>{}))});
show();apply();
new MutationObserver(later).observe(document.body,{childList:true,subtree:true});
addEventListener('resize',later);
// A theme switch changes the base sizes.
new MutationObserver(later).observe(root,{attributes:true,attributeFilter:['data-app','data-theme']});
})();
