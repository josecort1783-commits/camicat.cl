const labels={recibido:'Solicitud recibida',cotizado:'Cotización preparada',confirmado:'Pedido confirmado',preparando:'En preparación',listo:'Listo para retirar',enviado:'Despachado',entregado:'Entregado',cancelado:'Cancelado'};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'}).format(n);
export function buildMessage(n,{from,origin,ownerRecipients=[]}) {
 const o=n.snapshot,owner=n.kind.startsWith('owner_'),paidNotice=n.kind.endsWith('_paid'),paid=paidNotice||o.payment_status==='paid',ready=o.status==='confirmado'&&!paid;
 const title=paidNotice?'Pago confirmado':n.kind==='owner_request'?'Nuevo pedido':ready?'Tu pedido está listo para pagar':n.kind==='customer_receipt'?'Recibimos tu pedido':labels[o.status]||'Tu pedido se actualizó';
 const delivery=o.delivery==='retiro'?'Retiro en Requínoa · coordinar punto y horario':o.delivery==='envio'?'Envío a '+[o.commune,o.region].filter(Boolean).join(', '):'Entrega por coordinar';
 const action=paidNotice?(owner?'Prepara las piezas y coordina la entrega con el cliente. Actualiza el pedido a “En preparación” en tu panel.':'Tu pago está confirmado. Camicat preparará tus piezas y coordinará la entrega.'):
  owner?(ready?'El total y el retiro están confirmados. Espera la aprobación de Webpay antes de preparar la entrega.':'Revisa disponibilidad y precio. Acuerda el costo, el lugar y el plazo de entrega con el cliente antes de cobrar.'):ready?'Revisa el total y las condiciones de entrega. El siguiente paso es pagar con Webpay.':n.kind==='customer_receipt'?'Camicat confirmará el total final, incluida la entrega. Después podrás pagar con Webpay. Tu pedido todavía no está pagado.':o.next_step||'Revisa el seguimiento para conocer el siguiente paso.';
 const link=owner?origin+'/admin/#pedidos':origin+(paid?'/pedidos.html':'/pagar.html')+(n.tracking_token?'#'+n.tracking_token:'');
 const lines=[title+' · '+o.public_number,'Cliente: '+o.customer_name,...(owner?['Contacto: '+o.customer_email,...(o.customer_phone?['Teléfono: '+o.customer_phone]:[])]:[]),...o.items.map(x=>x.quantity+' × '+x.name+(Number.isInteger(x.price)?' · '+money(x.price)+' por pieza':'')),delivery,...(o.delivery==='envio'&&o.shipping_address?.street?['Dirección: '+[o.shipping_address.street,o.shipping_address.apartment].filter(Boolean).join(', ')]:[]),
  ...(o.total!=null?['Total acordado: '+money(o.total)]:o.estimate!=null?['Subtotal referencial: '+money(o.estimate)]:[]),
  ...(o.promotion_code?['Promoción solicitada: '+o.promotion_code]:[]),...(o.note?['Detalle del pedido: '+o.note]:[]),...(o.tracking?['Seguimiento del transporte: '+o.tracking]:[]),action];
 const cta=owner?'Abrir pedidos del panel':paid?'Ver seguimiento de mi pedido':ready?'Revisar total y pagar con Webpay':'Ver mi pedido';
 const text=lines.join('\n\n')+'\n\n'+cta+': '+link+(owner?'':'\nConserva este correo: contiene el enlace privado de tu pedido.');
 return {from,to:owner?ownerRecipients:[o.customer_email],subject:title+' '+o.public_number+' · Camicat',text,
  html:'<div style="background:#e5eadf;padding:24px 12px;color:#263c30;font:16px/1.6 Arial,sans-serif"><div style="max-width:560px;margin:auto;background:#f8f6ee;border:1px solid #c8d2c1;border-radius:18px;padding:26px"><p style="font-size:12px;letter-spacing:2px;color:#365742">CAMICAT · HECHO A MANO</p><h1 style="font:600 30px/1.2 Arial,sans-serif">'+escape(title)+'</h1>'+lines.slice(1).map(t=>'<p>'+escape(t)+'</p>').join('')+'<p><a href="'+escape(link)+'" style="display:inline-block;background:#365742;color:#fffdf6;padding:12px 20px;border-radius:10px;text-decoration:none">'+cta+'</a></p>'+(owner?'':'<p>Gracias por elegir el trabajo hecho a mano de Juany y Gabriel, desde Requínoa.</p><p style="font-size:13px">Conserva este correo: contiene el enlace privado de tu pedido.</p>')+'</div></div>'};
}

export function createMailer({db,rpc,key,from,origin,ownerRecipients=[],getOwnerRecipients,fetchMail=fetch}) {
 const configured=Boolean(key&&from);
 async function dispatch(id) {
  if(!configured)return 'unconfigured';
  const recipients=getOwnerRecipients?await getOwnerRecipients():ownerRecipients;
  if(!recipients.length)return 'unconfigured';
  const notes=await db('rpc/camicat_claim_notifications','',{method:'POST',body:{p:{id}}});
  await Promise.all(notes.map(async n=>{
   const filter='?id=eq.'+n.id+'&lease_id=eq.'+n.lease_id+'&state=eq.sending';
   let state='failed';
   try {
    // Freeze the provider payload before sending, so every retry has the same key and body.
    if(!n.message&&!n.tracking_token&&n.kind.startsWith('customer_')) {
     const [receipt]=await db('camicat_order_notifications','?select=tracking_token&order_id=eq.'+id+'&kind=eq.customer_receipt&limit=1');
     n.tracking_token=receipt?.tracking_token||null;
    }
    const message=n.message||buildMessage(n,{from,origin,ownerRecipients:recipients});
    if(!n.message)await db('camicat_order_notifications',filter,{method:'PATCH',body:{message}});
    const r=await fetchMail('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'camicat-mail-'+n.id},signal:AbortSignal.timeout(4500),body:JSON.stringify(message)});
    state=r.ok?'sent':'failed';
   }catch { /* The saved request and outbox survive provider outages. */ }
   const result=await db('camicat_order_notifications',filter,{method:'PATCH',prefer:'return=representation',body:{state,lease_id:null,lease_until:null,retry_after:new Date(Date.now()+60000).toISOString(),...(state==='sent'?{sent_at:new Date().toISOString()}:{})}});
   if(result.length&&n.kind==='customer_receipt')await db('camicat_orders','?id=eq.'+id,{method:'PATCH',body:{mail_status:state}});
  }));
  const receipt=await db('camicat_order_notifications','?select=state&order_id=eq.'+id+'&kind=eq.customer_receipt&limit=1');
  const paid=await db('camicat_order_notifications','?select=state&order_id=eq.'+id+'&kind=eq.customer_paid&limit=1');
  return paid[0]?.state||receipt[0]?.state||'pending';
 }
 async function receive(o,token) {if(o.mail_status==='sent'){await dispatch(o.id);return 'sent';}await rpc('camicat_queue_receipt',{id:o.id,token});return dispatch(o.id);}
 async function summary(ids) {
  if(!ids.length)return [];
  return db('camicat_order_notifications','?select=order_id,kind,state,attempts&order_id=in.('+ids.join(',')+')&order=created_at.desc&limit=1000');
 }
 return {configured,dispatch,receive,summary};
}
