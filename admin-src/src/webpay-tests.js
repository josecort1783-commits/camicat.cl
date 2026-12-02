export function createWebpayTestTools(client){
 const $=id=>document.getElementById(id),check=$('webpayTestCheck'),start=$('webpayTestStart'),status=$('webpayTestStatus');
 if(!check||!start||!status)return {connect(){}};
 const validation=$('validationPay'),refresh=$('validationRefresh'),receiptLink=$('validationReceiptLink');
 let validationCompleted=false,validationChecking=false;
 let access=null,generation=0,busy=false,ready=false,validationPending=false;
 let validationForm=null,retryReference=null;
 const errors={staff_only:'Tu sesión no permite realizar esta prueba. Entra nuevamente con tu cuenta autorizada.',test_disabled:'Las pruebas de Webpay están desactivadas.',test_not_configured:'Falta configurar la conexión de pruebas en el servidor.',integration_only:'La herramienta solo permite el ambiente de integración.',provider_unavailable:'No pudimos conectar con Webpay. Intenta nuevamente; no se creó una venta.'};
 const sync=()=>{check.disabled=!access||busy||validationPending;start.disabled=!access||busy||validationPending||!ready;if(validation)validation.disabled=!access||busy||validationPending||validationCompleted||validationChecking;if(refresh)refresh.disabled=!access||validationPending||validationChecking;};
 const tab=document.defaultView, last=$('webpayLastOrder'), copy=$('webpayCopy');
 const storageKey=id=>'camicat.webpay.last-order.'+id;
 function showLastOrder(order){
  if(!last)return;
  last.hidden=!/^CT[a-f0-9]{20}$/.test(order||'');
  last.textContent=last.hidden?'':'Último intento en esta pestaña: '+order+'. El número identifica la prueba; por sí solo no confirma que fue aprobada.';
 }
 function restoreOrder(){
  let order=null;
  try{if(access)order=tab.sessionStorage.getItem(storageKey(access.id));}catch{}
  showLastOrder(order);
 }
 if(copy)copy.onclick=async()=>{
  if(!access)return;
  const g=generation;
  try{await tab.navigator.clipboard.writeText($('webpaySampleNumber').textContent.replace(/\s/g,''));if(g===generation)status.textContent='Número de prueba copiado. Puedes pegarlo en Webpay.';}
  catch{if(g===generation)status.textContent='Mantén pulsado el número de prueba para copiarlo manualmente.';}
 };
 tab.addEventListener('pageshow',event=>{
  if(!event.persisted||!access)return;
  ++generation;busy=false;ready=false;validationChecking=false;validationPending=false;validationForm?.remove();validationForm=null;retryReference=null;if(validation)validation.textContent='Pagar $50 con Webpay';restoreOrder();sync();if(refresh)loadValidation();
  status.textContent='Volviste al panel. Si no viste un comprobante, no des la prueba por aprobada. Comprueba la conexión para iniciar otro intento.';
 });
 async function request(method){
  const {data,error}=await client.auth.getSession();if(error||!data.session?.access_token)throw Error(errors.staff_only);
  const r=await fetch('/api/webpay-test',{method,headers:{Authorization:'Bearer '+data.session.access_token,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify({action:'create_test'})}:{}),cache:'no-store',signal:AbortSignal.timeout(25000)});
  const result=await r.json().catch(()=>null);if(!r.ok)throw Error(errors[result?.code]||'No pudimos preparar la prueba. No se creó una venta.');return result;
 }
 async function loadValidation() {
  if(!access||validationChecking||validationPending)return;
  const active=generation;
  validationChecking=true;sync();
  const message=$('validationMessage');
  message.textContent='Consultando el estado de la validación…';
  try {
   const {data,error}=await client.auth.getSession();
   if(error||!data.session?.access_token)throw Error(errors.staff_only);
   const response=await fetch('/api/validation-pay',{headers:{Authorization:'Bearer '+data.session.access_token},cache:'no-store',signal:AbortSignal.timeout(25000)});
   const result=await response.json();
   if(active!==generation)return;
   if(!response.ok)throw Error(result.message);
   validationCompleted=result.state==='paid';
   if(validationCompleted) {
    validation.textContent='Pago de $50 confirmado';
    $('validationSummary').hidden=false;
    $('validationReference').textContent=result.reference;
    $('validationApproval').textContent=result.approval||'Registrada';
    receiptLink.hidden=result.receiptUrl!=='/api/validation-receipt';
    message.textContent='La validación está completada. Puedes consultar y guardar el comprobante.';
   } else {
    $('validationSummary').hidden=true;
    receiptLink.hidden=true;
    message.textContent=result.state==='not_started'?'La validación aún está por realizar.':'Estado consultado. Revisa el último intento antes de continuar.';
   }
  } catch(error) {if(active===generation)message.textContent=error.message;}
  finally {if(active===generation){validationChecking=false;sync();}}
 }
 if(refresh)refresh.onclick=loadValidation;
 if(validation) validation.onclick=async()=>{
  if(!access||busy||validationPending||validationCompleted||validationChecking)return;
  const active=generation;
  validationPending=true;
  sync();
  let submitted=false;
  const message=$('validationMessage');
  message.textContent='Preparando el pago seguro de $50…';
  try {
   const {data,error}=await client.auth.getSession();
   if(active!==generation) return;
   if(error||!data.session?.access_token)throw Error(errors.staff_only);
   const response=await fetch('/api/validation-pay',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify(retryReference?{restart:retryReference}:{}),cache:'no-store',signal:AbortSignal.timeout(35000)});
   const result=await response.json();
   if(active!==generation)return;
   if(result.code==='restart_available'&&/^CV[a-f0-9]{20}$/.test(result.order)) {
    retryReference=result.order;
    validation.textContent='Iniciar nuevo intento de $50';
    message.textContent=result.message;
    return;
   }
   if(!response.ok)throw Error(result.message);
   retryReference=null;
   if(result.url!=='https://webpay3g.transbank.cl/webpayserver/initTransaction'||!/^[a-f0-9]{64}$/i.test(result.token))throw Error('Respuesta de pago inválida.');
   const form=document.createElement('form'), token=document.createElement('input');
   form.method='POST';form.action=result.url;form.target='_self';form.hidden=true;
   token.type='hidden';token.name='token_ws';token.value=result.token;
   form.append(token);document.body.append(form);
   validationForm=form;
   message.textContent='Abriendo Webpay para pagar $50…';
   form.submit();
   submitted=true;
  }catch(error){retryReference=null;validation.textContent='Pagar $50 con Webpay';message.textContent=error.name==='TimeoutError'?'La conexión tardó demasiado. Puedes volver a comprobar el pago.':error.message;}finally{
   if(active===generation&&!submitted){validationPending=false;validationForm?.remove();validationForm=null;sync();}
  }
 };
 check.onclick=async()=>{
  if(!access||busy)return;const g=generation;busy=true;sync();status.textContent='Comprobando la conexión segura…';
  try{const result=await request('GET');if(g!==generation)return;ready=result.enabled===true&&result.mode==='integration'&&result.amount===1000;status.textContent=ready?'Webpay de pruebas preparado. No uses tarjetas reales.':'La conexión aún no está preparada para pruebas.';}
  catch(e){if(g===generation){ready=false;status.textContent=e.name==='TimeoutError'?'La comprobación tardó demasiado. Puedes reintentar.':e.message;}}
  finally{if(g===generation){busy=false;sync();}}
 };
 start.onclick=async()=>{
  if(!access||busy||!ready)return;const g=generation;busy=true;sync();status.textContent='Preparando una transacción simulada…';
  try{
   const result=await request('POST');if(g!==generation||!access)return;
   const url=new URL(result.url);
   if(result.mode!=='integration'||result.amount!==1000||url.origin!=='https://webpay3gint.transbank.cl'||url.pathname!=='/webpayserver/initTransaction'||url.search||url.hash||url.username||url.password||!/^[a-f0-9]{64}$/i.test(result.token))throw Error('La respuesta no corresponde al ambiente de pruebas.');
   const form=document.createElement('form');form.method='POST';form.action=url.href;
   const token=document.createElement('input');token.type='hidden';token.name='token_ws';token.value=result.token;form.append(token);document.body.append(form);
   ready=false;
   if(/^CT[a-f0-9]{20}$/.test(result.buyOrder)){
    try{tab.sessionStorage.setItem(storageKey(access.id),result.buyOrder);}catch{}
    showLastOrder(result.buyOrder);
   }
   status.textContent='Abriendo Webpay de pruebas…';
   try{form.submit();}finally{form.remove();}
  }catch(e){if(g===generation)status.textContent=e.name==='TimeoutError'?'Webpay tardó demasiado. Comprueba la conexión antes de reintentar.':e.message;}
  finally{if(g===generation){busy=false;sync();}}
 };
 return {connect(user){++generation;
  if(access&&access.id!==user?.id){try{tab.sessionStorage.removeItem(storageKey(access.id));}catch{}}
  validationPending=false;validationChecking=false;validationCompleted=false;validationForm?.remove();validationForm=null;retryReference=null;if(validation)validation.textContent='Pagar $50 con Webpay';
  if(receiptLink)receiptLink.hidden=true;
  if($('validationSummary'))$('validationSummary').hidden=true;
  access=user;restoreOrder();ready=false;busy=false;status.textContent=user?'Comprueba la conexión antes de abrir el pago simulado.':'Inicia sesión para comprobar la conexión de pruebas.';sync();if(user&&refresh)loadValidation();}};
}
