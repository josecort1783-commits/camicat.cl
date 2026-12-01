import { SUPABASE_URL, SUPABASE_KEY, STORE_URL } from '../admin-src/src/config.js';
import { WebpayTestError, TEST_AMOUNT, testConfig, makeTestIdentity, signTestState, verifyTestState, createTestClient, completeTest } from './webpay-integration.mjs';
const staffEmails = new Set((process.env.CAMICAT_STAFF_EMAILS || '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean));
const noStore={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>Response.json(data,{status,headers:noStore});
export async function approvedStaff(request,fetcher){
 const auth=request.headers.get('Authorization')||'';
 if(!/^Bearer [\w.-]{40,4096}$/.test(auth))return false;
 const headers={apikey:SUPABASE_KEY,Authorization:auth};
 try{
  const response=await fetcher(SUPABASE_URL+'/auth/v1/user',{headers,redirect:'error',signal:AbortSignal.timeout(7500)});
  if(!response.ok)return false;const user=await response.json();
  if(!/^[a-f0-9-]{36}$/i.test(user.id||'')||!user.email_confirmed_at||!staffEmails.has(user.email?.toLowerCase()))return false;
  if(user.factors?.some(f=>f.status==='verified')){
   const claims=JSON.parse(Buffer.from(auth.slice(7).split('.')[1],'base64url').toString());
   if(claims.aal!=='aal2')return false;
  }
  const member=await fetcher(SUPABASE_URL+'/rest/v1/camicat_admin_members?select=user_id&user_id=eq.'+user.id,{headers,redirect:'error',signal:AbortSignal.timeout(7500)});
  return member.ok&&(await member.json()).some(row=>row.user_id===user.id);
 }catch{return false;}
}
export async function startWebpayTest(request,{env=process.env,fetcher=fetch}={}){
 if(!['GET','POST'].includes(request.method))return new Response(null,{status:405,headers:{...noStore,Allow:'GET, POST'}});
 const origin=request.headers.get('Origin');
 if(new URL(request.url).origin!==STORE_URL||(request.method==='POST'?origin!==STORE_URL:origin&&origin!==STORE_URL))return json({code:'invalid_origin'},403);
 if(!await approvedStaff(request,fetcher))return json({code:'staff_only'},401);
 try{
  const config=testConfig(env);
  if(request.method==='GET')return json({enabled:true,mode:'integration',amount:TEST_AMOUNT,currency:'CLP'});
  if(!request.headers.get('Content-Type')?.startsWith('application/json'))return json({code:'invalid_request'},415);
  const text=await request.text();if(text.length>128)return json({code:'invalid_request'},413);
  let payload;try{payload=JSON.parse(text)}catch{return json({code:'invalid_request'},400)}
  if(!payload||Object.keys(payload).length!==1||payload.action!=='create_test')return json({code:'invalid_request'},400);
  const identity=makeTestIdentity(),state=signTestState(config,identity);
  const returnUrl=STORE_URL+'/api/webpay-test-return?state='+state;
  const result=await createTestClient(config,fetcher).create(identity,returnUrl);
  return json({...result,buyOrder:identity.buyOrder,amount:TEST_AMOUNT,mode:'integration'});
 }catch(error){return json({code:error instanceof WebpayTestError?error.code:'test_unavailable'},error instanceof WebpayTestError?error.status:503);}
}
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function resultPage({outcome='unconfirmed',identity,transaction={},code=''},status=200){
 const titles={approved:'Prueba aprobada',rejected:'Prueba rechazada',cancelled:'Prueba cancelada',expired:'Prueba sin completar',unconfirmed:'Resultado por confirmar'};
 const date = transaction.transaction_date && new Date(transaction.transaction_date);
 const localDate = date && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('es-CL',{dateStyle:'long',timeStyle:'medium',timeZone:'America/Santiago'}).format(date)+' · hora de Chile' : '';
 const type={VD:'Débito',VN:'Crédito sin cuotas',VC:'Crédito en cuotas',SI:'Crédito en cuotas',S2:'Crédito en cuotas',NC:'Crédito en cuotas',VP:'Prepago'}[transaction.payment_type_code]||transaction.payment_type_code||'No informado';
 const rows=[['Comercio','CamiCat · ambiente de integración'],['Descripción','Prueba técnica de Webpay Plus; no corresponde a una compra'],['Orden',identity?.buyOrder],['Monto simulado',new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0}).format(TEST_AMOUNT)+' CLP'],['Autorización',outcome==='approved'?transaction.authorization_code:''],['Fecha en Chile',localDate],['Fecha de Transbank',transaction.transaction_date],['Medio de pago',type],['Cuotas',transaction.installments_number],['Monto por cuota',transaction.installments_amount],['Tarjeta de prueba',typeof transaction.card_detail?.card_number==='string'?'•••• '+transaction.card_detail.card_number.slice(-4):''],['Código de respuesta',transaction.response_code],['Referencia técnica',code]].filter(([,v])=>v!==undefined&&v!==null&&v!=='');
 const html=`<!doctype html><html lang="es-CL"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titles[outcome]||titles.unconfirmed} · CamiCat</title><link rel="stylesheet" href="/webpay-test-result.css"><meta name="robots" content="noindex,nofollow"></head><body><main><a href="/admin">Volver al administrador</a><p class="test-label">Webpay · solo pruebas</p><h1>${titles[outcome]||titles.unconfirmed}</h1><p>Este resultado es simulado. No se cobró dinero real, no se reservó stock y no se creó una venta.</p><dl>${rows.map(([k,v])=>`<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`).join('')}</dl><p>Guarda la orden y la fecha para las evidencias de validación. Si el resultado no pudo confirmarse, no lo consideres aprobado.</p><a class="button" href="/admin">Volver a las pruebas</a><a href="/">Ver tienda</a></main></body></html>`;
 return new Response(html,{status,headers:{...noStore,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'Permissions-Policy':'camera=(), microphone=(), geolocation=()'}});
}
export async function returnWebpayTest(request,{env=process.env,fetcher=fetch}={}){
 if(!['GET','POST'].includes(request.method))return new Response(null,{status:405,headers:{...noStore,Allow:'GET, POST'}});
 try{
  const config=testConfig(env),url=new URL(request.url);
  if(url.origin!==STORE_URL)throw new WebpayTestError('invalid_origin',403);
  const states=url.searchParams.getAll('state');if(states.length!==1)throw new WebpayTestError('invalid_state');
  const identity=verifyTestState(config,states[0]);
  let params=url.searchParams;
  if(request.method==='POST'){
   if(!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded'))throw new WebpayTestError('invalid_request',415);
   const raw=await request.text();if(raw.length>2048)throw new WebpayTestError('invalid_request',413);
   params=new URLSearchParams(raw);
  }
  for(const field of ['token_ws','TBK_TOKEN','TBK_ID_SESION','TBK_ORDEN_COMPRA'])if(params.getAll(field).length>1)throw new WebpayTestError('invalid_request');
  const token=params.get('token_ws'),aborted=params.get('TBK_TOKEN'),session=params.get('TBK_ID_SESION'),order=params.get('TBK_ORDEN_COMPRA');
  if(token&&aborted)throw new WebpayTestError('ambiguous_return');
  if(session&&session!==identity.sessionId||order&&order!==identity.buyOrder)throw new WebpayTestError('transaction_mismatch',409);
  if(!token&&!aborted){if(session===identity.sessionId&&order===identity.buyOrder)return resultPage({outcome:'expired',identity});throw new WebpayTestError('invalid_token');}
  const result=await completeTest(createTestClient(config,fetcher),token||aborted,identity,{aborted:!!aborted});
  return resultPage({...result,identity});
 }catch(error){return resultPage({code:error instanceof WebpayTestError?error.code:'test_unavailable'},error instanceof WebpayTestError?error.status:503);}
}
