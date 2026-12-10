const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {Script}=require('node:vm');
const {JSDOM}=require('jsdom');
const src=f=>readFileSync('public/'+f,'utf8');
const key='camicat-prototype-v1';
const snap=key+'-catalog-snapshot-v1';
const tick=()=>new Promise(setImmediate);
function fixture(url='https://www.camicat.cl/'){
 const dom=new JSDOM(src('index.html'),{url,runScripts:'outside-only'});
 const {window:w}=dom;const d=w.document;
 w.structuredClone=structuredClone;
 w.matchMedia=()=>({matches:true,addEventListener(){}});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
 const rows=JSON.parse(d.querySelector('#catalogSeed').textContent);
 const load=name=>new Script(src(name),{filename:name}).runInContext(dom.getInternalVMContext());
 return {w,d,rows,dom,load,$:s=>d.querySelector(s)};
}
test('compare follows the selected color without losing previous picks and labels references',()=>{
 const f=fixture(),{dom,d,w,$,load,rows}=f;try{
  for(const p of rows)if(p.id.startsWith('taller-anillo'))p.referencePrice=15000;
  $('#catalogSeed').textContent=JSON.stringify(rows);load('app.js');load('catalog-companion.js');
  const picker=$('[data-card-variant="taller-anillo-azul"]'),card=picker.closest('.product-card');
  const button=card.querySelector('[data-compare]');button.click();
  const original=button.dataset.compare;picker.click();
  assert.equal(button.dataset.compare,'taller-anillo-azul');
  assert.equal(button.getAttribute('aria-pressed'),'false');
  assert.ok(d.querySelector('[data-compare-remove="'+original+'"]'));
  button.click();$('#compareOpen').click();
  assert.equal($('#compareDialog').open,true);
  assert.equal(d.querySelectorAll('.compare-piece').length,2);
  assert.match($('#compareDetails').textContent,/15\.000 referencial/);
  assert.match($('#compareDetails').textContent,/Anillos/);
  assert.doesNotMatch($('#compareDetails').textContent,/Stock por confirmar/);
 }finally{dom.window.close();}
});
test('cached catalog keeps a cart through failed fetch, reconnects immediately and closes a retired product',async()=>{
 const {dom,w,d,$,load,rows}=fixture();try{
  const only={...rows[0],id:'taller-solo-en-cache',name:'Flor visible desde caché',referencePrice:12000};
  w.localStorage.setItem(snap,JSON.stringify({savedAt:Date.now(),row:{revision:5,products:[...rows,only]}}));
  w.localStorage.setItem(key+'-cart',JSON.stringify({'taller-solo-en-cache':1,'taller-anillo-rosado':1}));
  let attempts=0;
  w.fetch=async()=>{attempts++;if(attempts===1)throw Error('offline');return {ok:true,json:async()=>[{revision:6,products:rows}]};};
  load('app.js');load('cloud-catalog.js');
  await tick();
  assert.equal(attempts,1);
  assert.equal(d.documentElement.dataset.catalogSource,'snapshot');
  assert.equal(JSON.parse(w.localStorage.getItem(key+'-cart'))['taller-solo-en-cache'],1);
  $('#search').value='desde caché';$('#search').dispatchEvent(new w.Event('input'));
  $('[data-view="taller-solo-en-cache"]').click();assert.equal($('#productDialog').open,true);
  w.dispatchEvent(new w.Event('online'));await tick();
  assert.equal(attempts,2);
  assert.equal(d.documentElement.dataset.catalogSource,'supabase');
  assert.equal($('#productDialog').open,false);
  assert.deepEqual(JSON.parse(w.localStorage.getItem(key+'-cart')),{'taller-anillo-rosado':1});
  assert.equal(JSON.parse(w.localStorage.getItem(snap)).row.revision,6);
 }finally{dom.window.close();}
});

test('a connection recovery during a pending request retries once after it settles',async()=>{
 const {dom,w,d,load,rows}=fixture();try{
  let failFirst,attempts=0;
  w.fetch=()=>++attempts===1?new Promise((_,reject)=>{failFirst=reject;}):Promise.resolve({ok:true,json:async()=>[{revision:9,products:rows}]});
  load('app.js');load('cloud-catalog.js');
  w.dispatchEvent(new w.Event('online'));w.dispatchEvent(new w.Event('online'));
  assert.equal(attempts,1);
  failFirst(Error('initial request lost'));await tick();
  assert.equal(attempts,2);
  assert.equal(d.documentElement.dataset.catalogSource,'supabase');
 }finally{dom.window.close();}
});

test('a shared link waits for a live catalog and explains when a piece has been retired',async()=>{
 const {dom,w,$,load,rows}=fixture('https://www.camicat.cl/?pieza=taller-publicacion-retirada#coleccion');
 try{
  let resolve;
  w.fetch=()=>new Promise(r=>{resolve=r});
  load('app.js');load('catalog-companion.js');load('cloud-catalog.js');
  assert.equal($('#toast').textContent,'');
  assert.match(w.location.search,/taller-publicacion-retirada/);
  resolve({ok:true,json:async()=>[{revision:10,products:rows}]});await tick();
  assert.equal($('#productDialog').open,false);
  assert.match($('#toast').textContent,/ya no aparece en el catálogo/);
  assert.equal(w.location.search,'');assert.equal(w.location.hash,'#coleccion');
 }finally{dom.window.close();}
});

test('the welcome promotion does not display for quote-only inventory, but returns when a price is published',async()=>{
 const {dom,w,d,load,rows}=fixture();
 try{
  w.fetch=async()=>({ok:true,json:async()=>[{revision:11,products:[{...rows[0],price:12000,stock:3}]}]});
  load('app.js');
  const offers=[...d.querySelectorAll('[data-sale-promotion],[data-sale-guide]')];
  const quote=d.querySelector('[data-quote-only]');
  assert.equal(offers.length,3);assert.ok(offers.every(x=>x.hidden));assert.equal(quote.hidden,false);
  load('cloud-catalog.js');await tick();
  assert.ok(offers.every(x=>!x.hidden));assert.equal(quote.hidden,true);
 }finally{dom.window.close();}
});

test('discloses fallback and allows a manual immediate retry without losing cart data',async()=>{
 const {dom,w,$,load,rows}=fixture();
 try{
  let calls=0;
  w.fetch=async()=>{if(++calls===1)throw Error('slow connection');return {ok:true,json:async()=>[{revision:9,products:rows}]}};
  load('app.js');load('cloud-catalog.js');await tick();
  assert.equal($('#catalogConnectionNote').hidden,false);
  assert.match($('#catalogConnectionStatus').textContent,/copia del catálogo/);
  assert.equal($('#resultCount').textContent,'30 piezas');
  $('#catalogRetry').click();await tick();
  assert.equal(calls,2);assert.equal($('#catalogConnectionNote').hidden,true);
 }finally{dom.window.close();}
});

test('recently viewed uses the same category as the catalog and keeps the selected color',()=>{
 const {dom,$,load}=fixture();try{
  load('app.js');load('catalog-companion.js');
  $('[data-card-variant="taller-anillo-azul"]').click();
  $('[data-view="taller-anillo-azul"]').click();
  $('#productDialog').close();
  const recent=$('[data-recent-view="taller-anillo-azul"]');
  assert.equal(recent.querySelector('small').textContent,'Anillos');
  recent.click();
  assert.equal($('#productDetail').dataset.productId,'taller-anillo-azul');
 }finally{dom.window.close();}
});

test('agenda avoids a repeated place without suppressing a distinct address or the date',async()=>{
 const {dom,w,$,load}=fixture();try{
  load('app.js');
  $('#encuentranos').dataset.agendaOnline='true';
  w.Date=class extends Date{constructor(...args){super(...(args.length?args:['2026-12-04T01:00:00Z']));}};
  w.fetch=async()=>({ok:true,json:async()=>[
   {name:'Machalí',location:' Machalí ',starts_on:null,hours:''},
   {name:'Feria de joyas',location:'Plaza de Requínoa',starts_on:'2026-12-10',hours:'16:00'}
  ]});
  load('agenda.js');await tick();
  assert.match($('#agendaTeaser').textContent,/Feria de joyas/);
  const cards=$('#agendaCards').querySelectorAll('article');
  assert.equal(cards[0].textContent.match(/Machalí/g)?.length,1);
  assert.match(cards[0].textContent,/POR COORDINAR/);
  assert.match(cards[1].textContent,/Plaza de Requínoa/);
  assert.equal(cards[1].querySelector('time').dateTime,'2026-12-10');
 }finally{dom.window.close();}
});

test('copy link shares the exact selected colour in its crawlable product page',async()=>{
 const {dom,w,$,load}=fixture();
 try{
  let copied;
  Object.defineProperty(w.navigator,'clipboard',{configurable:true,value:{writeText:async url=>{copied=url;}}});
  load('app.js');load('catalog-companion.js');
  const first=$('[data-view="taller-anillo-rosado"]');
  first.click();
  $('#sharePiece').click();await tick();
  assert.equal(copied,'https://www.camicat.cl/pieza/taller-anillo-rosado');
  assert.equal($('#shareStatus').textContent,'Enlace copiado.');
  $('#productDialog').close();
  const swatch=$('[data-card-variant="taller-anillo-azul"]');
  swatch.click();
  $('[data-view="taller-anillo-azul"]').click();
  Object.defineProperty(w.navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('No clipboard');}}});
  $('#sharePiece').click();await tick();
  assert.equal($('#shareFallback').hidden,false);
  assert.equal($('#shareUrl').value,'https://www.camicat.cl/pieza/taller-anillo-azul');
 }finally{dom.window.close();}
});

test('product secondary actions stay together and do not display outdated copy feedback on color change',async()=>{
 const {dom,w,d,$,load}=fixture();
 try{
  let finish;
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:()=>new Promise(resolve=>{finish=resolve;})}});
  load('app.js');load('catalog-companion.js');
  $('[data-view="taller-anillo-rosado"]').click();
  const group=$('.detail-links'),whatsapp=$('#detailContact'),copy=$('#sharePiece');
  assert.equal(group.getAttribute('aria-label'),'Consultar o compartir esta pieza');
  assert.equal(whatsapp.parentElement,group);
  assert.equal(copy.parentElement,group);
  copy.click();
  $('[data-detail-variant="taller-anillo-azul"]').click();
  assert.equal($('#sharePiece'),copy);
  assert.match(new URL(whatsapp.href).searchParams.get('text'),/taller-anillo-azul/);
  finish();await tick();
  assert.equal($('#shareStatus').textContent,'');
  assert.equal($('#shareFallback').hidden,true);
 }finally{dom.window.close();}
});

test('agenda excludes past dates and empty slots but keeps today in Chile and fixed stores',async()=>{
 const {dom,w,$,load}=fixture();
 const entry=(name,starts_on,ends_on=null)=>({name,starts_on,ends_on,location:'Requínoa',hours:''});
 try{
  load('app.js');
  w.document.documentElement.dataset.camicatView='mas';
  w.Date=class extends Date{constructor(...args){super(...(args.length?args:['2026-12-04T01:00:00Z']));}};
  w.fetch=async url=>{
   assert.equal(new URL(url).searchParams.get('or'),'(starts_on.is.null,ends_on.gte.2026-12-03,and(ends_on.is.null,starts_on.gte.2026-12-03))');
   return {ok:true,json:async()=>[entry('Feria anterior','2026-12-02'),entry('Feria de varios días','2026-11-30','2026-12-03'),entry('Feria hoy','2026-12-03'),entry('Punto permanente',null)]};
  };
  load('agenda.js');await tick();
  const cards=[...$('#agendaCards').querySelectorAll('article')];
  assert.equal(cards.length,3);assert.match(cards[0].textContent,/Del 30 de noviembre de 2026 al 3 de diciembre de 2026/);assert.match(cards[1].textContent,/Feria hoy/);assert.match(cards[2].textContent,/Punto permanente/);
  assert.match($('#agendaTeaser').textContent,/Feria de varios días/);
  assert.equal($('#agendaCards').hidden,false);
  assert.equal($('[data-live-agenda]').hidden,true,'the homepage preview must stay hidden while More is open');
  assert.equal($('[data-live-agenda]').dataset.agendaReady,'true');
  assert.equal($('#agendaEmpty').hidden,true);
 }finally{dom.window.close();}
});
test('an empty agenda keeps the homepage teaser hidden and still offers a way to contact the workshop',async()=>{
 const {dom,w,$,load}=fixture();try{
  load('app.js');w.fetch=async()=>({ok:true,json:async()=>[]});load('agenda.js');await tick();
  assert.equal($('[data-live-agenda]').hidden,true);
  assert.equal($('#agendaCards').childElementCount,0);
  assert.ok($('#agendaEmpty a[href="#contacto"]'));
 }finally{dom.window.close();}
});

test('clearing search filters keeps focus on the visible results rather than the disappearing trigger',()=>{
 const {dom,w,$,load}=fixture();
 try{
  load('app.js');
  $('[data-filter="Aros"]').click();
  const clear=$('#clearCatalogFilters');
  assert.equal(clear.hidden,false);
  clear.focus();clear.click();
  assert.equal(clear.hidden,true);
  assert.equal(w.document.activeElement,$('#resultCount'));
  assert.match($('#resultCount').textContent,/30 piezas/);
 }finally{dom.window.close();}
});

test('a city with no point of sale or hours does not advertise a visit on the homepage',async()=>{
 const {dom,w,$,load}=fixture();try{
  load('app.js');
  w.fetch=async()=>({ok:true,json:async()=>[{name:'Machalí',location:'Machalí',starts_on:null,hours:''}]});
  load('agenda.js');await tick();
  assert.equal($('[data-live-agenda]').hidden,true);
  assert.notEqual($('[data-live-agenda]').dataset.agendaReady,'true');
  assert.match($('#agendaCards').textContent,/POR COORDINAR/);
  assert.ok($('#agendaCards a[href="#contacto"]'));
 }finally{dom.window.close();}
});

test('a shared link to an existing piece does not flash the seed price while the live catalogue loads',async()=>{
 const {dom,w,$,load,rows}=fixture('https://www.camicat.cl/?pieza=taller-abanico-claro#coleccion');
 try{
  let resolve;
  w.fetch=()=>new Promise(r=>{resolve=r});
  load('app.js');load('catalog-companion.js');load('cloud-catalog.js');
  assert.equal($('#productDialog').open,false);
  const next=rows.map(p=>p.id==='taller-abanico-claro'?{...p,price:16000,referencePrice:null,stock:5}:p);
  resolve({ok:true,json:async()=>[{revision:31,products:next}]});
  await tick();
  assert.equal($('#productDialog').open,true);
  assert.equal($('#productDetail').dataset.productId,'taller-abanico-claro');
  assert.match($('#productDetail .detail-price-value').textContent,/16\.000/);
 }finally{dom.window.close();}
});

test('a shared link to a saved piece still opens after the catalogue confirms it cannot connect',async()=>{
 const {dom,w,$,load}=fixture('https://www.camicat.cl/?pieza=taller-abanico-claro#coleccion');
 try{
  let reject;
  w.fetch=()=>new Promise((_,r)=>{reject=r});
  load('app.js');load('catalog-companion.js');load('cloud-catalog.js');
  assert.equal($('#productDialog').open,false);
  reject(Error('offline'));
  await tick();
  assert.equal($('#productDialog').open,true);
  assert.equal($('#catalogConnectionNote').hidden,false);
  assert.match($('#productDetail .detail-stock').textContent,/Confirma disponibilidad/);
 }finally{dom.window.close();}
});
