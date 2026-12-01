process.env.CAMICAT_STAFF_EMAILS = 'tech@example.invalid,owner@example.invalid';
const test = require('node:test');
const assert = require('node:assert/strict');
const core = import('../server/webpay-integration.mjs');
const handlers = import('../server/webpay-test-handler.mjs');
const env = {CAMICAT_WEBPAY_TEST_ENABLED:'true',CAMICAT_WEBPAY_MODE:'integration',CAMICAT_WEBPAY_TEST_COMMERCE_CODE:'597055555532',CAMICAT_WEBPAY_TEST_API_KEY:'a'.repeat(64),CAMICAT_WEBPAY_TEST_SIGNING_KEY:'b'.repeat(64)};
const identity = {buyOrder:'CT'+'a'.repeat(20),sessionId:'c'.repeat(24),amount:1000};
const token='d'.repeat(64), origin='https://www.camicat.cl';
const tx=(overrides={})=>({buy_order:identity.buyOrder,session_id:identity.sessionId,amount:1000,status:'AUTHORIZED',response_code:0,...overrides});
const reply=(data,status=200)=>Response.json(data,{status});
const bearer='Bearer '+Buffer.from('{}').toString('base64url')+'.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.'+'a'.repeat(40);
const uid='11111111-1111-4111-8111-111111111111';
const staffFetch=async(url)=> url.includes('/auth/v1/user')?reply({id:uid,email:'tech@example.invalid',email_confirmed_at:'2026-01-01'}):reply([{user_id:uid}]);
test('configuration fails closed outside explicit sandbox',async()=>{
 const {testConfig}=await core;
 assert.throws(()=>testConfig({}),/test_disabled/);
 assert.throws(()=>testConfig({...env,CAMICAT_WEBPAY_MODE:'production'}),/integration_only/);
 assert.throws(()=>testConfig({...env,CAMICAT_WEBPAY_TEST_COMMERCE_CODE:'999'}),/test_not_configured/);
 assert.throws(()=>testConfig({...env,CAMICAT_WEBPAY_TEST_SIGNING_KEY:''}),/test_not_configured/);
 assert.equal(testConfig(env).commerceCode,'597055555532');
});
test('signed state rejects tampering, expiration and foreign signing key',async()=>{
 const {testConfig,signTestState,verifyTestState}=await core, config=testConfig(env),now=Date.now(), state=signTestState(config,identity,now);
 assert.deepEqual(verifyTestState(config,state,now),identity);
 assert.throws(()=>verifyTestState(config,'x'+state,now),/invalid_state/);
 assert.throws(()=>verifyTestState(config,state,now+1201000),/expired_state/);
 assert.throws(()=>verifyTestState({...config,signingKey:'e'.repeat(64)},state,now),/invalid_state/);
});
test('create fixes amount, host and return origin on the server',async()=>{
 const {createTestClient,testConfig,TEST_HOST}=await core;let sent;
 const client=createTestClient(testConfig(env),async(url,options)=>{sent={url,options};return reply({token,url:TEST_HOST+'/webpayserver/initTransaction'});});
 await client.create({...identity,amount:1},origin+'/api/webpay-test-return?state=ok');
 assert.equal(JSON.parse(sent.options.body).amount,1000);
 assert.ok(sent.url.startsWith(TEST_HOST+'/rswebpaytransaction/api/'));
 assert.equal(sent.options.redirect,'error');
 assert.equal(sent.options.headers['Tbk-Api-Key-Secret'],env.CAMICAT_WEBPAY_TEST_API_KEY);
 await assert.rejects(()=>client.create(identity,'https://attacker.example/api/webpay-test-return'),/invalid_return_url/);
});
test('gateway redirects never accept production or external destinations',async()=>{
 const {validateTestDestination}=await core;
 for(const url of ['https://webpay3g.transbank.cl/webpayserver/initTransaction','https://evil.test/webpayserver/initTransaction','https://webpay3gint.transbank.cl/webpayserver/initTransaction?next=bad','https://user:pass@webpay3gint.transbank.cl/webpayserver/initTransaction'])assert.throws(()=>validateTestDestination(url),/invalid_provider_url/);
});
test('commit requires matching identity and both approval conditions',async()=>{
 const {completeTest}=await core;let commits=0;
 const client={status:async()=>tx({status:'INITIALIZED',response_code:undefined}),commit:async()=>{commits++;return tx();}};
 assert.equal((await completeTest(client,token,identity)).outcome,'approved');assert.equal(commits,1);
 for(const result of [tx({status:'FAILED'}),tx({response_code:-1})])assert.equal((await completeTest({...client,commit:async()=>result},token,identity)).outcome,'rejected');
 for(const result of [tx({amount:999}),tx({buy_order:'foreign'}),tx({session_id:'foreign'})])await assert.rejects(()=>completeTest({...client,status:async()=>result},token,identity),/transaction_mismatch/);
});
test('approved retries and cancellations never issue commit',async()=>{
 const {completeTest}=await core;const commit=async()=>{throw Error('must not commit');};
 assert.equal((await completeTest({status:async()=>tx(),commit},token,identity)).outcome,'approved');
 assert.equal((await completeTest({status:async()=>tx({status:'INITIALIZED'}),commit},token,identity,{aborted:true})).outcome,'cancelled');
});
test('commit timeout reconciles via read-only status',async()=>{
 const {completeTest}=await core;let reads=0;
 const client={status:async()=>tx({status:++reads===1?'INITIALIZED':'AUTHORIZED'}),commit:async()=>{throw Error('network timeout');}};
 assert.equal((await completeTest(client,token,identity)).outcome,'approved');assert.equal(reads,2);
 client.status=async()=>tx({status:'INITIALIZED'});assert.equal((await completeTest(client,token,identity)).outcome,'unconfirmed');
});
test('test endpoint requires authenticated staff, canonical origin and valid membership',async()=>{
 const {startWebpayTest}=await handlers;
 assert.equal((await startWebpayTest(new Request(origin+'/api/webpay-test'),{env})).status,401);
 assert.equal((await startWebpayTest(new Request(origin+'/api/webpay-test',{method:'POST',headers:{Origin:'https://evil.example',Authorization:bearer}}),{env})).status,403);
 const denied=await startWebpayTest(new Request(origin+'/api/webpay-test',{headers:{Authorization:bearer}}),{env,fetcher:async()=>reply({id:uid,email:'other@example.com',email_confirmed_at:'today'})});assert.equal(denied.status,401);
 const response=await startWebpayTest(new Request(origin+'/api/webpay-test',{headers:{Authorization:bearer}}),{env,fetcher:staffFetch});
 assert.deepEqual(await response.json(),{enabled:true,mode:'integration',amount:1000,currency:'CLP'});
});
test('verified MFA factor also requires an aal2 session',async()=>{
 const {startWebpayTest}=await handlers;
 const fetcher=async()=>reply({id:uid,email:'tech@example.invalid',email_confirmed_at:'today',factors:[{status:'verified'}]});
 const low='Bearer '+Buffer.from('{}').toString('base64url')+'.'+Buffer.from(JSON.stringify({aal:'aal1'})).toString('base64url')+'.'+'a'.repeat(40);
 assert.equal((await startWebpayTest(new Request(origin+'/api/webpay-test',{headers:{Authorization:low}}),{env,fetcher})).status,401);
});
test('creation rejects caller amounts and does not disclose credentials',async()=>{
 const {startWebpayTest}=await handlers;
 const options={method:'POST',headers:{Origin:origin,Authorization:bearer,'Content-Type':'application/json'},body:JSON.stringify({action:'create_test',amount:1000})};
 assert.equal((await startWebpayTest(new Request(origin+'/api/webpay-test',options),{env,fetcher:staffFetch})).status,400);
 const fetcher=async(url,init)=>url.includes('supabase.co')?staffFetch(url,init):reply({token,url:'https://webpay3gint.transbank.cl/webpayserver/initTransaction'});
 options.body=JSON.stringify({action:'create_test'});
 const response=await startWebpayTest(new Request(origin+'/api/webpay-test',options),{env,fetcher});
 assert.equal(response.status,200);const body=await response.text();assert.ok(!body.includes(env.CAMICAT_WEBPAY_TEST_API_KEY));assert.ok(!body.includes(env.CAMICAT_WEBPAY_TEST_SIGNING_KEY));
});
test('callbacks support GET and POST and escape voucher fields',async()=>{
 const {returnWebpayTest}=await handlers,{testConfig,signTestState}=await core;
 const state=signTestState(testConfig(env),identity),base=origin+'/api/webpay-test-return?state='+state;
 for(const request of [new Request(base+'&token_ws='+token),new Request(base,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'token_ws='+token})]){
  const response=await returnWebpayTest(request,{env,fetcher:async()=>reply(tx({authorization_code:'<script>bad</script>'}))});
  const html=await response.text();assert.equal(response.status,200);assert.match(html,/Prueba aprobada/);assert.ok(!html.includes('<script>bad'));assert.match(html,/&lt;script&gt;/);assert.equal(response.headers.get('cache-control'),'no-store');
 }
});
test('forged, duplicate and mixed callback tokens fail before provider access',async()=>{
 const {returnWebpayTest}=await handlers,{testConfig,signTestState}=await core;
 const state=signTestState(testConfig(env),identity),base=origin+'/api/webpay-test-return?state='+state;
 for(const url of [base+'&token_ws='+token+'&TBK_TOKEN='+token,base+'&token_ws='+token+'&token_ws='+token,origin+'/api/webpay-test-return?state=forged&token_ws='+token]){
  let calls=0;const response=await returnWebpayTest(new Request(url),{env,fetcher:async()=>{calls++;throw Error('must not call');}});assert.equal(response.status,400);assert.equal(calls,0);
 }
});
test('timeout returns incomplete without creating or committing a sale',async()=>{
 const {returnWebpayTest}=await handlers,{testConfig,signTestState}=await core;
 const url=origin+'/api/webpay-test-return?state='+signTestState(testConfig(env),identity)+'&TBK_ID_SESION='+identity.sessionId+'&TBK_ORDEN_COMPRA='+identity.buyOrder;
 const response=await returnWebpayTest(new Request(url),{env,fetcher:async()=>{throw Error('must not call');}});assert.equal(response.status,200);assert.match(await response.text(),/Prueba sin completar/);
});
