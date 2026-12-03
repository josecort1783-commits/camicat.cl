const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),vm=require('node:vm'),{JSDOM}=require('jsdom');
const families=[
 {id:'taller-argollas-boton-claro-surtidos',name:'Argollas con botón claro · Tonos surtidos',image:'assets/taller/pieza-92.webp'},
 {id:'taller-semicirculos-cuentas-surtidos',name:'Aros semicirculares de cuentas surtidas',image:'assets/taller/pieza-57.webp'},
 {id:'taller-flores-cuentas-surtidas',name:'Aros flor de cuentas de colores',image:'assets/taller/pieza-58.webp'}
].map(row=>({...row,category:'Aros',price:0,referencePrice:12000,stock:5,available:true,visible:true,description:'Tonos surtidos',gallery:[]}));
test('three assortments expand to exact stable SKUs, and keep archived originals and owners’ edits',async()=>{
 const {expandPhotographedAssortments}=await import('../scripts/assortment-tone-catalog.mjs');
 const source=structuredClone(families),output=expandPhotographedAssortments(source);
 assert.deepEqual(source,families);assert.equal(output.length,13);
 assert.equal(output.filter(p=>p.groupName).length,10);
 for(const f of source){
  const archive=output.find(p=>p.id===f.id),tones=output.filter(p=>p.id.startsWith(f.id+'-'));
  assert.deepEqual(archive,{...f,visible:false});
  assert.ok(tones.every(p=>p.stock===null&&p.referencePrice===f.referencePrice&&p.price===0&&p.image===f.image&&p.name.endsWith(p.colorName)));
  assert.equal(new Set(tones.map(t=>t.id)).size,tones.length);
 }
 const last=output.at(-1);last.stock=12;last.price=13000;
 assert.deepEqual(expandPhotographedAssortments(output),output);
 assert.throws(()=>expandPhotographedAssortments(output.slice(0,-1)),/partial/);
 const ambiguous=structuredClone(source);ambiguous[0].price=1000;
 assert.throws(()=>expandPhotographedAssortments(ambiguous),/changed assortment/);
});
test('shared photo color choices remain explicit on cards, and cart and WhatsApp preserve exactly one chosen color per item',async()=>{
 const {expandPhotographedAssortments}=await import('../scripts/assortment-tone-catalog.mjs');
 const dom=new JSDOM(readFileSync('public/index.html','utf8'),{url:'https://www.camicat.cl/',runScripts:'outside-only'}),w=dom.window,d=w.document,$=s=>d.querySelector(s);
 try{
  $('#catalogSeed').textContent=JSON.stringify(expandPhotographedAssortments(families).filter(p=>p.visible));
  w.structuredClone=structuredClone;w.matchMedia=()=>({matches:true,addEventListener(){}});w.HTMLElement.prototype.scrollIntoView=function(){};
  w.HTMLDialogElement.prototype.showModal=function(){if(this.open)throw Error('dialog open');this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  for(const file of ['app.js','checkout-quote.js'])new vm.Script(readFileSync('public/'+file,'utf8'),{filename:file}).runInContext(dom.getInternalVMContext());
  assert.equal($('#resultCount').textContent,'3 piezas');
  assert.equal(d.querySelectorAll('[data-card-variant]').length,10);
  const colorid=families[0].id+'-morado',morado=$('[data-card-variant="'+colorid+'"]');
  const card=morado.closest('article');
  assert.match(card.textContent,/Foto compartida · disponibilidad por confirmar/);
  const photo=card.querySelector('img'),observe=new w.MutationObserver(()=>{});
  observe.observe(photo,{attributes:true,attributeFilter:['src']});
  morado.click();assert.equal(morado.getAttribute('aria-pressed'),'true');
  assert.equal(observe.takeRecords().length,0);
  observe.disconnect();
  assert.equal(card.querySelector('.catalog-variant-caption strong').textContent,'Morado');
  assert.match(card.querySelector('img').src,/pieza-92\.webp$/);
  assert.match(morado.querySelector('span').getAttribute('style'),/#72529b/);
  card.querySelector('.quick-add').click();
  const transparent=families[2].id+'-transparente-centro-azul-oscuro';
  const control=$('[data-card-variant="'+transparent+'"]');
  assert.match(control.querySelector('span').getAttribute('style'),/radial-gradient/);
  control.click();control.closest('article').querySelector('.product-view').click();
  assert.equal($('#productDetail .detail-stock').textContent,'Disponibilidad por confirmar');
  assert.equal($('#detailAdd').textContent,'Añadir a cotización');
  assert.match(new URL($('#detailContact').href).searchParams.get('text'),/Transparente con centro azul oscuro/);
  $('#detailAdd').click();
  assert.equal(d.querySelectorAll('#cartItems [data-cart-item]').length,2);
  assert.match($('#cartItems').textContent,/Argollas con botón claro · Morado/);
  assert.match($('#cartItems').textContent,/Aros flor de cuentas · Transparente con centro azul oscuro/);
  assert.equal($('#checkout').hidden,true);
  assert.equal($('#cartTotal').textContent,'Por cotizar');
  const message=new URL($('#cartQuote').href).searchParams.get('text');
  assert.match(message,/Argollas con botón claro · Morado: \$12\.000 referencial c\/u/);
  assert.match(message,/Aros flor de cuentas · Transparente con centro azul oscuro/);
  assert.doesNotMatch(message,/\$0|Fucsia/);
  $('#search').value='argollas morAdO';$('#search').dispatchEvent(new w.Event('input'));
  assert.equal($('#resultCount').textContent,'1 pieza');
  assert.match($('#products').textContent,/Color: Morado/);
  $('#availableOnly').checked=true;$('#availableOnly').dispatchEvent(new w.Event('change'));
  assert.equal($('#resultCount').textContent,'0 piezas');
 }finally{dom.window.close();}
});
