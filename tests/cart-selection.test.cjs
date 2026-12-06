const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {JSDOM}=require('jsdom');
const {Script}=require('node:vm');
const source=file=>readFileSync('public/'+file,'utf8');

function storefront(withCart=false,changeSeed){
 const dom=new JSDOM(source('index.html'),{url:'https://www.camicat.cl/',runScripts:'outside-only'});
 const w=dom.window,d=w.document,$=s=>d.querySelector(s);
 if(changeSeed){const seed=$('#catalogSeed');const rows=JSON.parse(seed.textContent);changeSeed(rows);seed.textContent=JSON.stringify(rows);}
 w.structuredClone=structuredClone;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 if(withCart){
  const rows=JSON.parse($('#catalogSeed').textContent).filter(p=>p.available&&p.stock!==0);
  w.localStorage.setItem('camicat-prototype-v1-cart',JSON.stringify(Object.fromEntries(rows.slice(0,15).map(p=>[p.id,1]))));
 }
 for(const file of ['app.js','checkout-quote.js'])new Script(source(file)).runInContext(dom.getInternalVMContext());
 return {dom,w,d,$};
}

test('an interrupted cart undo preserves the selection limit and explains what to do',()=>{
 const {dom,d,$}=storefront(true);
 try{
  assert.equal(d.querySelectorAll('[data-cart-item]').length,15);
  $('#cartOpen').click();
  const old=$('[data-remove]').dataset.remove;
  $('[data-remove]').click();
  assert.equal(d.querySelectorAll('[data-cart-item]').length,14);
  $('#cartDialog').close();
  const usedIds=new Set([...d.querySelectorAll('[data-cart-item]')].map(p=>p.dataset.cartItem));
  const other=[...d.querySelectorAll('#products [data-add]:enabled')].find(b=>b.dataset.add!==old&&!usedIds.has(b.dataset.add));
  assert.ok(other,'a product outside the original selection is shown');other.click();
  assert.equal(d.querySelectorAll('[data-cart-item]').length,15);
  $('#cartOpen').click();$('#cartUndoButton').click();
  assert.equal(d.querySelectorAll('[data-cart-item]').length,15);
  assert.match($('#cartUndoMessage').textContent,/15 piezas distintas/);
  assert.equal($('#checkout').hidden,true);
 }finally{dom.window.close();}
});

test('undo restores the item and its quantity when the selection still has room',()=>{
 const {dom,d,$}=storefront(true);
 try{
  $('#cartOpen').click();
  const id=$('[data-remove]').dataset.remove;
  $(`[data-qty="${id}"][data-step="1"]`).click();
  $(`[data-remove="${id}"]`).click();
  assert.equal(d.querySelectorAll('[data-cart-item]').length,14);
  $('#cartUndoButton').click();
  assert.equal(d.querySelectorAll('[data-cart-item]').length,15);
  assert.equal($(`[data-cart-quantity="${id}"]`).value,'2');
  assert.equal($('#cartUndo').hidden,true);
 }finally{dom.window.close();}
});

test('quote from the product detail retains chosen variant, quantity and local delivery without enabling payment',()=>{
 const {dom,w,$}=storefront();
 try{
  $('[data-view="taller-anillo-rosado"]').click();
  $('[data-detail-variant="taller-anillo-azul"]').click();
  $('#detailQtyMore').click();
  $('#detailAdd').click();
  assert.ok($('[data-cart-item="taller-anillo-azul"]'));
  $('[data-cart-delivery="envio"]').click();
  $('#cartQuoteCommune').value='Machalí';
  $('#cartQuoteCommune').dispatchEvent(new w.Event('change',{bubbles:true}));
  const quote=new URL($('#cartQuote').href);
  assert.equal(quote.origin,'https://wa.me');
  assert.match(quote.searchParams.get('text'),/2 × .*azul/i);
  assert.match(quote.searchParams.get('text'),/Despacho a Machalí: \$4\.000/);
  assert.equal($('#checkout').hidden,true);
  assert.equal($('#checkout').disabled,true);
 }finally{dom.window.close();}
});

test('confirmed price on consultation items shows the chosen tone without starting checkout',()=>{
 const {dom,$}=storefront(false,rows=>{for(const p of rows.filter(p=>p.groupName==='Anillos enrejados'))Object.assign(p,{tag:'Consultar disponibilidad',referencePrice:14000,stock:5});});
 try{
  const quick=$('[data-add="taller-anillo-rosado"]');
  assert.match(quick.textContent,/Consultar disponibilidad/);
  assert.match(quick.closest('.product-card').textContent,/\$14\.000/);
  assert.doesNotMatch(quick.closest('.product-card').textContent,/referencial/i);
  quick.click();assert.ok($('#productDialog').open);
  $('[data-detail-variant="taller-anillo-azul"]').click();
  assert.ok($('.detail-price-tag').hidden);
  assert.equal($('.detail-stock').textContent,'Disponibilidad por confirmar');
  assert.equal($('#detailAdd').textContent,'Consultar este color');
  const link=$('#detailContact');
  let opened=false;link.addEventListener('click',e=>{e.preventDefault();opened=true;});
  $('#detailAdd').click();
  assert.ok(opened);
  assert.match(new URL(link.href).searchParams.get('text'),/Anillo enrejado.*Azul.*14.000.*disponibilidad/);
  assert.ok($('#checkout').disabled);assert.equal($('#cartCount').textContent,'0');
 }finally{dom.window.close();}
});
