import { randomBytes } from 'node:crypto';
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
  if (!res.ok) throw Error('Unavailable');
  return res.json();
}
function ledger(operation,reference,gateway_token=null,approval=null) {
  return read(SUPABASE_URL+'/rest/v1/rpc/camicat_validation_order','POST',{apikey:SUPABASE_KEY},{secret:process.env.CAMICAT_VALIDATION_LEDGER_KEY,operation,reference,gateway_token,approval});
}
function provider(method,token='',body) {
  return read(api+(token?'/'+token:''),method,{'Tbk-Api-Key-Id':process.env.CAMICAT_WEBPAY_PROD_COMMERCE_CODE,'Tbk-Api-Key-Secret':process.env.CAMICAT_WEBPAY_PROD_API_KEY},body);
}
export function matches(result,order) {
  return result.buy_order===order.buy_order && result.session_id===order.session_id && result.amount===50;
}
async function record(status,order) {
  if (!matches(status,order)) throw Error('Mismatch');
  if (status.status==='AUTHORIZED' && status.response_code===0) {
    return (await ledger('paid',order.buy_order,order.token,String(status.authorization_code))).state;
  }
  if (['FAILED','REVERSED','NULLIFIED'].includes(status.status)) {
    return (await ledger('failed',order.buy_order,order.token)).state;
  }
  return 'open';
}
export async function start(request) {
  if (request.method!=='POST') return reply('Usa el panel de CamiCat.',405);
  if(request.headers.get('origin')!==STORE_URL || new URL(request.url).origin!==STORE_URL) return reply('Origen inválido.',403);
  if(!await approvedStaff(request,fetch)) return reply('Entra al panel para continuar.',401);
  try {
    const reference='CV'+randomBytes(10).toString('hex');
    let order=await ledger('start',reference);
    if(order.state==='open') {
      const state=await record(await provider('GET',order.token),order);
      if(state==='failed') return reply('El intento anterior terminó. Puedes iniciar otro.',409);
      if(state==='paid') return reply('Pago ya registrado. Orden '+order.buy_order,409);
    } else if(order.state==='paid') return reply('Pago ya registrado. Orden '+order.buy_order,409);
    else {
      if(order.buy_order!==reference) return reply('Hay una operación en preparación. Revisa antes de reintentar.',409);
      const result=await provider('POST','',{buy_order:reference,session_id:order.session_id,amount:50,return_url:STORE_URL+'/api/validation-return?order='+reference});
      if(!tokenPattern.test(result.token)||result.url!==checkout) throw Error('Invalid checkout');
      order=await ledger('attach',reference,result.token);
    }
    return Response.json({url:checkout,token:order.token},{headers:noStore});
  } catch { return reply('No pudimos confirmar el inicio. Revisa el intento antes de volver a pagar.',503); }
}
function receipt(message) {
  return new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Validación Webpay · CamiCat</title><link rel="stylesheet" href="/webpay-test-result.css"><main><h1>Validación Webpay</h1><p>'+message+'</p><a href="/admin#webpayTests">Volver al panel</a></main></html>',{headers:{...noStore,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'"}});
}
export async function finish(request) {
  if(!['GET','POST'].includes(request.method)) return reply('Método inválido.',405);
  const url=new URL(request.url), ref=url.searchParams.get('order');
  if(!orderPattern.test(ref||'')) return reply('Orden inválida.',400);
  try {
    const params=request.method==='POST'?await request.formData():url.searchParams;
    const cancel=params.has('TBK_TOKEN');
    const tokens=params.getAll('token_ws').concat(params.getAll('TBK_TOKEN'));
    if(tokens.length!==1||!tokenPattern.test(tokens[0])) return receipt('Pago sin confirmar. Revisa la orden en el panel.');
    const token=tokens[0], order=await ledger('lookup',ref,token);
    if(!order?.buy_order) return reply('Orden desconocida.',400);
    let state=order.state;
    if(state==='open') {
      let result=await provider('GET',token);
      if(!matches(result,order)) throw Error('Mismatch');
      if(!cancel && result.status==='INITIALIZED') {
        try {result=await provider('PUT',token);} catch {result=await provider('GET',token);}
      }
      state=await record(result,order);
    }
    return receipt(state==='paid'?'Gracias. Pago real de $50 registrado para la orden '+ref+'.':state==='failed'?'El pago no fue aprobado.':'Pago sin confirmar. Consulta el estado antes de volver a pagar.');
  } catch {return receipt('El estado está pendiente de confirmación. Revisa la orden antes de volver a pagar.');}
}
