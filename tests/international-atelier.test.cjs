const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{JSDOM}=require('jsdom');
const shop=readFileSync('public/index.html','utf8');
test('la portada usa la foto original sin un control de zoom aparte',()=>{
 const dom=new JSDOM(shop),d=dom.window.document;
 const picture=d.querySelector('#atelierFeaturedImage');
 assert.equal(picture.closest('button').id,'atelierFeatured');
 assert.match(picture.getAttribute('src'),/^assets\/(?:taller\/pieza-|joya-)\d+\.webp$/);
 assert.match(d.querySelector('#atelierFeatured').getAttribute('aria-label'),/Ver/);
 assert.equal(d.querySelector('#atelierMagnify,[src*="international-atelier.js"]'),null);
 dom.window.close();
});
