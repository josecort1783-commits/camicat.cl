const test = require('node:test');
const assert = require('node:assert/strict');
const env = {
  CAMICAT_WEBPAY_TEST_ENABLED:'true',CAMICAT_WEBPAY_MODE:'integration',
  CAMICAT_WEBPAY_TEST_COMMERCE_CODE:'597055555532',
  CAMICAT_WEBPAY_TEST_API_KEY:'a'.repeat(64),CAMICAT_WEBPAY_TEST_SIGNING_KEY:'b'.repeat(64)
};
async function setup() {
  const {handleWebpayReturn} = await import('../api/webpay-test-return.mjs');
  const {testConfig,makeTestIdentity,signTestState} = await import('../server/webpay-integration.mjs');
  const identity=makeTestIdentity();
  const state=signTestState(testConfig(env),identity);
  return {handleWebpayReturn,identity,state};
}
test('empty GET after form timeout identifies the incomplete test without committing',async()=>{
  const {handleWebpayReturn,identity,state}=await setup();
  const r=await handleWebpayReturn(new Request('https://www.camicat.cl/api/webpay-test-return?state='+state),{env,fetcher:()=>{throw Error('Provider must not be called');}});
  const html=await r.text();
  assert.equal(r.status,200);assert.match(html,/Prueba sin completar/);assert.ok(html.includes(identity.buyOrder));assert.doesNotMatch(html,/Prueba aprobada/);
  assert.equal(r.headers.get('cache-control'),'no-store');
});
test('forged state and foreign origins retain validation errors',async()=>{
  const {handleWebpayReturn,state}=await setup();
  for(const url of ['https://www.camicat.cl/api/webpay-test-return?state=bad','https://outside.invalid/api/webpay-test-return?state='+state]){
    const r=await handleWebpayReturn(new Request(url),{env});assert.ok(r.status>=400);assert.doesNotMatch(await r.text(),/Prueba sin completar/);
  }
});
