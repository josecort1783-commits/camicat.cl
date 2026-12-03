const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {JSDOM}=require('jsdom');
const source=(file)=>readFileSync('public/'+file,'utf8');
const storefront=()=>{
 const dom=new JSDOM(source('index.html'),{url:'https://www.camicat.cl/',runScripts:'outside-only'});
 const {window:w}=dom,d=w.document,seed=d.querySelector('#catalogSeed'),rows=JSON.parse(seed.textContent);
 const variants={
  'taller-anillo-rosado':{groupName:'Anillos enrejados',colorName:'Rosado',price:10000,stock:5},
  'taller-anillo-azul':{groupName:'Anillos enrejados',colorName:'Azul',price:12000,stock:1},
  'taller-anillo-verde':{groupName:'Anillos enrejados',colorName:'Verde',price:12000,stock:0},
 };
 for(const row of rows)Object.assign(row,variants[row.id]);
 seed.textContent=JSON.stringify(rows);
 w.structuredClone=structuredClone;
 w.HTMLDialogElement.prototype.showModal=function(){if(this.open)throw Error('already open');this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 w.eval(source('app.js'));
 return dom;
};
test('catalog card groups explicit colors and adds the selected SKU without collapsing inventory',()=>{
 const dom=storefront();try{
  const d=dom.window.document;
  assert.equal(d.querySelector('#resultCount').textContent,'30 piezas');
  const card=d.querySelector('[data-card-variant="taller-anillo-azul"]').closest('.product-card');
  assert.equal(card.querySelector('h3').textContent,'Anillos enrejados');
  assert.equal(card.querySelectorAll('[data-card-variant]').length,4);
  assert.match(card.querySelector('img').src,/pieza-01\.webp$/);
  card.querySelector('[data-card-variant="taller-anillo-azul"]').click();
  const selected=d.querySelector('[data-card-variant="taller-anillo-azul"]');
  assert.equal(d.activeElement,selected);
  assert.equal(selected.getAttribute('aria-pressed'),'true');
  const updated=selected.closest('.product-card');
  assert.equal(updated,card,'variant selection updates the card in place');
  assert.match(updated.querySelector('img').src,/pieza-02\.webp$/);
  assert.match(updated.querySelector('.product-meta b').textContent,/12\.000/);
  updated.querySelector('[data-add]').click();
  assert.ok(d.querySelector('#cartItems [data-cart-item="taller-anillo-azul"]'));
  assert.equal(d.querySelector('#cartCount').textContent,'1');
  updated.querySelector('[data-add]').click();
  assert.equal(d.querySelector('#cartCount').textContent,'1');
  d.querySelector('[data-card-variant="taller-anillo-verde"]').click();
  assert.equal(d.querySelector('[data-add="taller-anillo-verde"]').disabled,true);
 }finally{dom.window.close();}
});
test('product dialog changes real photo and SKU without reopening; color search gives one group',()=>{
 const dom=storefront();try{
  const d=dom.window.document;
  d.querySelector('[data-view="taller-anillo-rosado"]').click();
  assert.equal(d.querySelector('#detailProductTitle').textContent,'Anillos enrejados');
  const stage=d.querySelector('.detail-photo'),gallery=d.querySelector('.detail-gallery'),button=d.querySelector('[data-detail-variant="taller-anillo-azul"]');
  assert.ok(!d.querySelector('#productDetail [data-full-photo],#productDetail .detail-facts'));
  button.click();
  assert.equal(d.querySelector('.detail-photo'),stage);
  assert.equal(d.querySelector('.detail-gallery'),gallery);
  assert.equal(d.querySelector('#productDetail .detail-stock').textContent,'Última unidad');
  assert.equal(d.querySelector('#detailAdd').textContent,'Agregar al carrito');
  const selected=d.querySelector('[data-detail-variant="taller-anillo-azul"]');
  assert.equal(selected,button);
  assert.equal(selected.getAttribute('aria-pressed'),'true');
  assert.match(d.querySelector('.detail-photo img').src,/pieza-02\.webp$/);
  d.querySelector('#detailAdd').click();
  assert.ok(d.querySelector('#cartItems [data-cart-item="taller-anillo-azul"]'));
  d.querySelector('#search').value='enrejados azul';
  d.querySelector('#search').dispatchEvent(new dom.window.Event('input'));
  assert.equal(d.querySelector('#resultCount').textContent,'1 pieza');
  assert.equal(d.querySelector('#products [data-add]').dataset.add,'taller-anillo-azul');
 }finally{dom.window.close();}
});
test('quantity picker adds exact units of the selected color, respects remaining stock and resets on color change',()=>{
 const dom=storefront();try{
  const d=dom.window.document;
  const $=sel=>d.querySelector(sel);
  $('[data-view="taller-anillo-rosado"]').click();
  assert.equal($('.detail-stock').textContent,'5 unidades disponibles');
  assert.equal($('#detailQtyLess').disabled,true);
  for(let i=0;i<6;i++)$('#detailQtyMore').click();
  assert.equal($('#detailQuantity').textContent,'5');
  assert.equal($('#detailQtyMore').disabled,true);
  $('#detailQtyLess').click();
  assert.equal($('#detailQuantity').textContent,'4');
  $('[data-detail-variant="taller-anillo-azul"]').click();
  assert.equal($('#detailQuantity').textContent,'1');
  assert.equal($('#detailQtyMore').disabled,true);
  $('[data-detail-variant="taller-anillo-verde"]').click();
  assert.equal($('.detail-quantity').hidden,true);
  assert.equal($('#detailAdd').disabled,true);
  $('[data-detail-variant="taller-anillo-rosado"]').click();
  assert.equal($('#detailQuantity').textContent,'1');
  $('#detailQtyMore').click();$('#detailQtyMore').click();
  $('#detailAdd').click();
  assert.equal($('[data-cart-quantity="taller-anillo-rosado"]').value,'3');
  $('#cartDialog').close();
  $('[data-view="taller-anillo-rosado"]').click();
  for(let i=0;i<3;i++)$('#detailQtyMore').click();
  assert.equal($('#detailQuantity').textContent,'2');
  $('#detailAdd').click();
  assert.equal($('[data-cart-quantity="taller-anillo-rosado"]').value,'5');
  $('#cartDialog').close();
  $('[data-view="taller-anillo-rosado"]').click();
  assert.equal($('#detailAdd').disabled,true);
  assert.match($('.detail-quantity-note').textContent,/máximo/);
 }finally{dom.window.close();}
});
