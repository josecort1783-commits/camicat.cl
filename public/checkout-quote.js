'use strict';
// Browser preview. The payment service must recalculate everything on its server.
let welcomeApplied=read('-welcome-coupon',false)===true;
let checkoutStage='details';
function deliveryMode(){return $('input[name="deliveryMode"]:checked').value}
function localDeliveryFee(commune,region){
 const town=commune.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const area=region.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]/g,'');
 return ['rancagua','machali'].includes(town)&&['libertadorgeneralbernardoohiggins','ohiggins','regiondeohiggins'].includes(area)?4000:null;
}
function checkoutPricing(){
 const subtotal=total(),discount=welcomeApplied?Math.floor((subtotal*5+50)/100):0,productsTotal=subtotal-discount;
 const shipping=deliveryMode()==='retiro'?0:localDeliveryFee($('#customerCommune').value,$('#customerRegion').value);
 return {subtotal,discount,productsTotal,shipping,grandTotal:productsTotal+(shipping??0)};
}
function checkoutShippingLabel(shipping){return shipping===null?'Por confirmar':shipping===0?'Gratis':money(shipping);}
function checkoutTotalLabel(shipping){return shipping===null?'Productos, sin despacho':'Total';}
function checkoutLineMarkup(){return cartEntries().map(p=>`<div class="checkout-line"><img src="${p.image}" alt="${escapeHtml(p.name)}"><div><b>${escapeHtml(p.name)}</b><small>${p.qty} × ${money(p.price)}</small></div><strong>${money(p.qty*p.price)}</strong></div>`).join('');}
function quoteDestination(){
 const selection=$('#cartQuoteCommune').value;
 return {commune:selection==='otra'?$('#cartQuoteOther').value.trim():selection,fee:['Rancagua','Machalí'].includes(selection)?4000:null};
}
function reuseQuoteDestination(){
 if(deliveryMode()!=='envio')return;
 const destination=quoteDestination(),commune=$('#customerCommune'),region=$('#customerRegion');
 if(!destination.commune||commune.value.trim())return;
 commune.value=destination.commune;
 if(destination.fee!==null&&!region.value){
  const localRegion=[...region.options].find(option=>localDeliveryFee(destination.commune,option.value)!==null);
  if(localRegion)region.value=localRegion.value;
 }
}
function cartQuoteMessage(items){
 const mode=deliveryMode(),known=total(),{commune,fee}=quoteDestination();
 const fulfillment=mode==='envio'?'Despacho'+(commune?' a '+commune:' (indicar comuna)')+': '+(fee===null?'valor por confirmar':money(fee))+'.':'Retiro en Requínoa.';
 return ['Hola Camicat, quisiera cotizar esta selección:',...items.map(p=>`• ${p.qty} × ${p.name}: ${p.price===0?(confirmedQuotePrice(p)?money(confirmedQuotePrice(p))+' c/u (disponibilidad por confirmar)':priceReference(p)?money(priceReference(p))+' referencial c/u (precio por confirmar)':'precio por confirmar'):money(p.price)+' c/u'}`),...(known?['Subtotal de piezas con precio publicado: '+money(known)+'.']:[]),fulfillment,...($('#isGift').checked?['Es para regalo.']:[]),'¿Me confirman el precio total y la disponibilidad?'].join('\n');
}
function renderCheckoutTotals(){
 const items=cartEntries(),quote=cartNeedsQuote(items),quoteLink=$('#cartQuote');
 const p=checkoutPricing(),quoting=items.length>0&&quote;
 const destination=quoteDestination();
 const shipping=quoting&&deliveryMode()==='envio'?destination.fee:p.shipping;
 $('#cartDialog').toggleAttribute('data-quote',quoting);
 $('#cartJourney').hidden=!items.length||quoting;
 $('#cartQuoteKicker').hidden=!quoting;
 $('#cartQuoteDestination').hidden=!quoting||deliveryMode()!=='envio';
 $('#cartQuoteOtherLabel').hidden=$('#cartQuoteCommune').value!=='otra';
 $('#cartGiftHint').hidden=quoting;
 $('#cartSubtotalRow').hidden=quoting&&!p.subtotal;
 $('#cartGrandTotal').hidden=quoting;
 $('#cartSubtotalLabel').textContent=quote?'Piezas con precio':'Subtotal';
 $('#cartTotalLabel').textContent=quote?'Total de la selección':'Total de productos';
 const references=items.reduce((sum,p)=>sum+(confirmedQuotePrice(p)?0:priceReference(p))*p.qty,0),estimate=$('#cartReferenceSubtotal');
 estimate.parentElement.hidden=!quote||!references;estimate.textContent=references?money(references):'';
 estimate.parentElement.querySelector('span').textContent=items.every(item=>priceReference(item)>0&&!confirmedQuotePrice(item))?'Subtotal referencial':'Solo piezas con referencia';
 if(quote&&!cartHasConflicts(items))quoteLink.href='https://wa.me/56979647238?text='+encodeURIComponent(cartQuoteMessage(items));
 else quoteLink.removeAttribute('href');
 $('#cartBenefit').hidden=!items.length||quote;
 $('#cartDiscountRow').hidden=quote||!welcomeApplied;$('#cartDiscount').textContent='−'+money(p.discount);$('#cartTotal').textContent=quote?'Por cotizar':money(p.grandTotal);
 $('#cartBenefit').classList.toggle('applied',welcomeApplied);$('#cartApplyWelcome').textContent=welcomeApplied?'Descuento de bienvenida aplicado':'Aplicar BIENVENIDA5';
 $('#cartApplyWelcome').disabled=welcomeApplied;
 $('#cartApplyWelcome').hidden=welcomeApplied;$('#cartRemoveWelcome').hidden=!welcomeApplied;
 $('#cartBenefitText').textContent=welcomeApplied?`Tu bienvenida: ahorras ${money(p.discount)}.`:'Un detalle de bienvenida para ti.';
 $('#cartDeliveryTotal').textContent=checkoutShippingLabel(shipping);
 $('#cartDeliveryNote').textContent=shipping===null?'Rancagua y Machalí: '+money(4000)+(quoting?'. Para otras comunas, Camicat confirma el valor por WhatsApp.':'. Otras comunas: costo a confirmar antes de pagar.'):shipping>0?(quoting?'Despacho local: '+money(shipping)+'.':'El despacho local está incluido en el total.'):'Retiro gratis en Requínoa. Coordina el punto y el horario con Camicat.';
 $$('.cart-delivery-buttons button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.cartDelivery===deliveryMode())));
 $('#cartIsGift').checked=$('#isGift').checked;
 $('.cart-price-note').hidden=quoting;
 $('.cart-price-note').textContent=p.shipping===null?'Despacho no incluido hasta confirmar comuna.':p.shipping>0?'Incluye despacho local.':'Retiro gratuito por coordinar.';
 $('#orderSubtotal').textContent=money(p.subtotal);$('#orderDiscountRow').hidden=!welcomeApplied;$('#orderDiscount').textContent='−'+money(p.discount);$('#orderTotal').textContent=money(p.grandTotal);
 $('#orderShipping').textContent=checkoutShippingLabel(p.shipping);$('#orderTotalLabel').textContent=checkoutTotalLabel(p.shipping);
 $('#shippingNotice').textContent=p.shipping===null?'Despacho de '+money(4000)+' a Rancagua y Machalí (O’Higgins). Para otras comunas, Camicat confirma el valor antes del pago.':p.shipping>0?'El total incluye '+money(p.shipping)+' de despacho. Camicat coordinará el horario contigo.':'El punto y horario de retiro se coordinan directamente con Camicat.';
 $('#couponRemove').hidden=!welcomeApplied;$('#checkoutLines').innerHTML=checkoutLineMarkup();
 if(welcomeApplied){$('#couponCode').value='BIENVENIDA5';$('#couponStatus').textContent='5% aplicado sobre los productos.';$('#couponStatus').classList.remove('invalid');}
 if(quote&&$('#orderDialog').open){$('#orderDialog').close();openDialog('#cartDialog');$('#cartQuoteNotice').textContent='Una pieza necesita confirmación. Consulta tu selección por WhatsApp. No se hará ningún cobro.';return;}
 if(checkoutStage==='review'&&!quote)renderCheckoutReview();
}
function applyWelcome(){welcomeApplied=true;write('-welcome-coupon',true);renderCheckoutTotals();if($('#cartDialog').open){$('#cartLiveStatus').textContent='Tu 5% de bienvenida ya está aplicado.';$('#cartRemoveWelcome').focus({preventScroll:true});}else toast('Tu 5% de bienvenida ya está aplicado.');}
$('#cartApplyWelcome').onclick=applyWelcome;
$('#welcomeOpen').onclick=()=>openDialog('#welcomeDialog');
$('#welcomeApply').onclick=()=>{applyWelcome();$('#welcomeDialog').close();$('#coleccion').scrollIntoView({behavior:'smooth'});};
$('#couponApply').onclick=()=>{const code=$('#couponCode').value.trim().toUpperCase();if(code==='BIENVENIDA5'){applyWelcome();return}welcomeApplied=false;write('-welcome-coupon',false);renderCheckoutTotals();$('#couponStatus').textContent='Ese código no está disponible. Prueba BIENVENIDA5.';$('#couponStatus').classList.add('invalid');};
$('#couponCode').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#couponApply').click();}};
$('#couponRemove').onclick=()=>{welcomeApplied=false;write('-welcome-coupon',false);$('#couponCode').value='';$('#couponStatus').textContent='Descuento eliminado.';$('#couponStatus').classList.remove('invalid');renderCheckoutTotals();};
function syncDelivery(){$('#draftStatus').textContent='';const shipping=deliveryMode()==='envio';$('#addressFields').hidden=!shipping;for(const id of ['customerAddress','customerCommune','customerRegion']){$('#'+id).required=shipping;$('#'+id).setCustomValidity('');}renderCheckoutTotals();}
$$('input[name="deliveryMode"]').forEach(input=>input.onchange=syncDelivery);
$('#customerCommune').addEventListener('input',renderCheckoutTotals);
$('#customerRegion').addEventListener('change',renderCheckoutTotals);
$$('[data-cart-delivery]').forEach(button=>button.onclick=()=>{$(`input[name="deliveryMode"][value="${button.dataset.cartDelivery}"]`).checked=true;syncDelivery();});
$('#cartQuoteCommune').addEventListener('change',renderCheckoutTotals);
$('#cartQuoteOther').addEventListener('input',renderCheckoutTotals);
$('#cartIsGift').onchange=()=>{$('#isGift').checked=$('#cartIsGift').checked;$('#draftStatus').textContent='';renderCheckoutTotals();};
$('#isGift').addEventListener('change',()=>{$('#cartIsGift').checked=$('#isGift').checked;renderCheckoutTotals();});
$('#cartRemoveWelcome').onclick=()=>{$('#couponRemove').click();$('#cartLiveStatus').textContent='Descuento de bienvenida eliminado.';$('#cartApplyWelcome').focus({preventScroll:true});};
$('#checkoutBackCart').onclick=()=>$('#checkoutEditCart').click();
$('#checkoutEditCart').onclick=()=>{$('#orderDialog').close();renderCart();openDialog('#cartDialog');};

function validateCheckout(){
 if(cartNeedsQuote()){toast('Esta selección tiene precios por confirmar. Cotízala desde el carrito.');return false;}
 const validations={customer:[$('#customer').value.trim().length>=2,'Escribe tu nombre y apellido.'],customerEmail:[/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($('#customerEmail').value.trim()),'Escribe un correo válido para recibir tu pedido.']};
 if(deliveryMode()==='envio')Object.assign(validations,{customerAddress:[$('#customerAddress').value.trim().length>=4,'Escribe la calle y el número.'],customerCommune:[$('#customerCommune').value.trim().length>=2,'Escribe tu comuna.'],customerRegion:[!!$('#customerRegion').value,'Selecciona tu región.']});
 for(const [id,[valid,message]] of Object.entries(validations))$('#'+id).setCustomValidity(valid?'':message);
 const valid=$('#orderForm').reportValidity();$('#checkoutError').hidden=valid;$('#checkoutError').textContent=valid?'':'Revisa los datos indicados para continuar.';return valid;
}
$$('#orderForm input,#orderForm select,#orderForm textarea').forEach(input=>input.addEventListener('input',()=>{input.setCustomValidity('');$('#checkoutError').hidden=true;$('#draftStatus').textContent='';}));
function checkoutPayload(){return {schema_version:1,currency:'CLP',items:cartEntries().map(p=>({id:p.id,quantity:p.qty})),promotion_code:welcomeApplied?'BIENVENIDA5':null,customer:{name:$('#customer').value.trim(),email:$('#customerEmail').value.trim(),phone:$('#customerPhone').value.trim()},delivery:{mode:deliveryMode(),address:deliveryMode()==='envio'?{street:$('#customerAddress').value.trim(),apartment:$('#customerApartment').value.trim(),commune:$('#customerCommune').value.trim(),region:$('#customerRegion').value}:null},gift:$('#isGift').checked,note:$('#orderNote').value.trim()};}
function setCheckoutStage(stage){checkoutStage=stage;const reviewing=stage==='review';$('#checkoutDetails').hidden=reviewing;$('#checkoutReview').hidden=!reviewing;$('#reviewOrder').hidden=reviewing;$('#detailsStep').toggleAttribute('aria-current',!reviewing);$('#reviewStep').toggleAttribute('aria-current',reviewing);(reviewing?$('#reviewStep'):$('#detailsStep')).setAttribute('aria-current','step');$('#reviewStep').classList.toggle('active',reviewing);if(reviewing)renderCheckoutReview();$('#orderDialog').scrollTop=0;}
function renderCheckoutReview(){const payload=checkoutPayload(),price=checkoutPricing();let address=payload.delivery.mode==='envio'?`${escapeHtml(payload.delivery.address.street)}${payload.delivery.address.apartment?' · '+escapeHtml(payload.delivery.address.apartment):''}<br>${escapeHtml(payload.delivery.address.commune)}, ${escapeHtml(payload.delivery.address.region)}`:'Retiro con Camicat · punto y horario por coordinar';$('#reviewCustomer').innerHTML=`<p><b>${escapeHtml(payload.customer.name)}</b><br>${escapeHtml(payload.customer.email)}${payload.customer.phone?'<br>'+escapeHtml(payload.customer.phone):''}</p><p><b>${payload.delivery.mode==='envio'?'Envío a domicilio':'Retiro coordinado'}</b><br>${address}</p>${payload.gift?'<p>Es para regalo</p>':''}${payload.note?`<p>Nota: ${escapeHtml(payload.note)}</p>`:''}`;$('#reviewLines').innerHTML=checkoutLineMarkup();$('#reviewTotals').innerHTML=`<div><span>Subtotal</span><b>${money(price.subtotal)}</b></div>${welcomeApplied?`<div class="discount-row"><span>BIENVENIDA5 · 5%</span><b>−${money(price.discount)}</b></div>`:''}<div><span>Entrega</span><b>${checkoutShippingLabel(price.shipping)}</b></div><div class="grand-total"><span>${checkoutTotalLabel(price.shipping)}</span><b>${money(price.grandTotal)}</b></div>${price.shipping===null?'<p class="muted">Falta confirmar el costo de despacho antes de pagar.</p>':''}`;const blocked=!cartEntries().length||cartHasConflicts()||cartNeedsQuote(),direct=price.shipping!==null&&cartEntries().every(item=>item.available&&(item.stock===null||item.stock>=item.qty));
 $('#reviewPaymentTitle').textContent=direct?'Tu siguiente paso es pagar':'Confirma tu selección con el taller';
 $('#reviewPaymentText').textContent=direct?'Confirmaremos el stock antes de enviarte a Webpay. El seguimiento aparece solo cuando se apruebe el pago.':'Camicat revisará la disponibilidad y el total. Recibirás un enlace de pago cuando esté confirmado.';
 $('#requestCatalogOrder').textContent=direct?'Continuar al pago':'Registrar pedido';$('#reviewStockNotice').hidden=!blocked;$('#requestCatalogOrder').disabled=blocked;$('#contactOrder').hidden=blocked;if(blocked)$('#contactOrder').removeAttribute('href');else $('#contactOrder').href='https://wa.me/56979647238?text='+encodeURIComponent(checkoutMessage());}
function checkoutMessage(){const p=checkoutPayload(),price=checkoutPricing();return `Hola Camicat, soy ${p.customer.name}. Quisiera consultar por mi selección:\n\n${cartEntries().map(item=>`• ${item.qty} × ${item.name}: ${money(item.qty*item.price)} (referencial)`).join('\n')}\n\nSubtotal: ${money(price.subtotal)}\n${welcomeApplied?`BIENVENIDA5 (5%): −${money(price.discount)}\n`:''}Total referencial${price.shipping===null?' de productos':''}: ${money(price.grandTotal)}\n${p.delivery.mode==='envio'?`Envío: ${p.delivery.address.commune}, ${p.delivery.address.region}. Costo: ${price.shipping===null?'por confirmar':money(price.shipping)}.`:'Retiro: punto y horario por coordinar.'}${p.gift?'\nEs para regalo.':''}${p.note?'\nNota: '+p.note:''}\n¿Me confirman precios y disponibilidad? Aún no he pagado. Gracias.`;}
$('#checkout').onclick=()=>{if(!cartEntries().length||cartHasConflicts()||cartNeedsQuote())return;reuseQuoteDestination();$('#cartDialog').close();setCheckoutStage('details');$('#checkoutError').hidden=true;renderCheckoutTotals();openDialog('#orderDialog');};
$('#orderForm').onsubmit=e=>{e.preventDefault();if(!cartEntries().length||cartHasConflicts()){toast('Revisa tu carrito antes de continuar.');return}if(validateCheckout())setCheckoutStage('review');};
$('#editCheckout').onclick=()=>setCheckoutStage('details');
$('#saveDraft').onclick=()=>{if(!validateCheckout())return;const draft={mode:deliveryMode(),status:'draft'};if(write('-checkout-draft',draft))$('#draftStatus').textContent='Guardamos la modalidad de entrega en este dispositivo. Los datos personales no se guardan.';};
// Drafts are explicitly saved by the visitor, never submitted as confirmed orders.
const restoredDraft=read('-checkout-draft',null);
if(restoredDraft){const mode=restoredDraft.mode??restoredDraft.delivery?.mode;if(mode==='envio')$('input[name="deliveryMode"][value="envio"]').checked=true;if(restoredDraft.customer||restoredDraft.delivery||restoredDraft.note)write('-checkout-draft',{mode:mode==='envio'?'envio':'retiro',status:'draft'});}
syncDelivery();
