'use strict';
(()=>{
 const A=window.CamicatOrders,$=id=>document.getElementById(id);
 const dialog=$('orderRequestDialog'),form=$('requestReceiptForm'),done=$('requestReceiptDone'),status=$('requestReceiptStatus');
 const measured=new Set();
 let draft=null,submitting=false,lastKey='',lastDraft=null;
 function open(order,automatic=false){
  const key=JSON.stringify(order);
  draft=key===lastKey&&lastDraft?lastDraft:{...order,requestId:crypto.randomUUID(),token:A.token()};lastKey=key;lastDraft=draft;
  form.reset();form.hidden=automatic;done.hidden=true;status.textContent='';
  $('requestReceiptTitle').textContent=order.kind==='catalogo'?'Estamos recibiendo tu pedido':'Cuéntanos tu idea';
  $('requestReceiptName').value=order.name??'';$('requestReceiptEmail').value=order.email??'';
  $('receiptConsent').checked=automatic&&order.consent===true;
  dialog.showModal();document.body.classList.add('modal-open');
  if(automatic)void submit();else $('requestReceiptEmail').focus();
 }
 $('requestCatalogOrder').onclick=()=>{
  if(submitting||!cartEntries().length||cartHasConflicts()||!validateCheckout())return;
  const p=checkoutPayload();$('orderDialog').close();
  open({kind:'catalogo',name:p.customer.name,email:p.customer.email,phone:p.customer.phone,consent:$('checkoutEmailConsent').checked,delivery:p.delivery.mode,commune:p.delivery.address?.commune,region:p.delivery.address?.region,address:p.delivery.address,note:[p.gift?'Para regalo.':'',p.note].filter(Boolean).join(' '),promotion_code:p.promotion_code,items:p.items},true);
 };
 $('requestCustomOrder').onclick=()=>{if(submitting)return;const note=$('customQuoteText').textContent.trim();if(note)open({kind:'personalizada',delivery:'por_definir',note,items:[]});};
 $('closeRequestReceipt').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{if(!document.querySelector('dialog[open]'))document.body.classList.remove('modal-open');});
 dialog.addEventListener('cancel',e=>{if(submitting)e.preventDefault();});
 async function copy(link){try{await navigator.clipboard.writeText(link);status.textContent='Enlace copiado.';}catch{status.textContent='Abre tu pedido y copia el enlace desde la barra de direcciones.';}}
 async function submit(){
  if(!draft||submitting||!form.reportValidity())return;
  submitting=true;$('sendRequestReceipt').disabled=true;$('closeRequestReceipt').disabled=true;$('requestCatalogOrder').disabled=true;status.textContent='Guardando tu pedido…';
  const t=draft.token,keep=$('keepReceipt').checked;
  try{
   const {order,emailStatus}=await A.request('create',{...draft,name:$('requestReceiptName').value,email:$('requestReceiptEmail').value,consent:$('receiptConsent').checked});
   const link='/pagar.html#'+t,saved=keep&&A.remember(t,order);
   const readyForCheckout=draft.kind==='catalogo'&&order.status==='confirmado'&&order.payment_status!=='paid';
   if(order.payment_status!=='paid'&&!measured.has(draft.requestId)){
    measured.add(draft.requestId);
    window.CamicatMeasurement?.request(readyForCheckout?'checkout_ready':'quote_requested',draft.kind);
   }
   if(readyForCheckout){location.assign(link);return;}
   form.hidden=true;done.hidden=false;$('requestReceiptTitle').textContent=draft.kind==='personalizada'?'Gracias. Revisaremos tu idea.':'Gracias. Ya tenemos tu pedido.';
   $('receiptNumber').textContent=order.public_number;
   $('receiptNextStep').textContent=order.status==='confirmado'?'Tu total ya está confirmado. Continúa al pago seguro con Webpay. Después de pagar se habilitará el seguimiento de tu pedido.':'El siguiente paso es el pago. Camicat confirmará disponibilidad y el total final, incluida la entrega. Después podrás pagar con Webpay y ver el seguimiento de preparación.';
   $('receiptLink').href=link;$('receiptLink').textContent='Revisar pedido y pago';$('copyReceiptLink').onclick=()=>copy(location.origin+link);
   $('receiptEmailResult').textContent=emailStatus==='sent'?'El servicio de correo aceptó el aviso para enviarlo a tu dirección. Revisa también Spam.':'El aviso por correo está pendiente. Conserva tu enlace privado para revisar el total y pagar.';
   $('receiptDeviceResult').textContent=saved?'Guardamos el acceso en «Mis pedidos» de este dispositivo.':'';
   status.textContent='';$('receiptLink').focus();
  }catch(err){form.hidden=false;$('requestReceiptTitle').textContent='Revisa los datos de tu pedido';status.textContent=err.message;}
  finally{submitting=false;$('sendRequestReceipt').disabled=false;$('closeRequestReceipt').disabled=false;$('requestCatalogOrder').disabled=false;}
 }
 form.onsubmit=e=>{e.preventDefault();void submit();};
})();
