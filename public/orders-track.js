'use strict';
(()=>{
 const A=window.CamicatOrders,{node}=A,$=x=>document.getElementById(x);
 let revision=0;
 function historyList(){
  const items=A.list();$('trackHistory').replaceChildren(...items.map(o=>{const li=node('li'),a=node('a',o.number);a.href=A.link(o.token,o.paid===true);li.append(a,node('small',' · '+A.date(o.date)));return li;}));
  if(!items.length)$('trackHistory').append(node('li','Aún no hay solicitudes guardadas.'));
  $('clearHistory').hidden=!items.length;
 }
 $('clearHistory').onclick=()=>{A.forget();historyList();};
 function show({order:o,events}){
  const title=node('h3',o.public_number),status=node('span',A.states[o.status]||o.status);
  status.className='order-state';
  const heading=node('div');heading.className='order-status-heading';heading.append(title,status);
  const nextSteps={
   recibido:'Juany y Gabriel revisarán tu solicitud y confirmarán disponibilidad, precio y entrega contigo.',
   cotizado:'Revisa el total y las condiciones acordadas con CamiCat antes de confirmar tu pedido.',
   confirmado:'Tu pago ya está confirmado. Juany y Gabriel comenzarán a preparar tus piezas.',
   preparando:'Estamos preparando tus piezas en el taller. Aquí aparecerá la siguiente actualización.',
   listo:'Tu pedido está listo para retirar. Revisa el punto y horario coordinados con CamiCat.',
   enviado:'Tu pedido ya va en camino. Revisa el último aviso de entrega.',
   entregado:'Gracias por elegir el trabajo de Juany y Gabriel. Conserva este enlace si necesitas consultar tu pedido.',
   cancelado:'Tu pedido está cancelado. Puedes consultar los detalles con CamiCat usando tu número de solicitud.'
  };
  const followup=node('div');followup.className='order-followup';
  followup.append(node('strong','Qué sigue'),node('p',o.next_step||nextSteps[o.status]||'Consulta los detalles de tu pedido con CamiCat.'));
  const paid=node('p','Pago confirmado · Gracias por apoyar el trabajo de Juany y Gabriel.');paid.className='tracking-paid';const rows=[heading,paid,followup];
  if(o.total!==null)rows.push(node('p','Total informado por Camicat: '+A.money(o.total)));
  else if(o.estimate!==null)rows.push(node('p','Subtotal referencial: '+A.money(o.estimate)));
  if(o.tracking)rows.push(node('p','Número de seguimiento: '+o.tracking));
  if(o.items.length){const list=node('ul');list.append(...o.items.map(i=>node('li',i.quantity+' × '+i.name)));const label=node('p','Tu selección');label.className='order-detail-label';rows.push(label,list);}
  const timeline=node('ol');timeline.className='order-timeline';
  for(const e of events){const li=node('li'),when=node('time',A.date(e.created_at));when.dateTime=e.created_at;li.append(node('strong',A.states[e.status]||e.status),node('br'),when);if(e.detail)li.append(node('div',e.detail));timeline.append(li);}
  const timelineLabel=node('p','Historial de tu pedido');timelineLabel.className='order-detail-label';
  rows.push(timelineLabel,timeline);$('trackResult').replaceChildren(...rows);$('trackResult').hidden=false;
 }
 async function fetchTrack(t){
  const key=++revision;
  $('trackResult').hidden=true;
  if(!A.cap.test(t)){$('trackStatus').textContent=t?'Ese enlace no corresponde al seguimiento de Camicat.':'';return;}
  $('trackStatus').textContent='Consultando al taller…';
  try{const data=await A.request('track',{token:t});if(key!==revision)return;if(data.order.payment_status!=='paid'){location.replace('/pagar.html#'+t);return;}show(data);$('trackStatus').textContent='';}catch(e){if(key!==revision)return;if(e.code==='payment_required'){location.replace('/pagar.html#'+t);return;}$('trackStatus').textContent=e.message;}
 }
 $('trackForm').onsubmit=e=>{
  e.preventDefault();let t='';
  try{const u=new URL($('trackLink').value.trim());if(u.origin===location.origin&&u.pathname==='/pedidos.html')t=u.hash.slice(1);}catch{}
  if(!A.cap.test(t)){$('trackStatus').textContent='Pega el enlace privado completo de Camicat.';return;}
  $('trackLink').value='';if(location.hash.slice(1)===t)fetchTrack(t);else location.hash=t;
 };
 window.addEventListener('hashchange',()=>fetchTrack(location.hash.slice(1)));
 historyList();fetchTrack(location.hash.slice(1));
})();
