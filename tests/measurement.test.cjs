const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{JSDOM}=require('jsdom');
const source=readFileSync('public/camicat-measurement.js','utf8');
function browser({provider='vercel',path='/',referrer,gpc=false,initial}={}){
 const dom=new JSDOM('<!doctype html><html><head></head><body><a href="#coleccion">Catálogo</a><section id="coleccion"></section><footer></footer></body></html>',{url:'https://www.camicat.cl'+path,runScripts:'outside-only',...(referrer?{referrer}:{})});
 const w=dom.window,d=w.document;
 Object.defineProperty(d,'currentScript',{value:{dataset:{measurementProvider:provider}}});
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
