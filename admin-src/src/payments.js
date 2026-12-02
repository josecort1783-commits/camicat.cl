export function createPayments(client){
 const A=window.CamicatOrders;if(!A)return {connect(){}};const $=id=>document.getElementById(id);let connected=false,generation=0,payments=[],filter='all';
 const names={paid:'Pagado',open:'Formulario abierto',creating:'Preparando pago',verifying:'Verificando con el banco',review:'Requiere revisión',failed:'No aprobado',cancelled:'Cancelado sin pago'};
 function render(){
  const paid=payments.filter(x=>x.state==='paid');$('paymentSalesCount').textContent=String(paid.length);$('paymentSalesTotal').textContent=A.money(paid.reduce((sum,x)=>sum+x.amount,0));$('paymentPendingCount').textContent=String(payments.filter(x=>['open','creating','verifying','review'].includes(x.state)).length);
  const rows=payments.filter(x=>filter==='all'||filter==='paid'&&x.state==='paid'||filter==='pending'&&['open','creating','verifying','review'].includes(x.state)||filter==='failed'&&['failed','cancelled'].includes(x.state));
  $('staffPaymentsList').replaceChildren(...rows.map(x=>{
   const row=A.node('article');row.className='payment-admin-row';const identity=A.node('div');identity.append(A.node('strong',x.order?.public_number||x.buy_order),A.node('span',x.order?.customer_name||'Pedido de Camicat'),A.node('small',A.date(x.paid_at||x.created_at)));
   const amount=A.node('div');amount.className='payment-admin-amount';amount.append(A.node('strong',A.money(x.amount)),A.node('span',names[x.state]||'Por revisar'));
   const detail=A.node('p','Orden Webpay: '+x.buy_order+(x.approval_code?' · Autorización: '+x.approval_code:''));detail.className='payment-admin-detail';row.append(identity,amount,detail);return row;
  }));
  $('staffPaymentsEmpty').hidden=rows.length>0;
 }
 async function load(){if(!connected)return;const turn=++generation;$('staffPaymentsStatus').textContent='Cargando pagos…';$('refreshStaffPayments').disabled=true;
  try{const {data}=await client.auth.getSession();if(!data.session?.access_token)throw Error('Entra nuevamente al panel.');const d=await A.request('staff-payments',{},data.session.access_token);if(!connected||turn!==generation)return;payments=d.payments;render();$('staffPaymentsStatus').textContent='Últimos '+payments.length+' intentos · actualizado '+new Date().toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit'});}
  catch(e){if(turn===generation)$('staffPaymentsStatus').textContent=e.message;}
  finally{if(turn===generation)$('refreshStaffPayments').disabled=false;}
 }
 $('refreshStaffPayments').onclick=load;$('staffPaymentFilter').onchange=e=>{filter=e.target.value;render();};
 return {connect(user){connected=Boolean(user);if(user)void load();else{++generation;payments=[];render();$('staffPaymentsStatus').textContent='';}}};
}
