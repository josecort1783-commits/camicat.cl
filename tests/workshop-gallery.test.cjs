const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
function storefront(){
 const dom=new JSDOM(readFileSync(path.join(root,'public/index.html'),'utf8'),{url:'https://www.camicat.cl/',runScripts:'outside-only'}),w=dom.window;
 w.structuredClone=structuredClone;w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};for(const file of ['app.js','checkout-quote.js'])new (require('node:vm').Script)(readFileSync(path.join(root,'public',file),'utf8'),{filename:file}).runInContext(dom.getInternalVMContext());return dom;
}
test('the legacy admin seed stays compatible and the storefront backup has 30 real designs',()=>{
 const items=JSON.parse(readFileSync(path.join(root,'public/catalog-real.json'),'utf8')),admin=JSON.parse(readFileSync(path.join(root,'admin-src/src/seed.json'),'utf8'));
 assert.deepEqual(items,admin);assert.equal(items.length,26);assert.ok(items.every(p=>p.price===0&&p.stock===null));
 const images=items.flatMap(p=>[p.image,...p.gallery]);assert.equal(new Set(images).size,31);for(const image of images)assert.ok(existsSync(path.join(root,'public',image)));
 const dom=storefront();try{const d=dom.window.document;assert.equal(d.querySelector('#workshopPhotoGrid'),null);assert.equal(d.querySelector('#resultCount').textContent,'30 piezas');const fallback=JSON.parse(d.querySelector('#catalogSeed').textContent);assert.equal(fallback.length,85);assert.equal(new Set(fallback.flatMap(p=>[p.image,...(p.gallery||[])])).size,90);assert.ok(fallback.every(p=>p.price===0&&p.stock===null));assert.ok(d.querySelector('.quick-add[data-add]:not([disabled])'));assert.match(d.querySelector('#products').textContent,/referencial/);}finally{dom.window.close();}
});
test('real photos switch and unpriced stock enters a quote, without a fake price or Webpay',()=>{
 const dom=storefront();try{
  const d=dom.window.document;
  d.querySelector('[data-view="taller-abanico-claro"]').click();
  assert.equal(d.querySelector('#detailAdd').disabled,false);assert.equal(d.querySelectorAll('.detail-gallery button').length,2);
  d.querySelectorAll('.detail-gallery button')[1].click();assert.match(d.querySelector('.detail-photo img').src,/pieza-13.webp$/);
  d.querySelector('#detailAdd').click();assert.equal(d.querySelector('#cartCount').textContent,'1');
  assert.equal(d.querySelector('#checkout').hidden,true);assert.equal(d.querySelector('#checkout').disabled,true);
  assert.equal(d.querySelector('#cartTotal').textContent,'Por cotizar');assert.match(d.querySelector('#cartItems').textContent,/referencial/);assert.doesNotMatch(d.querySelector('#cartItems').textContent,/\$0/);
  const quote=new URL(d.querySelector('#cartQuote').href);assert.equal(quote.href.split('?')[0],'https://wa.me/56979647238');
  assert.match(quote.searchParams.get('text'),/1 × Aros de abanico claros: \$12\.000 referencial c\/u \(precio por confirmar\)/);
  d.querySelector('[data-step="1"]').click();assert.match(new URL(d.querySelector('#cartQuote').href).searchParams.get('text'),/2 × Aros de abanico claros/);
 }finally{dom.window.close();}
});
test('3D fit keeps the complete rotating bounding sphere inside portrait and landscape views',async()=>{
 const {jewelryFitDistance}=await import(pathToFileURL(path.join(root,'public/jewel-view-math.mjs')));
 const T=await import(pathToFileURL(path.join(root,'public/vendor/three.module.js')));
 const {createJewelryModels}=await import(pathToFileURL(path.join(root,'public/jewel-models.mjs')));
 const models=createJewelryModels(T);
 for(const name of ['earrings','necklace','bracelet','ring']){
  const model=models.make(name),sphere=new T.Box3().setFromObject(model).getBoundingSphere(new T.Sphere());
  assert.ok(sphere.radius>0&&Number.isFinite(sphere.radius));
  for(const aspect of [.55,.8,1,1.8]){
   const distance=jewelryFitDistance(sphere.radius,aspect),halfV=35*Math.PI/360,halfH=Math.atan(Math.tan(halfV)*aspect);
   assert.ok(Math.asin(sphere.radius/distance)<Math.min(halfV,halfH));
  }
  model.traverse(mesh=>{if(mesh.isMesh)mesh.geometry.dispose();});
 }
 assert.throws(()=>jewelryFitDistance(2,0),RangeError);
 assert.throws(()=>jewelryFitDistance(NaN,1),RangeError);
});
