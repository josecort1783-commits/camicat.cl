const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{JSDOM}=require('jsdom');
const source=readFileSync('public/camicat-measurement.js','utf8');
function browser({provider='vercel',path='/',referrer,gpc=false,initial,meta={}}={}){
 const dom=new JSDOM('<!doctype html><html><head></head><body><a href="#coleccion">Catálogo</a><section id="coleccion"></section><footer></footer></body></html>',{url:'https://www.camicat.cl'+path,runScripts:'outside-only',...(referrer?{referrer}:{})});
 const w=dom.window,d=w.document;
 Object.defineProperty(d,'currentScript',{value:{dataset:{measurementProvider:provider,...meta}}});
 Object.defineProperty(w.navigator,'globalPrivacyControl',{value:gpc});
 if(initial)w.localStorage.setItem('camicat-analytics-choice-v1',initial);
 w.eval(source);
 function click(text){[...d.querySelectorAll('button')].find(b=>b.textContent===text).click();}
 const queue=()=>[...(w.vaq||[])].map(args=>Array.from(args));
 return {dom,w,d,click,queue};
}
test('consent is separate, optional, reversible and prior to loading Vercel',()=>{
 const b=browser();try{
  b.w.CamicatMeasurement.product('jewelry_view','aro-azul','Aros');
  assert.equal(b.d.querySelector('script'),null);assert.equal(b.queue().length,0);
  b.click('No medir');assert.equal(b.w.localStorage.getItem('camicat-analytics-choice-v1'),'no');assert.equal(b.d.querySelector('script'),null);
  b.click('Aceptar medición');
  assert.equal(b.d.querySelector('script').getAttribute('src'),'/_vercel/insights/script.js');
  const beforeSend=b.queue()[0][1];
  assert.equal(beforeSend({url:'https://www.camicat.cl/?no=registrar#seccion'}).url,'https://www.camicat.cl/');
  assert.equal(beforeSend({url:'https://www.camicat.cl/pagar.html'}),null);
  b.click('No medir');assert.equal(beforeSend({url:'https://www.camicat.cl/'}),null);
  b.w.CamicatMeasurement.request('quote_requested','catalogo');assert.equal(b.queue().length,1);
 }finally{b.w.close();}
});
test('standalone visits use exact public SKU and category and strip query parameters',()=>{
 for(const [path,meta,name,data] of [
  ['/categoria/aros',{measurementPath:'/categoria/aros',measurementCategory:'Aros'},'category_open',{category:'Aros'}],
  ['/pieza/aro-azul',{measurementPath:'/pieza/aro-azul',measurementCategory:'Aros',measurementSku:'aro-azul'},'jewelry_view',{sku:'aro-azul',category:'Aros'}]
 ]){
  const b=browser({path:path+'?privado=secret#anchor',initial:'yes',meta,referrer:'https://www.camicat.cl/categoria/aros'});try{
   assert.deepEqual(JSON.parse(JSON.stringify(b.queue().slice(1))),[['event',{name,data}]]);
   const beforeSend=b.queue()[0][1];
   assert.equal(beforeSend({url:'https://www.camicat.cl'+path+'?x=secret'}).url,'https://www.camicat.cl'+path);
   assert.equal(beforeSend({url:'https://www.camicat.cl/pedidos.html'}),null);
  }finally{b.w.close();}
 }
});
test('pages-only mode never calls custom events and accepts a same-origin dashboard script path',()=>{
 const b=browser({provider:'vercel-pages',initial:'yes',meta:{measurementScript:'/abc-123/script.js'}});
 try{
  assert.equal(b.d.querySelector('script').getAttribute('src'),'/abc-123/script.js');
  b.w.CamicatMeasurement.category('Aros');assert.equal(b.queue().length,1);
  const beforeSend=b.queue()[0][1];
  assert.ok(beforeSend({type:'pageview',url:'https://www.camicat.cl/'}));
  assert.equal(beforeSend({type:'event',url:'https://www.camicat.cl/'}),null);
 }finally{b.w.close();}
 const off=browser({initial:'yes',meta:{measurementScript:'//abc.invalid/script.js'}});
 try{assert.equal(off.d.querySelector('script'),null);}finally{off.w.close();}
});
test('the standalone CTA does not double-count opening the same selected SKU',()=>{
 const b=browser({path:'/?pieza=aro-azul#coleccion',initial:'yes',referrer:'https://www.camicat.cl/pieza/aro-azul'});
 try{
  const m=b.w.CamicatMeasurement;
  m.product('jewelry_view','aro-azul','Aros');assert.equal(b.queue().length,1);
  m.product('jewelry_view','aro-azul','Aros');assert.equal(b.queue().length,2);
 }finally{b.w.close();}
});
test('server emits opt-in metadata only on canonical public surfaces, preserving public-only CSP',async()=>{
 const {renderSeo}=await import('../server/catalog-seo.mjs');
 const rows=[{id:'aro-azul',name:'Aros azules',category:'Aros',visible:true,available:true,image:'assets/taller/pieza-31.webp'}];
 for(const [path,pattern] of [
  ['/categoria/aros',/data-measurement-provider="off" data-measurement-path="\/categoria\/aros" data-measurement-category="Aros"/],
  ['/pieza/aro-azul',/data-measurement-provider="off" data-measurement-path="\/pieza\/aro-azul" data-measurement-category="Aros" data-measurement-sku="aro-azul"/]
 ]){
  const response=await renderSeo(path,()=>rows);
  assert.equal(response.status,200);
  assert.match(response.body,pattern);
  assert.match(response.headers['Content-Security-Policy'],/script-src 'self'; connect-src 'self'/);
 }
 for(const path of ['/admin','/pagar.html','/pedidos.html','/pieza/no-existe','/sitemap-catalogo.xml']){
  assert.doesNotMatch((await renderSeo(path,()=>rows)).body,/camicat-measurement/);
 }
});
test('tracking stays off when owner disabled it, page is private, GPC is enabled or referrer contains unsafe data',()=>{
 for(const options of [{provider:'off'},{path:'/pagar.html#token'},{path:'/pedidos.html'},{path:'/admin'},{gpc:true},{referrer:'https://example.invalid/unsafe-path'},{referrer:'https://www.camicat.cl/?x=email'}]){
  const b=browser({...options,initial:'yes'});try{assert.equal(b.d.querySelector('script'),null);assert.equal(b.queue().length,0);}finally{b.w.close();}
 }
});
test('funnel only emits allowlisted public category, chosen SKU and intermediate checkout/quote',()=>{
 const b=browser({initial:'yes'});try{
  const m=b.w.CamicatMeasurement;
  m.product('jewelry_view','aro-azul','Aros');
  m.product('variant_select','aro-verde','Aros');
  m.product('cart_add','aro-verde','Aros');
  m.product('jewelry_view','cliente@example.invalid','Aros');
  m.product('jewelry_view','sku', 'nombre despejado');
  m.product('purchase','aro-verde','Aros');
  m.category('Anillos');m.category('private search term');
  for(let i=0;i<2;i++)b.d.querySelector('a').dispatchEvent(new b.w.MouseEvent('click',{bubbles:true,cancelable:true}));
  m.request('quote_requested','personalizada');m.request('checkout_ready','catalogo');m.request('confirmed_paid','catalogo');
  const entries=JSON.parse(JSON.stringify(b.queue().slice(1)));
  assert.deepEqual(entries,[
   ['event',{name:'jewelry_view',data:{sku:'aro-azul',category:'Aros'}}],
   ['event',{name:'variant_select',data:{sku:'aro-verde',category:'Aros'}}],
   ['event',{name:'cart_add',data:{sku:'aro-verde',category:'Aros'}}],
   ['event',{name:'category_open',data:{category:'Anillos'}}],
   ['event',{name:'catalog_open',data:{}}],
   ['event',{name:'quote_requested',data:{kind:'personalizada'}}],
   ['event',{name:'checkout_ready',data:{kind:'catalogo'}}]
  ]);
 }finally{b.w.close();}
});
