const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{JSDOM}=require('jsdom');
function setup(facts=null,otherFacts=null){
 const dom=new JSDOM(readFileSync('public/index.html','utf8'),{url:'https://www.camicat.cl/',runScripts:'outside-only'}),w=dom.window,d=w.document,$=id=>d.getElementById(id);
 const seed=JSON.parse(readFileSync('admin-src/tests/fixtures/legacy-catalog.json','utf8'));if(facts)Object.assign(seed[0],facts);if(otherFacts)Object.assign(seed[1],otherFacts);$('catalogSeed').textContent=JSON.stringify(seed);
 w.structuredClone=structuredClone;w.matchMedia=()=>({matches:true,addEventListener(){}});w.requestAnimationFrame=fn=>{fn();return 1};w.HTMLElement.prototype.scrollIntoView=function(){};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};
 for(const file of ['app.js','checkout-quote.js','custom-jewel.js'])new (require('node:vm').Script)(readFileSync('public/'+file,'utf8'),{filename:file}).runInContext(dom.getInternalVMContext());
 return {dom,w,d,$};
}
test('la ficha compacta muestra disponibilidad sin inventar materiales y conserva la consulta',()=>{
 const t=setup(),{$,d}=t;try{
  d.querySelector('[data-view="flor-verde"]').click();assert.equal($('productDialog').open,true);
  const text=$('productDetail').textContent;assert.match(text,/Disponible/);assert.doesNotMatch(text,/Consulta al taller|Ampliar foto/);assert.doesNotMatch(text,/Plata 925|hipoalergénic/);
  const url=new URL($('detailContact').href);assert.equal(url.hostname,'wa.me');assert.match(url.searchParams.get('text'),/flor-verde/);assert.match(url.searchParams.get('text'),/Flor Esmeralda/);
 }finally{t.dom.window.close()}
});
test('la piedra confirmada se muestra como texto y agregar conserva el precio',()=>{
 const t=setup({stoneName:'Cuarzo <b>prueba</b>',material:'Alambre de prueba',dimensions:'3 cm',care:'Cuidado de prueba',variants:'Tono de prueba',delivery:'Condición de prueba',stock:2}),{$,d}=t;try{
  d.querySelector('[data-view="flor-verde"]').click();assert.match($('productDetail').textContent,/Piedra: Cuarzo <b>prueba<\/b>/);assert.equal(d.querySelector('.detail-stone b,.detail-facts'),null);assert.match($('productDetail').textContent,/Material: Alambre de prueba · Medida: 3 cm/);assert.match($('productDetail').querySelector('.detail-order-note').textContent,/Entrega: Condición de prueba/);
  $('detailAdd').click();assert.equal($('cartDialog').open,true);assert.equal($('cartCount').textContent,'1');assert.match($('cartTotal').textContent,/14.990/);
  $('checkout').click();$('customer').value='Cliente de prueba';$('customerEmail').value='cliente@example.invalid';$('checkoutEmailConsent').checked=true;
  $('orderForm').dispatchEvent(new t.w.Event('submit',{cancelable:true}));assert.equal($('checkoutReview').hidden,false);
  const link=new URL($('contactOrder').href),message=link.searchParams.get('text');assert.equal(link.hostname,'wa.me');assert.match(message,/Flor Esmeralda/);assert.match(message,/Aún no he pagado/);assert.match(message,/Retiro: punto y horario por coordinar/);
 }finally{t.dom.window.close()}
});
test('la compra pide dirección solo para envío y no avanza con datos incompletos',()=>{
 const t=setup(),{$,d,w}=t;try{
  d.querySelector('[data-add="flor-dorada"]').click();$('checkout').click();$('orderForm').dispatchEvent(new w.Event('submit',{cancelable:true}));assert.equal($('checkoutReview').hidden,true);
  const shipping=d.querySelector('input[name="deliveryMode"][value="envio"]');shipping.checked=true;shipping.dispatchEvent(new w.Event('change'));assert.equal($('addressFields').hidden,false);assert.equal($('customerCommune').required,true);
  const pickup=d.querySelector('input[name="deliveryMode"][value="retiro"]');pickup.checked=true;pickup.dispatchEvent(new w.Event('change'));assert.equal($('addressFields').hidden,true);assert.equal($('customerCommune').required,false);
 }finally{t.dom.window.close()}
});
test('personalizar permite orientación, conserva la idea al volver y prepara WhatsApp sin enviarlo',()=>{
 const t=setup(),{$,d,w}=t;try{
  const piece=d.querySelector('input[name="customPiece"][value="guide"]');piece.checked=true;piece.dispatchEvent(new w.Event('change',{bubbles:true}));$('customIdea').value='Una flor pequeña verde';
  $('customJewelForm').dispatchEvent(new w.Event('submit',{cancelable:true}));assert.equal($('customQuoteReview').hidden,false);assert.match($('customQuoteSummary').textContent,/necesito orientación/);
  const link=new URL($('customWhatsApp').href);assert.equal(link.hostname,'wa.me');assert.match(link.searchParams.get('text'),/Una flor pequeña verde/);assert.match(link.searchParams.get('text'),/materiales disponibles, el precio y el plazo/);
  $('customEditQuote').click();assert.equal($('customJewelForm').hidden,false);assert.equal($('customIdea').value,'Una flor pequeña verde');assert.equal($('customWhatsApp').hasAttribute('href'),false);
 }finally{t.dom.window.close()}
});

test('el checkout suma solo el despacho local al total y conserva la cotización fuera de la zona',()=>{
 const t=setup({stock:5}),{$,d,w}=t;try{
  d.querySelector('[data-add="flor-verde"]').click();$('checkout').click();$('customer').value='Cliente de prueba';
  $('customerEmail').value='cliente@example.invalid';$('checkoutEmailConsent').checked=true;
  const shipping=d.querySelector('input[name="deliveryMode"][value="envio"]');shipping.checked=true;shipping.dispatchEvent(new w.Event('change'));
  $('customerAddress').value='Av. de prueba 100';$('customerCommune').value='  MACHALI\u0301  ';$('customerRegion').value='Libertador General Bernardo O’Higgins';
  $('customerRegion').dispatchEvent(new w.Event('change'));
  assert.match($('orderShipping').textContent,/4.000/);assert.match($('orderTotal').textContent,/18.990/);
  $('orderForm').dispatchEvent(new w.Event('submit',{cancelable:true}));assert.equal($('checkoutReview').hidden,false);assert.match($('reviewTotals').textContent,/18.990/);assert.equal($('requestCatalogOrder').textContent,'Continuar al pago');
  $('editCheckout').click();$('customerCommune').value='Rancagua';$('customerRegion').value='Metropolitana de Santiago';$('customerRegion').dispatchEvent(new w.Event('change'));
  $('orderForm').dispatchEvent(new w.Event('submit',{cancelable:true}));assert.match($('reviewTotals').textContent,/Por confirmar/);assert.equal($('requestCatalogOrder').textContent,'Registrar pedido');
 }finally{t.dom.window.close();}
});

test('una selección mixta cotiza todos los colores y permite pagar solo tras quitar las piezas sin precio',()=>{
 const t=setup({stock:2,price:0}),{$,d,w}=t;try{
  d.querySelector('[data-add="flor-verde"]').click();
  d.querySelector('[data-add="flor-dorada"]').click();
  assert.equal($('checkout').hidden,true);assert.equal($('cartTotal').textContent,'Por cotizar');
  assert.equal($('cartSubtotalLabel').textContent,'Piezas con precio');assert.match($('subtotal').textContent,/\d/);
  const message=new URL($('cartQuote').href).searchParams.get('text');
  assert.match(message,/Flor Esmeralda: precio por confirmar/);assert.match(message,/Subtotal de piezas con precio publicado/);assert.doesNotMatch(message,/\$0/);
  d.querySelector('[data-remove="flor-verde"]').click();
  assert.equal($('checkout').hidden,false);assert.equal($('checkout').disabled,false);assert.equal($('cartQuote').hidden,true);
  assert.equal($('cartQuote').hasAttribute('href'),false);
 }finally{w.close();}
});

test('una pieza sin stock no se agrega aunque su precio esté pendiente',()=>{
 const t=setup({stock:0,price:0}),{$,d,w}=t;try{
  const button=d.querySelector('[data-add="flor-verde"]');
  assert.equal(button.disabled,true);button.click();assert.equal($('cartCount').textContent,'0');assert.equal($('cartQuote').hidden,true);
 }finally{w.close();}
});

test('la referencia informa en la ficha y cotización, pero no reemplaza el precio de pago',()=>{
 const t=setup({stock:4,price:0,referencePrice:15000}),{$,d,w}=t;try{
  const button=d.querySelector('[data-add="flor-verde"]');
  assert.match(button.closest('.product-card').textContent,/15.000 referencial/);
  button.click();button.click();
  assert.match($('cartItems').textContent,/15.000 referencial c\/u/);assert.match($('cartReferenceSubtotal').textContent,/30.000/);
  assert.equal($('cartTotal').textContent,'Por cotizar');assert.equal($('subtotal').textContent,'Por cotizar');
  assert.equal($('checkout').disabled,true);assert.equal($('checkout').hidden,true);
  assert.match(new URL($('cartQuote').href).searchParams.get('text'),/2 × Flor Esmeralda: \$15.000 referencial c\/u \(precio por confirmar\)/);
 }finally{w.close();}
});

test('el presupuesto y el orden usan valores referenciales sin convertirlos en cobros',()=>{
 const t=setup({price:0,referencePrice:12000}),{$,d,w}=t;
 try{
  assert.equal($('budgetReferenceHint').hidden,false);
  $('maxPrice').value='12000';$('maxPrice').dispatchEvent(new w.Event('input'));
  assert.ok(d.querySelector('[data-add="flor-verde"]'));
  assert.equal(d.querySelector('[data-add="flor-dorada"]'),null);
  assert.match($('budgetLabel').textContent,/12.000/);
  $('maxPrice').value='11000';$('maxPrice').dispatchEvent(new w.Event('input'));
  assert.equal(d.querySelector('[data-add="flor-verde"]'),null);
  $('budgetReset').click();$('sort').value='asc';$('sort').dispatchEvent(new w.Event('change'));
  const cards=[...d.querySelectorAll('#products [data-add]')].map(b=>b.dataset.add);
  assert.ok(cards.indexOf('flor-verde')>=0&&cards.indexOf('flor-verde')<cards.indexOf('flor-dorada'));
  d.querySelector('[data-add="flor-verde"]').click();
  assert.equal($('checkout').hidden,true);assert.match($('cartTotal').textContent,/Por cotizar/);
 }finally{t.dom.window.close();}
});

test('editar cantidad conserva el nodo enfocado y limita el dato sin reconstruir el carrito',()=>{
 const t=setup({stock:5,price:0,referencePrice:15000}),{$,d,w}=t;try{
  d.querySelector('[data-add="flor-verde"]').click();$('cartOpen').click();
  const qty=d.querySelector('[data-cart-quantity]'),increase=d.querySelector('[data-step="1"]');
  qty.focus();qty.value='2';qty.dispatchEvent(new w.Event('input',{bubbles:true}));qty.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(d.querySelector('[data-cart-quantity]'),qty);
  assert.equal(d.querySelector('[data-step="1"]'),increase);
  assert.equal($('cartCount').textContent,'2');
  qty.value='900';qty.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(qty.value,'5');assert.equal(increase.disabled,true);
  qty.value='';qty.dispatchEvent(new w.Event('change',{bubbles:true}));assert.equal(qty.value,'5');
  assert.match($('cartReferenceSubtotal').textContent,/75.000/);
 }finally{w.close();}
});

test('cotizar sin precio muestra el flujo correcto y solo indica un cargo de envío conocido para comunas locales',()=>{
 const t=setup({price:0,stock:5,referencePrice:15000}),{$,d,w}=t;try{
  d.querySelector('[data-add="flor-verde"]').click();
  const select=$('cartQuoteCommune'),text=()=>new URL($('cartQuote').href).searchParams.get('text');
  assert.equal($('cartQuoteDestination').hidden,true);assert.equal($('cartJourney').hidden,true);
  assert.equal($('cartSubtotalRow').hidden,true);assert.equal($('cartGrandTotal').hidden,true);assert.equal($('checkout').hidden,true);
  assert.match(text(),/Retiro en Requínoa/);
  assert.match($('cartQuoteNotice').textContent,/No se hará ningún cobro/);
  d.querySelector('[data-cart-delivery="envio"]').click();
  assert.equal($('cartQuoteDestination').hidden,false);assert.match(text(),/indicar comuna.*valor por confirmar/);
  for(const city of ['Rancagua','Machalí']){
   select.value=city;select.dispatchEvent(new w.Event('change'));
   assert.match(text(),new RegExp('Despacho a '+city));assert.match(text(),/4.000/);
   assert.match($('cartDeliveryTotal').textContent,/4.000/);
  }
  select.value='otra';select.dispatchEvent(new w.Event('change'));assert.equal($('cartQuoteOtherLabel').hidden,false);
  $('cartQuoteOther').value='Curicó';$('cartQuoteOther').dispatchEvent(new w.Event('input'));
  assert.match($('cartDeliveryNote').textContent,/confirma el valor por WhatsApp/);
  assert.match(text(),/Despacho a Curicó: valor por confirmar/);assert.doesNotMatch(text(),/4.000/);
  d.querySelector('[data-cart-delivery="retiro"]').click();assert.doesNotMatch(text(),/Curicó/);
 }finally{w.close();}
});

test('al pasar de cotización a compra se conserva la comuna y la revisión muestra el contacto y el detalle',()=>{
 const t=setup({stock:2,price:0}),{$,d,w}=t;try{
  d.querySelector('[data-add="flor-verde"]').click();
  d.querySelector('[data-add="flor-dorada"]').click();
  d.querySelector('[data-cart-delivery="envio"]').click();
  $('cartQuoteCommune').value='Machalí';$('cartQuoteCommune').dispatchEvent(new w.Event('change'));
  d.querySelector('[data-remove="flor-verde"]').click();
  $('checkout').click();
  assert.equal($('customerCommune').value,'Machalí');assert.equal($('customerRegion').value,'Libertador General Bernardo O’Higgins');
  assert.match($('orderShipping').textContent,/4\.000/);
  $('customer').value='Cliente de prueba';$('customerEmail').value='cliente@example.invalid';$('checkoutEmailConsent').checked=true;
  $('customerPhone').value='+56 9 1111 1111';$('customerAddress').value='Calle de prueba 123';$('customerApartment').value='Oficina <b>204</b>';
  $('orderForm').dispatchEvent(new w.Event('submit',{cancelable:true}));
  assert.equal($('checkoutReview').hidden,false);assert.match($('reviewCustomer').textContent,/\+56 9 1111 1111/);assert.match($('reviewCustomer').textContent,/Oficina <b>204<\/b>/);
  assert.ok(![...$('reviewCustomer').querySelectorAll('b')].some(x=>x.textContent==='204'));
 }finally{w.close();}
});

test('una cotización parcial distingue subtotal referencial y retiro gratuito',()=>{
 const t=setup({price:0,stock:5,referencePrice:12000},{price:0,stock:5,referencePrice:null}),{$,d,w}=t;try{
  d.querySelector('[data-add="flor-verde"]').click();
  const estimate=$('cartReferenceSubtotal'),row=estimate.parentElement;
  assert.equal(row.querySelector('span').textContent,'Subtotal referencial');
  assert.match(estimate.textContent,/12\.000/);assert.equal($('cartDeliveryTotal').textContent,'Gratis');
  d.querySelector('[data-add="flor-dorada"]').click();
  assert.equal(row.querySelector('span').textContent,'Solo piezas con referencia');
  assert.match(estimate.textContent,/12\.000/);assert.equal($('checkout').disabled,true);
  d.querySelector('[data-remove="flor-verde"]').click();
  assert.equal(row.hidden,true);assert.equal(estimate.textContent,'');
 }finally{w.close();}
});
test('la ficha ofrece primero el precio y solo muestra hechos y entrega documentados',()=>{
 const product={material:'Nácar',dimensions:'3 cm',care:'Mantener seco',delivery:'Retiro coordinado en Requínoa'};
 const t=setup(product),{$,d,w}=t;try{
  d.querySelector('[data-view="flor-verde"]').click();
  const detail=$('productDetail');assert.match(detail.querySelector('.detail-known-facts').textContent,/Nácar.*3 cm.*Mantener seco/);
  assert.match(detail.querySelector('.detail-order-note').textContent,/Entrega: Retiro coordinado en Requínoa/);
  assert.equal(detail.querySelector('.detail-price').compareDocumentPosition(detail.querySelector('.detail-known-facts'))&w.Node.DOCUMENT_POSITION_FOLLOWING,w.Node.DOCUMENT_POSITION_FOLLOWING);
 }finally{w.close();}
});
