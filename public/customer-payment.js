'use strict';
(()=>{
 const A=window.CamicatOrders,$=id=>document.getElementById(id);
 let token=location.hash.slice(1),busy=false,restart=null,last=null;
 const ref=/^CP[a-f0-9]{20}$/;
 function settleCart(o,p){
  if(o.kind!=='catalogo'||!ref.test(p?.reference||''))return;
  try{
   const marker='camicat-paid-cart-'+p.reference;
   if(localStorage.getItem(marker))return;
   const key='camicat-prototype-v1-cart',cart=JSON.parse(localStorage.getItem(key)||'{}');
   if(!cart||Array.isArray(cart)||typeof cart!=='object')return;
   for(const item of o.items)if(Object.hasOwn(cart,item.id)&&Number.isInteger(cart[item.id])){cart[item.id]-=item.quantity;if(cart[item.id]<=0)delete cart[item.id];}
   localStorage.setItem(key,JSON.stringify(cart));localStorage.setItem(marker,'done');
  }catch{/* A storage restriction must never hide a successful payment. */}
 }
 function display(data){
  last=data;$('paymentRestart').hidden=true;$('paymentProof').hidden=true;$('paymentEmail').textContent='';const o=data.order,p=data.payment,paid=o.payment_status==='paid';
  const access=data.paymentUrl?.split('#')[1];if(A.cap.test(access||''))token=access;
  $('paymentContent').hidden=false;$('paymentNoLink').hidden=true;
  $('paymentOrderNumber').textContent=o.public_number;
  $('paymentItems').replaceChildren(...o.items.map(x=>{const li=A.node('li');li.append(A.node('span',x.quantity+' × '+x.name));return li;}));
  $('paymentDelivery').textContent=o.delivery==='retiro'?'Retiro coordinado en Requínoa':o.delivery==='envio'?'Despacho a '+[o.commune,o.region].filter(Boolean).join(', '):'Por coordinar con el taller';
  const receiptShipping=$('paymentShipping');receiptShipping.parentElement.hidden=!Number.isInteger(o.shipping_fee);receiptShipping.textContent=Number.isInteger(o.shipping_fee)?A.money(o.shipping_fee):'';
  $('paymentConditions').textContent=o.next_step||'El taller está revisando disponibilidad, entrega y total.';
  $('paymentTotalLabel').textContent=o.total!==null?'Total confirmado':'Subtotal referencial';
  $('paymentTotal').textContent=o.total!==null?A.money(o.total):o.estimate!==null?A.money(o.estimate):'Por confirmar';
  $('paymentTotalNote').textContent=o.total!==null?'Incluye la entrega según las condiciones confirmadas por Camicat.':'Todavía no se cobrará este importe. Camicat confirma el total final antes de habilitar Webpay.';
  $('paymentForm').hidden=!data.canPay;$('paymentTrack').hidden=!paid||!data.trackingUrl;
  const steps=document.querySelector('.purchase-steps');
  if(paid&&!$('paymentFollowStep')){const step=A.node('li','3 ');step.id='paymentFollowStep';step.append(A.node('span','Seguimiento'));steps.append(step);}
  if(!paid)$('paymentFollowStep')?.remove();
  steps.querySelectorAll('li').forEach(item=>item.removeAttribute('aria-current'));steps.lastElementChild.setAttribute('aria-current','step');
  if(paid){
   settleCart(o,p);
   if(A.cap.test(token)&&A.list().some(item=>item.token===token))A.remember(token,o);
   $('paymentTitle').textContent='Gracias por tu compra. Tu pago está confirmado.';
   $('paymentLead').textContent='Tu pedido ya está pagado. Juany y Gabriel podrán comenzar a prepararlo.';
   $('paymentStateLabel').textContent='Pago aprobado';$('paymentActionTitle').textContent='Ahora comienza el trabajo del taller.';
   $('paymentActionText').textContent='Podrás consultar la preparación y la entrega desde tu enlace privado de seguimiento.';
   $('paymentTrack').href=data.trackingUrl||'/pedidos.html';
   if(data.trackingUrl&&A.cap.test(data.trackingUrl.split('#')[1]||''))token=data.trackingUrl.split('#')[1];
   $('paymentProof').hidden=false;$('paymentProof').replaceChildren();
   for(const [label,value]of [['Código de seguimiento',data.trackingUrl?o.public_number:''],['Orden de pago',p?.reference],['Autorización',p?.approval],['Fecha',o.paid_at?A.date(o.paid_at):'']])if(value){const div=A.node('div');div.append(A.node('dt',label),A.node('dd',value));$('paymentProof').append(div);}
   $('paymentEmail').textContent=data.emailStatus==='sent'?'El servicio de correo aceptó la confirmación para enviarla a tu correo. Revisa también Spam.':'La confirmación por correo está pendiente de envío. Conserva tu enlace; el pago ya está registrado.';
   $('paymentForm').hidden=true;restart=null;$('paymentRestart').hidden=true;
  }else if(o.status==='cancelado'){
   $('paymentTitle').textContent='Este pedido está cancelado.';$('paymentStateLabel').textContent='Sin pago confirmado';$('paymentActionTitle').textContent='Conversemos si necesitas ayuda.';$('paymentActionText').textContent='El taller puede ayudarte a preparar una nueva selección.';$('paymentForm').hidden=true;
  }else if(data.canPay){
   $('paymentTitle').textContent='Tu pedido está listo para pagar.';$('paymentStateLabel').textContent='Total confirmado';$('paymentActionTitle').textContent='Completa tu compra con Webpay.';
   $('paymentActionText').textContent='Después del pago verás tu confirmación y el seguimiento de preparación y entrega.';
   $('paymentPay').textContent='Pagar '+A.money(o.total)+' con Webpay';
   if(p&&['verifying','review'].includes(p.state)){$('paymentForm').hidden=true;$('paymentActionText').textContent='Estamos verificando el resultado del banco. Actualiza el estado antes de intentar otro pago.';}
   if(p?.state==='open'){restart=p.reference;$('paymentForm').hidden=true;$('paymentRestart').hidden=false;}
  }else if(p&&['verifying','review','open'].includes(p.state)){
   $('paymentTitle').textContent='Tu pago está por confirmar.';
   $('paymentStateLabel').textContent='Sin confirmación del banco';$('paymentActionTitle').textContent='Revisa el estado antes de intentar pagar de nuevo.';
   $('paymentActionText').textContent='El seguimiento estará disponible solo cuando el pago esté confirmado.';
   $('paymentEmail').textContent='Conserva tu enlace privado para consultar el estado.';
  }else if(o.status==='confirmado'){
   $('paymentTitle').textContent='Tu total está confirmado.';
   $('paymentStateLabel').textContent='Pago no disponible';$('paymentActionTitle').textContent='Por ahora no puedes pagar desde aquí.';
   $('paymentActionText').textContent='Si necesitas ayuda con el siguiente paso, consulta con Camicat.';
   $('paymentEmail').textContent='Conserva tu enlace privado para consultar el estado.';
  }else{
   $('paymentTitle').textContent='Tu solicitud está en revisión.';
   $('paymentStateLabel').textContent='Sin cobro';$('paymentActionTitle').textContent='Todavía no tienes que pagar.';
   $('paymentActionText').textContent='Juany y Gabriel te confirmarán el precio final y la entrega. El seguimiento está disponible solo después de un pago confirmado.';
   $('paymentEmail').textContent='Conserva tu enlace privado para consultar el estado de la solicitud.';
  }
  const help=new URL('https://wa.me/56979647238');help.searchParams.set('text','Hola, Juany y Gabriel. Quisiera consultar mi pedido '+o.public_number+'.');$('paymentHelp').href=help.href;
 }
 async function request(path,body){const r=await fetch(path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(23000)});const d=await r.json();if(!r.ok){const e=Error(d.error||'No pudimos conectar.');e.data=d;throw e;}return d;}
 async function refresh(){if(busy)return;busy=true;$('paymentRefresh').disabled=true;$('paymentStatus').textContent='Comprobando el estado…';
  try{const d=await request('/api/checkout-status',A.cap.test(token)?{token}:undefined);display(d);$('paymentStatus').textContent='';}
  catch(e){$('paymentStatus').textContent=e.message;if(!last){$('paymentNoLink').hidden=false;$('paymentContent').hidden=true;}}
  finally{busy=false;$('paymentRefresh').disabled=false;}
 }
 async function pay(retry=false){if(busy||!A.cap.test(token))return;if(!retry&&!$('paymentForm').reportValidity())return;
  busy=true;$('paymentPay').disabled=true;$('paymentRestart').disabled=true;$('paymentStatus').textContent='Abriendo Webpay de forma segura…';
  try{const d=await request('/api/checkout-pay',{token,accepted:true,...(retry&&ref.test(restart)?{restart}:{})});
   if(d.url!=='https://webpay3g.transbank.cl/webpayserver/initTransaction'||!A.cap.test(d.token))throw Error('No pudimos abrir un pago válido. Actualiza el estado.');
   const form=document.createElement('form');form.method='POST';form.action=d.url;const input=document.createElement('input');input.type='hidden';input.name='token_ws';input.value=d.token;form.append(input);document.body.append(form);form.submit();
  }catch(e){$('paymentStatus').textContent=e.message;if(e.data?.code==='restart_available'&&ref.test(e.data.reference)){restart=e.data.reference;$('paymentRestart').hidden=false;$('paymentForm').hidden=true;}if(e.data?.alreadyPaid)display(e.data);}
  finally{busy=false;$('paymentPay').disabled=false;$('paymentRestart').disabled=false;}
 }
 $('paymentForm').onsubmit=e=>{e.preventDefault();void pay();};$('paymentRestart').onclick=()=>void pay(true);$('paymentRefresh').onclick=refresh;
 window.addEventListener('pageshow',e=>{if(e.persisted)void refresh();});void refresh();
})();
