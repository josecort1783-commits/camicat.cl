import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {limitedText} from './limited-request-body.mjs';
import {STORE_URL,SUPABASE_URL,SUPABASE_KEY} from '../admin-src/src/config.js';
const gateway='https://webpay3g.transbank.cl';
const checkout=gateway+'/webpayserver/initTransaction';
const api=gateway+'/rswebpaytransaction/api/webpay/v1.2/transactions';
const cap=/^[a-f0-9]{64}$/i, reference=/^CP[a-f0-9]{20}$/;
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'};
const cookieName='__Host-camicat-payment';
const result=(body,status=200,extra={})=>Response.json(body,{status,headers:{...headers,...extra}});
const hash=value=>createHash('sha256').update(value).digest('hex');
export function validPaymentCheckout(value){try{return new URL(value).href===checkout;}catch{return false;}}
export function paymentMatches(data,a){return data?.buy_order===a.buy_order&&data.session_id===a.session_id&&data.amount===a.amount;}
export function paymentCookie(ref,key,now=Date.now()){
 const value=Buffer.from(JSON.stringify({ref,expires:now+86400000})).toString('base64url');
 return `${cookieName}=${value}.${createHmac('sha256',key).update(value).digest('base64url')}; Path=/; Max-Age=86400; Secure; HttpOnly; SameSite=Lax`;
}
export function paymentCookieRef(req,key,now=Date.now()){
 try{
  const value=req.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  if(!value||value.length>512)return null;
  const [body,sig,...extra]=value.split('.');if(extra.length||!sig)return null;
  const actual=Buffer.from(sig,'base64url'),expected=createHmac('sha256',key).update(body).digest();
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;
  const data=JSON.parse(Buffer.from(body,'base64url').toString());
  return reference.test(data.ref)&&Number.isFinite(data.expires)&&data.expires>now&&data.expires<=now+86400000?data.ref:null;
 }catch{return null;}
}
async function jsonRead(fetcher,url,method,head,body){
 const r=await fetcher(url,{method,headers:{...head,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8500)});
 const data=await r.json().catch(()=>null);
 if(!r.ok||!data){const error=Error(data?.message||'upstream_error');error.status=r.status;throw error;}
 return data;
}
export function createCustomerPayments({fetcher=fetch,env=process.env,now=()=>Date.now()}={}){
 const key=env.CAMICAT_CHECKOUT_LEDGER_KEY;
 const ready=()=>typeof key==='string'&&key.length>=40&&env.CAMICAT_WEBPAY_PROD_API_KEY&&/^\d{12}$/.test(env.CAMICAT_WEBPAY_PROD_COMMERCE_CODE||'');
 const ledger=p=>jsonRead(fetcher,SUPABASE_URL+'/rest/v1/rpc/camicat_checkout_order','POST',{apikey:SUPABASE_KEY},{secret:key,p});
 const provider=(method,token='',body)=>jsonRead(fetcher,api+(token?'/'+token:''),method,{'Tbk-Api-Key-Id':env.CAMICAT_WEBPAY_PROD_COMMERCE_CODE,'Tbk-Api-Key-Secret':env.CAMICAT_WEBPAY_PROD_API_KEY},body);
 async function record(data,bundle){
  const a=bundle.attempt;if(!a||!paymentMatches(data,a))throw Error('payment_mismatch');
  if(data.status==='AUTHORIZED'&&data.response_code===0)return ledger({operation:'paid',reference:a.buy_order,token:a.token,amount:data.amount,approval:String(data.authorization_code||''),paymentType:String(data.payment_type_code||''),installments:Number.isInteger(data.installments_number)?data.installments_number:0});
  if(['FAILED','REVERSED','NULLIFIED'].includes(data.status))return ledger({operation:'failed',reference:a.buy_order,token:a.token});
  return bundle;
 }
 async function reconcile(bundle){
  if(bundle.attempt?.token&&['open','verifying','review'].includes(bundle.attempt.state))bundle=await record(await provider('GET',bundle.attempt.token),bundle);
  return bundle;
 }
 async function notify(bundle){
  if(bundle.order?.payment_status!=='paid'||!bundle.attempt?.token)return;
  try{const notification=await jsonRead(fetcher,SUPABASE_URL+'/functions/v1/camicat-orders','POST',{Origin:STORE_URL,apikey:SUPABASE_KEY},{action:'payment-notify',key,reference:bundle.attempt.buy_order,token:bundle.attempt.token});bundle.emailStatus=notification.emailStatus;}catch{/* Payment remains approved. The transactional outbox retains its notifications. */}
 }
 function view(bundle){
  const o=bundle.order,a=bundle.attempt,paid=o.payment_status==='paid';
  return {order:{public_number:o.public_number,kind:o.kind,status:o.status,delivery:o.delivery,commune:o.commune,region:o.region,items:o.items,estimate:o.estimate,total:o.total,shipping_fee:o.shipping_fee,next_step:o.next_step,payment_status:o.payment_status,paid_at:o.paid_at},
   payment:a?{state:a.state,reference:a.buy_order,amount:a.amount,approval:paid?a.approval_code:null,paid_at:a.paid_at}:null,
   canPay:!paid&&o.status==='confirmado'&&Number.isInteger(o.total)&&o.total>0&&['retiro','envio'].includes(o.delivery)&&o.next_step?.length>=5,
   paymentUrl:cap.test(bundle.trackingToken||'')?'/pagar.html#'+bundle.trackingToken:null,
   trackingUrl:paid&&cap.test(bundle.trackingToken||'')?'/pedidos.html#'+bundle.trackingToken:null,
   emailStatus:bundle.emailStatus||'pending'};
 }
 const errors={camicat_order_missing:['No encontramos ese pedido. Usa el enlace privado que te enviamos.',404],camicat_need_confirmation:['Camicat debe confirmar el total y la entrega antes de habilitar el pago.',409],camicat_unavailable:['Una pieza cambió de disponibilidad. Contacta al taller antes de pagar.',409],camicat_rate_limit:['Se alcanzó el límite de intentos. Espera antes de volver a pagar.',429]};
 const failure=e=>{const [error,status]=errors[e.message]||['No pudimos comprobar el pago. Si ingresaste tu tarjeta, revisa el estado antes de reintentar.',503];return result({error},status);};
 async function status(req){
  if(!['GET','POST'].includes(req.method))return result({error:'Método no permitido.'},405);
  if(!ready())return result({error:'El pago aún está en preparación. Contacta al taller.'},503);
  if(req.method==='POST'&&req.headers.get('origin')!==STORE_URL)return result({error:'Origen inválido.'},403);
  try{
   let bundle;
   if(req.method==='POST'){
    const raw=await limitedText(req,256);
    if(raw===null)return result({error:'Datos inválidos.'},400);
    let p;try{p=JSON.parse(raw);}catch{return result({error:'Datos inválidos.'},400);}
    if(!cap.test(p?.token||''))return result({error:'Enlace privado inválido.'},400);
    bundle=await ledger({operation:'status',hash:hash(p.token)});
   }else{
    const ref=paymentCookieRef(req,key,now());if(!ref)return result({error:'Abre el enlace privado de tu pedido para continuar.'},401);
    // Signed browser receipt can look up only its bound reference, never a caller-selected order.
    bundle=await ledger({operation:'receipt',reference:ref});
    // A retry may have changed the gateway attempt, not the order. Use the
    // order's stored capability from the verified receipt, never a caller ID.
    if(cap.test(bundle.trackingToken||''))bundle=await ledger({operation:'status',hash:hash(bundle.trackingToken)});
   }
   bundle=await reconcile(bundle);
   if(bundle.order.payment_status==='paid')await notify(bundle);
   return result(view(bundle));
  }catch(e){return failure(e);}
 }
 async function start(req){
  if(req.method!=='POST')return result({error:'Método no permitido.'},405);
  if(req.headers.get('origin')!==STORE_URL||new URL(req.url).origin!==STORE_URL)return result({error:'Origen inválido.'},403);
  if(!ready())return result({error:'El pago aún está en preparación. Contacta al taller.'},503);
  let owned=null;
  try{
   const raw=await limitedText(req,512);
   if(raw===null)return result({error:'Datos inválidos.'},400);
   let p;try{p=JSON.parse(raw);}catch{return result({error:'Datos inválidos.'},400);}
   if(!cap.test(p?.token||'')||p.accepted!==true||p.restart!==undefined&&!reference.test(p.restart))return result({error:'Revisa el enlace y acepta el total antes de pagar.'},400);
   // Prices and order identity always come from the server, never from this request.
   let b=await reconcile(await ledger({operation:'status',hash:hash(p.token)}));
   if(b.order.payment_status==='paid')return result({alreadyPaid:true,...view(b)},409);
   if(b.attempt&&['verifying','review'].includes(b.attempt.state))return result({error:'Estamos comprobando el pago anterior. Actualiza el estado antes de reintentar.'},409);
   if(b.attempt?.state==='open'){
    if(p.restart!==b.attempt.buy_order)return result({code:'restart_available',reference:b.attempt.buy_order,error:'El formulario anterior ya se abrió. Si saliste o Webpay mostró un error, inicia un nuevo intento.'},409);
    const remote=await provider('GET',b.attempt.token);
    b=await record(remote,b);
    if(b.order.payment_status==='paid')return result({alreadyPaid:true,...view(b)},409);
    if(remote.status!=='INITIALIZED')return result({error:'El banco aún está informando el resultado. Actualiza el estado.'},409);
    b=await ledger({operation:'restart',reference:b.attempt.buy_order,token:b.attempt.token});
    if(b.attempt.state!=='cancelled')return result({error:'El pago se está verificando. Espera antes de reintentar.'},409);
   }
   b=await ledger({operation:'start',hash:hash(p.token)});
   if(b.order.payment_status==='paid')return result({alreadyPaid:true,...view(b)},409);
   if(b.attempt?.state!=='creating'||b.attempt.token)return result({error:'Ya se está preparando este pago. Actualiza el estado en unos segundos.'},409);
   // Creation ownership is a DB lease. A concurrent visitor may inspect it but cannot create a second token.
   if(!b.created)return result({error:'Ya se está preparando este pago. Espera unos segundos.'},409);
   owned=b.attempt;
   const created=await provider('POST','',{buy_order:owned.buy_order,session_id:owned.session_id,amount:owned.amount,return_url:STORE_URL+'/api/checkout-return?order='+owned.buy_order});
   if(!cap.test(created.token)||!validPaymentCheckout(created.url))throw Error('invalid_gateway');
   b=await ledger({operation:'attach',reference:owned.buy_order,token:created.token});
   if(b.attempt?.state!=='open'||b.attempt.token!==created.token)throw Error('attach_failed');
   return result({url:checkout,token:b.attempt.token,reference:b.attempt.buy_order},200,{'Set-Cookie':paymentCookie(b.attempt.buy_order,key,now())});
  }catch(e){if(owned)try{await ledger({operation:'release',reference:owned.buy_order});}catch{}return failure(e);}
 }
 async function finish(req){
  if(!['GET','POST'].includes(req.method))return result({error:'Método no permitido.'},405);
  const u=new URL(req.url),ref=u.searchParams.get('order');
  if(!ready()||!reference.test(ref||''))return result({error:'No pudimos identificar este pago.'},400);
  let b;
  try{
   if(u.search.length>1024)return result({error:'Retorno inválido.'},400);
   const raw=req.method==='POST'?await limitedText(req,4096):'';
   if(raw===null)return result({error:'Retorno inválido.'},400);
   const p=req.method==='POST'?new URLSearchParams(raw):u.searchParams;
   const tokens=p.getAll('token_ws').concat(p.getAll('TBK_TOKEN'));
   if(tokens.length!==1||!cap.test(tokens[0]))return new Response(null,{status:303,headers:{...headers,Location:STORE_URL+'/pagar.html?resultado=pendiente'}});
   b=await ledger({operation:'lookup',reference:ref,token:tokens[0]});
   if(['open','verifying','review'].includes(b.attempt?.state)){
    let remote=await provider('GET',tokens[0]);if(!paymentMatches(remote,b.attempt))throw Error('payment_mismatch');
    if(p.has('token_ws')&&remote.status==='INITIALIZED'&&b.attempt.state==='open'){
     const claim=await ledger({operation:'claim',reference:ref,token:tokens[0]});
     if(claim.claimed){try{remote=await provider('PUT',tokens[0],{});}catch{remote=await provider('GET',tokens[0]);}}
     else remote=await provider('GET',tokens[0]);
     b=claim;
    }
    b=await record(remote,b);
    if(p.has('TBK_TOKEN')&&remote.status==='INITIALIZED')b=await ledger({operation:'cancelled',reference:ref,token:tokens[0]});
   }
   await notify(b);
   return new Response(null,{status:303,headers:{...headers,Location:STORE_URL+'/pagar.html','Set-Cookie':paymentCookie(ref,key,now())}});
  }catch{
   // An ambiguous bank response never becomes a successful payment or a fresh automatic charge.
   return new Response(null,{status:303,headers:{...headers,Location:STORE_URL+'/pagar.html?resultado=pendiente',...(b?{'Set-Cookie':paymentCookie(ref,key,now())}:{})}});
  }
 }
 return {start,status,finish};
}
export const customerPayments=createCustomerPayments();
