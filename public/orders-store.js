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
  $('requestReceiptTitle').textContent=order.kind==='catalogo'?'Estamos recibiendo tu pedido':'Guardar mi solicitud';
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
 async function copy(link){try{await navigator.clipboard.writeText(link);status.textContent='Enlace copiado.';}catch{status.textContent='Abre el enlace y cópialo desde la barra de direcciones.';}}
 async function submit(){
  if(!draft||submitting||!form.reportValidity())return;
  submitting=true;$('sendRequestReceipt').disabled=true;$('closeRequestReceipt').disabled=true;$('requestCatalogOrder').disabled=true;status.textContent=draft.kind==='personalizada'?'Guardando tu solicitud…':'Guardando tu pedido…';
  const t=draft.token,keep=$('keepReceipt').checked;
  try{
   const {order,emailStatus}=await A.request('create',{...draft,name:$('requestReceiptName').value,email:$('requestReceiptEmail').value,consent:$('receiptConsent').checked});
   const paid=order.payment_status==='paid';
   const link='/pagar.html#'+t,saved=keep&&A.remember(t,order);
   const readyForCheckout=draft.kind==='catalogo'&&order.status==='confirmado'&&!paid;
   if(!paid&&!measured.has(draft.requestId)){
    measured.add(draft.requestId);
    window.CamicatMeasurement?.request(readyForCheckout?'checkout_ready':'quote_requested',draft.kind);
   }
   if(readyForCheckout){location.assign(link);return;}
   form.hidden=true;done.hidden=false;
   $('requestReceiptTitle').textContent=paid?'Tu pago está confirmado':'Recibimos tu solicitud';
   $('receiptNumber').textContent=order.public_number;
   $('receiptNextStep').textContent=paid?'Ya puedes consultar la preparación y la entrega de tu pedido.':'Primero Camicat te confirmará la disponibilidad, la entrega y el total. Todavía no tienes que pagar.';
   $('receiptLink').href=link;$('receiptLink').textContent=paid?'Ver mi pedido':'Ver mi solicitud';$('copyReceiptLink').onclick=()=>copy(location.origin+link);
   $('receiptEmailResult').textContent=emailStatus==='sent'?'El servicio de correo aceptó el aviso para enviarlo a tu dirección. Revisa también Spam.':'El aviso por correo está pendiente. Guarda tu enlace privado para consultar las novedades.';
   $('receiptDeviceResult').textContent=saved?'Guardamos el acceso en «Mis pedidos» de este dispositivo.':'';
   status.textContent='';$('receiptLink').focus();
  }catch(err){form.hidden=false;$('requestReceiptTitle').textContent='Revisa los datos de tu solicitud';status.textContent=err.message;}
  finally{submitting=false;$('sendRequestReceipt').disabled=false;$('closeRequestReceipt').disabled=false;$('requestCatalogOrder').disabled=false;}
 }
 form.onsubmit=e=>{e.preventDefault();void submit();};
})();
