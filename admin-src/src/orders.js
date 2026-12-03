export function createOrders(client){
 const A=window.CamicatOrders;
 if(!A)return {connect(){}};
 const $=x=>document.getElementById(x),{node}=A;
 const initialCode=new URLSearchParams(window.location.search).get('pedido')||'';
 let focusCode=/^CAM-[0-9A-F]{16}$/.test(initialCode)?initialCode:'';
 let access=null,filter=focusCode?'all':'pending',rows=[],generation=0,notifications=[],timer=null,polling=false;
 const stages={recibido:['cotizado','confirmado','cancelado'],cotizado:['confirmado','cancelado'],confirmado:['preparando','cancelado'],preparando:['listo','enviado','cancelado'],listo:['entregado','enviado','cancelado'],enviado:['entregado']};
 async function run(action,p){
  const {data}=await client.auth.getSession();
  if(!data.session?.access_token)throw Error('Tu sesión terminó. Vuelve a entrar al panel.');
  return A.request(action,p,data.session.access_token);
 }
 function alertSummary(d){
  const count=Number(d.needsResponse)||0,b=$('staffOrderNotice');
  b.hidden=!count;b.querySelector('span').textContent=count===1?'Tienes una solicitud que requiere respuesta.':'Tienes '+count+' solicitudes que requieren respuesta.';
  $('staffOrderCount').textContent=count?' ('+count+')':'';
  $('staffMailStatus').textContent=d.mailConfigured?'Envío configurado · revisa el estado de cada aviso.':'Correos pendientes de configuración. Revisa esta bandeja para gestionar las solicitudes.';
 }
 async function poll(){if(!access||polling||document.visibilityState==='hidden')return;const g=generation;polling=true;
  try{const d=await run('staff-alerts');if(access&&g===generation)alertSummary(d);}catch{/* Keep editing; the refresh button can report errors. */}finally{polling=false;}
 }
 function label(text,element){const l=node('label',text);l.append(element);return l;}
 function render(){
  const shown=rows.filter(o=>filter==='all'||(filter==='pending'&&['recibido','cotizado'].includes(o.status))||(filter==='work'&&['confirmado','preparando','listo','enviado'].includes(o.status)));
  const focused=focusCode&&shown.find(o=>o.public_number===focusCode);
  if(focused)shown.unshift(...shown.splice(shown.indexOf(focused),1));
  $('staffOrdersList').replaceChildren(...shown.map(card));
  for(const b of document.querySelectorAll('[data-order-filter]'))b.setAttribute('aria-pressed',String(b.dataset.orderFilter===filter));
  if(!shown.length)$('staffOrdersList').append(node('p','No hay solicitudes en esta vista.'));
 }
 function lineName(item){
  const label=item.name?.trim()||item.groupName?.trim()||'Pieza',color=item.colorName?.trim();
  if(!color)return label;
  const words=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').match(/[a-z0-9]+/g)?.join(' ')||'';
  return (' '+words(label)+' ').includes(' '+words(color)+' ')?label:label+' · '+color;
 }
 function card(o){
  const item=node('details'),dl=node('dl');item.className='order-item';item.open=o.public_number===focusCode;
  item.append(node('summary',o.public_number+' · '+(A.states[o.status]||o.status)),dl);
  const pairs=[['Tipo',o.kind==='catalogo'?'Catálogo':'Joya personalizada'],['Cliente',o.customer_name],['Correo del cliente',o.customer_email],['Teléfono',o.customer_phone],['Dirección',[o.shipping_address?.street,o.shipping_address?.apartment].filter(Boolean).join(', ')],['Pago',o.payment_status==='paid'?'Pagado con Webpay':o.payment_status==='pending'?'Pago iniciado · pendiente de aprobación':'Pendiente de pago'],['Recibido',A.date(o.created_at)],['Entrega',o.delivery==='retiro'?'Retiro en Requínoa':o.delivery==='envio'?[o.commune,o.region].filter(Boolean).join(', '):'Por definir'],['Selección',o.items.map(x=>x.quantity+' × '+lineName(x)).join(' · ')],['Solicitud',o.note],['Subtotal referencial',o.estimate===null?'':A.money(o.estimate)],['Total acordado',o.total===null?'':A.money(o.total)],['Correo',o.mail_status==='sent'?'Aceptado por el servicio de correo':o.mail_status==='failed'?'Falló el envío':'No confirmado'],['Último aviso',o.next_step],['Seguimiento',o.tracking]];
  for(const [k,v] of pairs)if(v)dl.append(node('dt',k),node('dd',v));
  const notes=notifications.filter(n=>n.order_id===o.id);
  if(notes.length){
   const box=node('div'),heading=node('strong','Avisos por correo');box.className='mail-delivery';box.append(heading);
   const kinds={customer_receipt:'Recepción del pedido',owner_request:'Aviso a los dueños',customer_update:'Actualización al cliente',owner_paid:'Pago a los dueños',customer_paid:'Pago al cliente'};
   const states={sent:'Aceptado por el servicio de correo',pending:'Pendiente',sending:'Enviando',failed:'Envío fallido · se puede reintentar',review:'Requiere revisión antes de reenviar'};
   for(const n of notes)box.append(node('p',(kinds[n.kind]||n.kind)+' · '+(states[n.state]||n.state)));
   if(notes.some(n=>['pending','failed'].includes(n.state))){const retry=node('button','Reintentar correos pendientes'),result=node('p');retry.type='button';result.setAttribute('role','status');
    retry.onclick=async()=>{const g=generation;retry.disabled=true;try{const d=await run('staff-retry-mail',{id:o.id});if(!access||g!==generation)return;
     notifications=notifications.filter(n=>n.order_id!==o.id).concat(d.notifications);render();$('staffOrdersStatus').textContent=d.mailConfigured?'Intento terminado. Revisa el estado de los avisos.':'Falta configurar el servicio de correo.';
    }catch(e){result.textContent=e.message;}finally{retry.disabled=false;}};box.append(retry,result);
   }
   item.append(box);
  }
  if(!stages[o.status])return item;
  const f=node('form'),s=node('select'),amount=node('input'),detail=node('textarea'),tracking=node('input'),save=node('button','Guardar estado'),status=node('p');
  save.type='submit';status.setAttribute('role','status');s.required=true;
  for(const k of ['',...stages[o.status].filter(k=>(k!=='enviado'||o.delivery==='envio')&&(!['preparando','listo','enviado','entregado'].includes(k)||o.payment_status==='paid'))]){const opt=node('option',A.states[k]||'Elige el nuevo estado');opt.value=k;s.append(opt);}
  amount.type='number';amount.min='1';amount.max='99999999';amount.step='1';amount.value=o.total??'';
  detail.maxLength=260;tracking.maxLength=120;
  const mode=node('select'),commune=node('input'),region=node('input'),street=node('input');for(const [value,text]of [['','Seleccionar entrega'],['retiro','Retiro en Requínoa'],['envio','Despacho']]){const option=node('option',text);option.value=value;mode.append(option);}mode.value=['retiro','envio'].includes(o.delivery)?o.delivery:'';commune.value=o.commune||'';region.value=o.region||'';street.value=o.shipping_address?.street||'';commune.maxLength=70;region.maxLength=70;street.maxLength=160;const deliveryFields=node('div');deliveryFields.className='order-delivery-edit';deliveryFields.append(label('Modalidad de entrega',mode),label('Comuna',commune),label('Región',region),label('Calle y número',street));mode.onchange=()=>{for(const x of [commune,region,street])x.closest('label').hidden=mode.value!=='envio';commune.required=region.required=mode.value==='envio';};mode.onchange();
  const regionName=o.region?.normalize('NFC').toLowerCase().replace(/[^a-z]/g,'');
  const communeName=o.commune?.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const local=o.delivery==='envio'&&['machali','rancagua'].includes(communeName)&&['libertadorgeneralbernardoohiggins','ohiggins','regiondeohiggins'].includes(regionName);
  const af=label('Total en CLP, incluido el despacho',amount),tf=label(local?'Número de seguimiento (opcional para despacho local)':'Número de seguimiento del transportista',tracking);
  const sync=()=>{save.textContent=s.value==='confirmado'?'Confirmar y habilitar el pago':'Guardar estado';af.hidden=!['cotizado','confirmado'].includes(s.value);deliveryFields.hidden=af.hidden;mode.required=!af.hidden;commune.required=region.required=!af.hidden&&mode.value==='envio';amount.required=!af.hidden;tf.hidden=s.value!=='enviado';tracking.required=!tf.hidden&&!local;detail.required=!af.hidden||['listo','enviado'].includes(s.value);detail.placeholder=s.value==='listo'?'Punto y horario de retiro':s.value==='enviado'?(local?'Detalle de la entrega y horario estimado':'Transportista y plazo estimado'):'Condiciones o plazo acordado';};
  s.onchange=sync;sync();
  f.append(label('Siguiente estado',s),af,deliveryFields,label('Mensaje visible para el cliente',detail),tf,save,status);item.append(f);
  f.onsubmit=async e=>{e.preventDefault();save.disabled=true;status.textContent='Guardando…';
   try{const d=await run('staff-update',{...(!af.hidden?{delivery:mode.value,commune:commune.value,region:region.value,address:{street:street.value,apartment:o.shipping_address?.apartment||''}}:{}),id:o.id,status:s.value,total:!af.hidden&&amount.value!==''?Number(amount.value):null,detail:detail.value,tracking:tracking.value});
    if(!access)return;await load();$('staffOrdersStatus').textContent='Estado actualizado: '+A.states[d.order.status]+'. Revisa los avisos por correo en el pedido.';
   }catch(e){status.textContent=e.message;}finally{save.disabled=false;}
  };
  return item;
 }
 async function load(){if(!access)return;const v=++generation;$('staffOrdersStatus').textContent='Cargando solicitudes…';
  try{const d=await run('staff-list',focusCode?{orderCode:focusCode}:undefined);if(v!==generation)return;rows=d.orders;notifications=d.notifications||[];alertSummary(d);render();$('staffOrdersStatus').textContent=focusCode&&!rows.some(o=>o.public_number===focusCode)?'No encontramos el pedido '+focusCode+'.':rows.length?rows.length+' solicitudes recientes.':'Todavía no hay solicitudes.';$('staffAuditNav').hidden=!d.actor.audit;$('staffAudit').hidden=!d.actor.audit;}
  catch(e){if(v===generation)$('staffOrdersStatus').textContent=e.message;}
 }
 async function audit(){if(!access)return;const v=generation;$('staffAuditStatus').textContent='Cargando movimientos…';
  try{const d=await run('audit');if(v!==generation)return;
   $('staffAuditList').replaceChildren(...d.events.map(o=>{const li=node('li'),catalog=o.action==='catalogo_publicado';li.append(node('strong',(catalog?'Publicó el catálogo':o.action==='pago_confirmado'?'Recibió un pago':'Cambió el estado del pedido')+' · '+o.subject),node('div',o.actor_label+' · '+A.date(o.occurred_at)),node('div',catalog?'Revisión '+o.detail.anterior+' → '+o.detail.nueva:o.action==='pago_confirmado'?A.money(o.detail.monto):[A.states[o.detail.anterior],A.states[o.detail.nuevo]].filter(Boolean).join(' → ')));return li;}));
   $('staffAuditStatus').textContent=d.events.length?'Últimos movimientos guardados.':'No hay movimientos registrados aún.';
  }catch(e){if(v===generation)$('staffAuditStatus').textContent=e.message;}
 }
 $('refreshStaffOrders').onclick=load;$('refreshStaffAudit').onclick=audit;
 for(const b of document.querySelectorAll('[data-order-filter]'))b.onclick=()=>{focusCode='';filter=b.dataset.orderFilter;for(const x of document.querySelectorAll('[data-order-filter]'))x.setAttribute('aria-pressed',String(x===b));render();};
 $('staffOrderNotice').querySelector('a').onclick=()=>void load();
 return {connect(user){access=user;clearInterval(timer);timer=null;if(user){void load();timer=setInterval(poll,60000);return;}++generation;rows=[];notifications=[];$('staffOrderNotice').hidden=true;$('staffOrderCount').textContent='';$('staffMailStatus').textContent='';$('staffOrdersList').replaceChildren();$('staffAuditList').replaceChildren();$('staffAudit').hidden=true;$('staffAuditNav').hidden=true;}};
}
