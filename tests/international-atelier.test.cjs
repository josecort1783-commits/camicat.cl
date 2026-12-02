const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{JSDOM}=require('jsdom');
const shop=readFileSync('public/index.html','utf8');
test('la portada usa la foto original sin un control de zoom aparte',()=>{
 const dom=new JSDOM(shop),d=dom.window.document;
 const picture=d.querySelector('#atelierFeaturedImage');
 assert.equal(picture.closest('button').id,'atelierFeatured');
 const seed=JSON.parse(d.querySelector('#catalogSeed').textContent);
 const piece=seed.find(p=>p.id===picture.closest('button').dataset.feature);
 assert.equal(picture.getAttribute('src'),'assets/taller/pieza-31.webp');
 assert.equal(piece.image,picture.getAttribute('src'));
 assert.equal(d.querySelector('#atelierPieceName').textContent,piece.name);
 assert.match(d.querySelector('#atelierFeatured').getAttribute('aria-label'),/Ver/);
 assert.equal(d.querySelector('#atelierMagnify,[src*="international-atelier.js"]'),null);
 dom.window.close();
});
