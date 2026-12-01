export function createWebpayTestTools(client){
 const $=id=>document.getElementById(id),check=$('webpayTestCheck'),start=$('webpayTestStart'),status=$('webpayTestStatus');
 if(!check||!start||!status)return {connect(){}};
 let access=null,generation=0,busy=false,ready=false;
 const errors={staff_only:'Tu sesión no permite realizar esta prueba. Entra nuevamente con tu cuenta autorizada.',test_disabled:'Las pruebas de Webpay están desactivadas.',test_not_configured:'Falta configurar la conexión de pruebas en el servidor.',integration_only:'La herramienta solo permite el ambiente de integración.',provider_unavailable:'No pudimos conectar con Webpay. Intenta nuevamente; no se creó una venta.'};
 const sync=()=>{check.disabled=!access||busy;start.disabled=!access||busy||!ready;};
 async function request(method){
  const {data,error}=await client.auth.getSession();if(error||!data.session?.access_token)throw Error(errors.staff_only);
  const r=await fetch('/api/webpay-test',{method,headers:{Authorization:'Bearer '+data.session.access_token,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify({action:'create_test'})}:{}),cache:'no-store',signal:AbortSignal.timeout(25000)});
  const result=await r.json().catch(()=>null);if(!r.ok)throw Error(errors[result?.code]||'No pudimos preparar la prueba. No se creó una venta.');return result;
 }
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
   status.textContent='Abriendo Webpay de pruebas…';form.submit();form.remove();
  }catch(e){if(g===generation)status.textContent=e.name==='TimeoutError'?'Webpay tardó demasiado. Comprueba la conexión antes de reintentar.':e.message;}
  finally{if(g===generation){busy=false;sync();}}
 };
 return {connect(user){++generation;access=user;ready=false;busy=false;status.textContent=user?'Comprueba la conexión antes de abrir el pago simulado.':'Inicia sesión para comprobar la conexión de pruebas.';sync();}};
}
