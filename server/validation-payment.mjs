import { randomBytes } from 'node:crypto';
import {paymentReceipt,redirectToReceipt,receiptReference} from './payment-receipt.mjs';
import { approvedStaff } from './webpay-test-handler.mjs';
import { STORE_URL, SUPABASE_URL, SUPABASE_KEY } from '../admin-src/src/config.js';

const gateway = 'https://webpay3g.transbank.cl';
const checkout = gateway + '/webpayserver/initTransaction';
const api = gateway + '/rswebpaytransaction/api/webpay/v1.2/transactions';
const noStore = {'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'};
const tokenPattern = /^[a-f0-9]{64}$/i;
const orderPattern = /^CV[a-f0-9]{20}$/;
const reply = (message,status=200) => Response.json({message},{status,headers:noStore});

async function read(url,method,headers,body) {
  const res = await fetch(url,{method,headers:{...headers,'Content-Type':'application/json'},body:body && JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(9000)});
  if (!res.ok) {
    const error = Error('Upstream request failed');
    error.status = res.status;
    throw error;
  }
  return res.json();
}
function ledger(operation,reference,gateway_token=null,approval=null) {
  return read(SUPABASE_URL+'/rest/v1/rpc/camicat_validation_order','POST',{apikey:SUPABASE_KEY},{secret:process.env.CAMICAT_VALIDATION_LEDGER_KEY,operation,reference,gateway_token,approval});
}
function provider(method,token='',body) {
  return read(api+(token?'/'+token:''),method,{'Tbk-Api-Key-Id':process.env.CAMICAT_WEBPAY_PROD_COMMERCE_CODE,'Tbk-Api-Key-Secret':process.env.CAMICAT_WEBPAY_PROD_API_KEY},body);
}
export function validCheckoutUrl(value) {
  try {
    const url = new URL(value);
    return url.href === checkout;
  } catch {
    return false;
  }
}
export function matches(result,order) {
  return result.buy_order===order.buy_order && result.session_id===order.session_id && result.amount===50;
}
async function record(status,order) {
  if (!matches(status,order)) throw Error('Mismatch');
  console.info('validation_provider_status',{
    state:typeof status.status==='string'?status.status.slice(0,24):'UNKNOWN',
    code:Number.isInteger(status.response_code)?status.response_code:null
  });
  if (status.status==='AUTHORIZED' && status.response_code===0) {
    return (await ledger('paid',order.buy_order,order.token,String(status.authorization_code))).state;
  }
  if (['FAILED','REVERSED','NULLIFIED'].includes(status.status)) {
    return (await ledger('failed',order.buy_order,order.token)).state;
  }
  return 'open';
}
export async function start(request) {
  if(!['GET','POST'].includes(request.method)) return reply('Usa el panel de CamiCat.',405);
  const origin=request.headers.get('origin');
  if(new URL(request.url).origin!==STORE_URL||(request.method==='POST'?origin!==STORE_URL:origin&&origin!==STORE_URL)) return reply('Origen inválido.',403);
  if(!await approvedStaff(request,fetch)) return reply('Entra al panel para continuar.',401);
  if(request.method==='GET') return validationStatus();
  let restart;
  try {
    const text=await request.text();
    if(text.length>128) return reply('Solicitud demasiado larga.',413);
    const data=text?JSON.parse(text):{};
    if(!data||typeof data!=='object'||Array.isArray(data)) return reply('Solicitud inválida.',400);
    restart=data.restart;
    if(restart!==undefined&&(typeof restart!=='string'||!orderPattern.test(restart))) return reply('Intento inválido.',400);
  } catch { return reply('Solicitud inválida.',400); }
  const reference='CV'+randomBytes(10).toString('hex');
  let ownsCreation=false;
  let stage='ledger_start';
  try {
    let order=await ledger('start',reference);
    if(order.state==='open') {
      stage='provider_status';
      const remote=await provider('GET',order.token);
      const state=await record(remote,order);
      if(state==='paid') return reply('Pago ya registrado. Orden '+order.buy_order,409);
      if(state==='failed') {
        order=await ledger('start',reference);
      } else {
        if(remote.status!=='INITIALIZED') return reply('Estamos verificando el resultado del pago. Revisa el estado antes de reintentar.',409);
        // Expiry and commit claims use conditional updates on the same database row.
        // A callback already confirming a payment prevents a replacement purchase.
        order=await ledger(restart===order.buy_order?'restart':'expire',order.buy_order,order.token);
        if(order.state==='failed') {
          order=await ledger('start',reference);
        } else if(!order.commit_started_at&&order.state==='open') {
          return Response.json({
            code:'restart_available',
            order:order.buy_order,
            message:'El intento anterior sigue sin confirmarse. Si Webpay mostró un error o te devolviste, pulsa «Iniciar nuevo intento» para abrir un formulario nuevo.'
          },{status:409,headers:noStore});
        }
      }
    }
    if(order.state==='paid') return reply('Pago ya registrado. Orden '+order.buy_order,409);
    if(order.commit_started_at) return reply('Estamos verificando el resultado del pago. Revisa el estado antes de reintentar.',409);
    if(order.state!=='open') {
      if(order.state!=='creating') throw Error('Invalid order');
      if(order.buy_order!==reference) return reply('Estamos preparando el pago. Espera unos segundos y vuelve a intentarlo.',409);
      ownsCreation=true;
      stage='provider_create';
      const result=await provider('POST','',{buy_order:reference,session_id:order.session_id,amount:50,return_url:STORE_URL+'/api/validation-return?order='+reference});
      if(!tokenPattern.test(result.token)||!validCheckoutUrl(result.url)) throw Error('Invalid checkout');
      stage='ledger_attach';
      order=await ledger('attach',reference,result.token);
      if(order?.state!=='open'||order.token!==result.token) throw Error('Order not attached');
    }
    return Response.json({url:checkout,token:order.token},{headers:noStore});
  } catch(error) {
    // A creation with no stored token has never been handed to the cardholder.
    // The database guard preserves an open or already paid attempt.
    if(ownsCreation) {
      try { await ledger('release',reference); }
      catch { console.error('validation_release_failed'); }
    }
    console.error('validation_start_failed',{stage,status:error.status||null});
    return reply('No pudimos abrir Webpay. Puedes volver a intentarlo. Si ya ingresaste tu tarjeta, revisa primero el estado del pago.',503);
  }
}
async function validationStatus() {
  try {
    let order=await ledger('latest',null);
    if(!order?.buy_order) return Response.json({state:'not_started',amount:50},{headers:noStore});
    if(order.state==='open') {
      await record(await provider('GET',order.token),order);
      order=await ledger('receipt',order.buy_order);
    }
    const responseHeaders={...noStore};
    if(order.state==='paid') {
      responseHeaders['Set-Cookie']=redirectToReceipt(order.buy_order,process.env.CAMICAT_VALIDATION_LEDGER_KEY).headers.get('set-cookie');
    }
    return Response.json({
      state:order.state,amount:50,reference:order.buy_order,
      approval:order.state==='paid'?order.approval_code:null,
      receiptUrl:order.state==='paid'?'/api/validation-receipt':null
    },{headers:responseHeaders});
  } catch {return reply('No pudimos consultar el estado. Vuelve a comprobarlo en unos momentos.',503);}
}
export async function showReceipt(request) {
  if(request.method!=='GET') return reply('Método inválido.',405);
  try {
    const reference=receiptReference(request,process.env.CAMICAT_VALIDATION_LEDGER_KEY);
    if(!reference) return paymentReceipt({},'missing',401);
    const order=await ledger('receipt',reference);
    if(!order?.buy_order) return paymentReceipt({},'missing',404);
    return paymentReceipt(order);
  } catch {return paymentReceipt({},'pending',503);}
}
export async function finish(request) {
  if(!['GET','POST'].includes(request.method)) return reply('Método inválido.',405);
  const url=new URL(request.url), ref=url.searchParams.get('order');
  if(!orderPattern.test(ref||'')) return reply('Orden inválida.',400);
  let knownOrder;
  try {
    const params=request.method==='POST'?await request.formData():url.searchParams;
    const cancel=params.has('TBK_TOKEN');
    const tokens=params.getAll('token_ws').concat(params.getAll('TBK_TOKEN'));
    if(tokens.length!==1||!tokenPattern.test(tokens[0])) return paymentReceipt({},'pending');
    const token=tokens[0], order=await ledger('lookup',ref,token);
    if(!order?.buy_order) return reply('Orden desconocida.',400);
    knownOrder=order;
    const state=order.state;
    if(state==='open') {
      let result=await provider('GET',token);
      if(!matches(result,order)) throw Error('Mismatch');
      if(!cancel && result.status==='INITIALIZED') {
        const claim=await ledger('claim',ref,token);
        if(!claim.commit_claimed) {
          return redirectToReceipt(ref,process.env.CAMICAT_VALIDATION_LEDGER_KEY);
        }
        try {result=await provider('PUT',token);} catch {result=await provider('GET',token);}
      }
      await record(result,order);
    }
    return redirectToReceipt(ref,process.env.CAMICAT_VALIDATION_LEDGER_KEY);
  } catch {return paymentReceipt(knownOrder||{},'pending',503);}
}
