const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
async function setup() {
 const { workshopPhotos } = await import(pathToFileURL(path.join(root, 'public/workshop-photos.mjs')));
 const dom = new JSDOM(readFileSync(path.join(root, 'public/index.html'), 'utf8'), {url:'https://www.camicat.cl/',runScripts:'outside-only'});
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new dom.window.Event('close'));};
 dom.window.HTMLElement.prototype.scrollIntoView=function(){};
 dom.window.workshopPhotos=workshopPhotos;
 dom.window.eval(readFileSync(path.join(root, 'public/workshop-gallery.js'),'utf8').replace(/^import .*?;\n/,''));
 return {dom,doc:dom.window.document,groups:workshopPhotos};
}
test('31 real photos are available without assigning unconfirmed prices or stock',async()=>{
 const {dom,doc,groups}=await setup();
 assert.equal(groups.flatMap(x=>x.photos).length,31);
 for(const group of groups)for(const photo of group.photos){assert.ok(existsSync(path.join(root,'public',photo.src)));assert.ok(photo.zoom>=1&&photo.zoom<=2);}
 assert.equal(doc.querySelectorAll('.workshop-card').length,8);
 assert.equal([...doc.querySelectorAll('.workshop-card')].filter(x=>!x.hidden).length,4);
 doc.querySelector('#workshopShowMore').click();
 assert.equal([...doc.querySelectorAll('.workshop-card')].filter(x=>!x.hidden).length,8);
 assert.equal(doc.querySelector('#workshopShowMore').getAttribute('aria-expanded'),'true');
 assert.equal(doc.querySelectorAll('.workshop-card [data-add]').length,0);
 dom.window.close();
});
test('choosing a photo updates the full image and the WhatsApp reference without sending it',async()=>{
 const {dom,doc}=await setup();
 const card=doc.querySelector('#workshop-anillos-alambre');
 card.querySelectorAll('.workshop-thumbs button')[2].click();
 assert.equal(card.querySelector('.workshop-colour').textContent,'Turquesa');
 assert.equal(card.querySelectorAll('[aria-pressed="true"]').length,1);
 const url=new URL(card.querySelector('.workshop-consult').href);
 assert.match(url.searchParams.get('text'),/Turquesa|turquesa/);
 assert.match(url.searchParams.get('text'),/https:\/\/www.camicat.cl\/assets\/taller\/pieza-03.webp/);
 card.querySelector('.workshop-frame').click();
 assert.equal(doc.querySelector('#workshopPhotoDialog').open,true);
 assert.match(doc.querySelector('#workshopFullImage').src,/pieza-03.webp$/);
 doc.querySelector('#workshopPhotoNext').click();
 assert.equal(doc.querySelector('#workshopPhotoPosition').textContent,'4 / 4');
 assert.match(doc.querySelector('#workshopFullImage').src,/pieza-04.webp$/);
 doc.querySelector('#workshopPhotoNext').click();
 assert.equal(doc.querySelector('#workshopPhotoPosition').textContent,'1 / 4');
 doc.querySelector('#workshopPhotoClose').click();
 assert.equal(doc.querySelector('#workshopPhotoDialog').open,false);
 dom.window.close();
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
