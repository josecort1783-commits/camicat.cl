import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const TEST_HOST = 'https://webpay3gint.transbank.cl';
export const TEST_AMOUNT = 1000;
export const TEST_COMMERCE_CODE = '597055555532';
const API = TEST_HOST + '/rswebpaytransaction/api/webpay/v1.2/transactions';
const TOKEN = /^[a-f0-9]{64}$/i;

export class WebpayTestError extends Error {
 constructor(code,status=400){super(code);this.code=code;this.status=status;}
}
export function testConfig(env=process.env){
 if(env.CAMICAT_WEBPAY_TEST_ENABLED!=='true')throw new WebpayTestError('test_disabled',503);
 if(env.CAMICAT_WEBPAY_MODE!=='integration')throw new WebpayTestError('integration_only',503);
 if(env.CAMICAT_WEBPAY_TEST_COMMERCE_CODE!==TEST_COMMERCE_CODE||!/^[A-Fa-f0-9]{64}$/.test(env.CAMICAT_WEBPAY_TEST_API_KEY||'')||!/^[a-f0-9]{64}$/.test(env.CAMICAT_WEBPAY_TEST_SIGNING_KEY||''))throw new WebpayTestError('test_not_configured',503);
 return {key:env.CAMICAT_WEBPAY_TEST_API_KEY,signingKey:env.CAMICAT_WEBPAY_TEST_SIGNING_KEY,commerceCode:TEST_COMMERCE_CODE};
}
export function signTestState(config,{buyOrder,sessionId},now=Date.now()){
 const payload=Buffer.from(JSON.stringify({b:buyOrder,s:sessionId,e:Math.floor(now/1000)+1200})).toString('base64url');
 return payload+'.'+createHmac('sha256',config.signingKey).update(payload).digest('base64url');
}
export function verifyTestState(config,state,now=Date.now()){
 if(typeof state!=='string'||state.length>300)throw new WebpayTestError('invalid_state');
 const [payload,sig,extra]=state.split('.');if(extra||!payload||!sig||!/^[A-Za-z0-9_-]+$/.test(payload)||!/^[A-Za-z0-9_-]{43}$/.test(sig))throw new WebpayTestError('invalid_state');
 const expected=createHmac('sha256',config.signingKey).update(payload).digest(),actual=Buffer.from(sig,'base64url');
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw new WebpayTestError('invalid_state');
 let data;try{data=JSON.parse(Buffer.from(payload,'base64url').toString())}catch{throw new WebpayTestError('invalid_state')}
 if(!/^CT[a-f0-9]{20}$/.test(data.b)||!/^[a-f0-9]{24}$/.test(data.s)||!Number.isInteger(data.e)||data.e<Math.floor(now/1000)||data.e>Math.floor(now/1000)+1200)throw new WebpayTestError('expired_state');
 return {buyOrder:data.b,sessionId:data.s,amount:TEST_AMOUNT};
}
export function makeTestIdentity(){return {buyOrder:'CT'+randomBytes(10).toString('hex'),sessionId:randomBytes(12).toString('hex'),amount:TEST_AMOUNT};}
export function validateTestDestination(value){
 let url;try{url=new URL(value)}catch{throw new WebpayTestError('invalid_provider_url',502)}
 if(url.origin!==TEST_HOST||url.pathname!=='/webpayserver/initTransaction'||url.username||url.password||url.search||url.hash)throw new WebpayTestError('invalid_provider_url',502);
 return url.href;
}
export function createTestClient(config,fetcher=fetch){
 async function call(method,token,body){
  if(token!==undefined&&!TOKEN.test(token))throw new WebpayTestError('invalid_token');
  let response;
  try{response=await fetcher(API+(token?'/'+token:''),{method,headers:{'Tbk-Api-Key-Id':config.commerceCode,'Tbk-Api-Key-Secret':config.key,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(8500)});}catch{throw new WebpayTestError('provider_unavailable',502)}
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data||typeof data!=='object')throw new WebpayTestError('provider_unavailable',502);
  return data;
 }
 return {
  async create(identity,returnUrl){
   const url=new URL(returnUrl);
   if(url.origin!=='https://www.camicat.cl'||url.pathname!=='/api/webpay-test-return'||returnUrl.length>256)throw new WebpayTestError('invalid_return_url');
   const data=await call('POST',undefined,{buy_order:identity.buyOrder,session_id:identity.sessionId,amount:TEST_AMOUNT,return_url:returnUrl});
   if(!TOKEN.test(data.token))throw new WebpayTestError('invalid_provider_token',502);
   return {token:data.token,url:validateTestDestination(data.url)};
  },
  status:token=>call('GET',token),
  commit:token=>call('PUT',token),
 };
}
export function validateTestResult(result,identity){
 if(result.buy_order!==identity.buyOrder||result.session_id!==identity.sessionId||result.amount!==TEST_AMOUNT)throw new WebpayTestError('transaction_mismatch',409);
 return result;
}
export async function completeTest(client,token,identity,{aborted=false}={}){
 const status=validateTestResult(await client.status(token),identity);
 // Read first: retries never issue a second commit after an authoritative outcome.
 if(status.status==='AUTHORIZED'&&status.response_code===0)return {outcome:'approved',transaction:status};
 if(aborted)return {outcome:'cancelled',transaction:status};
 if(['FAILED','REVERSED','NULLIFIED','PARTIALLY_NULLIFIED'].includes(status.status))return {outcome:'rejected',transaction:status};
 if(status.status!=='INITIALIZED')return {outcome:'unconfirmed',transaction:status};
 let committed;
 try{committed=validateTestResult(await client.commit(token),identity);}
 catch(error){
  if(error.code==='transaction_mismatch')throw error;
  // A timeout can occur after authorization. Reconcile read-only before describing the result.
  const after=validateTestResult(await client.status(token),identity);
  if(after.status==='AUTHORIZED'&&after.response_code===0)return {outcome:'approved',transaction:after};
  return {outcome:'unconfirmed',transaction:after};
 }
 return {outcome:committed.status==='AUTHORIZED'&&committed.response_code===0?'approved':'rejected',transaction:committed};
}
