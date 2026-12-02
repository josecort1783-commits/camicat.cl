process.env.CAMICAT_VALIDATION_LEDGER_KEY = 'f'.repeat(64);
process.env.CAMICAT_STAFF_EMAILS = 'tech@example.invalid';
const test = require('node:test');
const assert = require('node:assert/strict');
const validation = import('../server/validation-payment.mjs');

const origin = 'https://www.camicat.cl';
const checkout = 'https://webpay3g.transbank.cl/webpayserver/initTransaction';
const token = 'a'.repeat(64);
const userId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';
const bearer = 'Bearer ' + 'b'.repeat(50);
const request = body => new Request(origin + '/api/validation-pay', {
  method: 'POST',
  headers: {Origin: origin, Authorization: bearer},
  ...(body?{body:JSON.stringify(body)}:{})
});
const response = data => Response.json(data);

function gatewayMock({create, attach, row, status, expired=false} = {}) {
  const operations = [];
  let order = row;
  let creates = 0;
  let commits = 0;
  const fetcher = async (url, options = {}) => {
    if (url.includes('/auth/v1/user')) {
      return response({id: userId, email: 'tech@example.invalid', email_confirmed_at: '2026-01-01'});
    }
    if (url.includes('/camicat_admin_members')) return response([{user_id: userId}]);
    if (url.includes('/rpc/')) {
      const body = JSON.parse(options.body);
      operations.push(body.operation);
      if (body.operation === 'start') {
        if(!order||order.state==='failed') order={buy_order: body.reference, session_id: sessionId, state: 'creating', token: null};
      }
      if (body.operation === 'attach') {
        order = {...order, state: 'open', token: body.gateway_token};
        if (attach) return attach(order);
      }
      if(body.operation==='restart'&&!order.commit_started_at&&order.state==='open'&&body.reference===order.buy_order) order.state='failed';
      if (body.operation === 'expire' && expired && !order.commit_started_at) order.state='failed';
      if (body.operation === 'claim') {
        const claimed=!order.commit_started_at && order.state==='open';
        if(claimed) order.commit_started_at=new Date().toISOString();
        return response({...order,commit_claimed:claimed});
      }
      if (body.operation === 'release' && order.state === 'creating') order.state = 'failed';
      if (body.operation === 'paid') {order.state = 'paid';order.approval_code=body.approval;}
      return response(order);
    }
    assert.ok(url.startsWith('https://webpay3g.transbank.cl/rswebpaytransaction/api/'));
    assert.equal(options.redirect, 'error');
    if (options.method === 'POST') {
      creates++;
      const body = JSON.parse(options.body);
      assert.equal(body.amount, 50);
      assert.equal(body.buy_order, order.buy_order);
      assert.equal(body.session_id, order.session_id);
      assert.equal(new URL(body.return_url).origin, origin);
      return create ? create() : response({url: checkout + '', token});
    }
    if(options.method==='PUT') {
      commits++;
      return response({buy_order:order.buy_order,session_id:order.session_id,amount:50,status:'AUTHORIZED',response_code:0,authorization_code:'1234'});
    }
    assert.equal(options.method, 'GET');
    return response({
      buy_order: order.buy_order, session_id: order.session_id,
      amount: 50, status: 'INITIALIZED', ...status
    });
  };
  return {fetcher, operations, order: () => order, creates: () => creates, commits: () => commits};
}

async function runWith(mock, fn) {
  const originalFetch = global.fetch;
  const originalError = console.error;
  const originalInfo = console.info;
  global.fetch = mock.fetcher;
  console.error = () => {};
  console.info = () => {};
  try { return await fn(await validation); }
  finally { global.fetch = originalFetch; console.error = originalError; console.info = originalInfo; }
}

test('production URL accepts the explicit TLS port and rejects other destinations', async () => {
  const {validCheckoutUrl} = await validation;
  assert.equal(validCheckoutUrl(checkout), true);
  assert.equal(validCheckoutUrl(checkout.replace('.cl/', '.cl:443/')), true);
  for (const url of [
    checkout.replace('webpay3g.', 'webpay3gint.'),
    checkout.replace('https:', 'http:'),
    checkout.replace('.cl/', '.cl:444/'),
    checkout.replace('webpay3g.', 'user:pass@webpay3g.'),
    checkout + '?return=evil', checkout + '#fragment',
    'https://evil.example/webpayserver/initTransaction'
  ]) assert.equal(validCheckoutUrl(url), false, url);
});

test('production checkout persists a token returned with :443 before handing it to the payer', async () => {
  const mock = gatewayMock({create: () => response({token, url: checkout.replace('.cl/', '.cl:443/')})});
  await runWith(mock, async ({start}) => {
    const result = await start(request());
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), {url: checkout, token});
    assert.deepEqual(mock.operations, ['start', 'attach']);
    assert.equal(mock.order().state, 'open');
  });
});

test('failed creation releases its own unexposed attempt so another click can recover', async () => {
  const mock = gatewayMock({create: () => new Response('', {status: 503})});
  await runWith(mock, async ({start}) => {
    assert.equal((await start(request())).status, 503);
    assert.deepEqual(mock.operations, ['start', 'release']);
    assert.equal(mock.order().state, 'failed');
  });
});

test('untrusted checkout destination releases the attempt and never hands out its token', async () => {
  const mock = gatewayMock({create: () => response({token, url: 'https://evil.example'})});
  await runWith(mock, async ({start}) => {
    const result = await start(request());
    assert.equal(result.status, 503);
    assert.ok(!(await result.text()).includes(token));
    assert.deepEqual(mock.operations, ['start', 'release']);
  });
});

test('an ambiguous attach keeps an already stored open token', async () => {
  const mock = gatewayMock({attach: () => { throw Error('connection lost after database commit'); }});
  await runWith(mock, async ({start}) => {
    assert.equal((await start(request())).status, 503);
    assert.equal(mock.order().state, 'open');
    assert.deepEqual(mock.operations, ['start', 'attach', 'release']);
  });
});

test('a competing creation is left untouched', async () => {
  const mock = gatewayMock({row: {buy_order: 'CV' + 'c'.repeat(20), session_id: sessionId, state: 'creating'}});
  await runWith(mock, async ({start}) => {
    assert.equal((await start(request())).status, 409);
    assert.deepEqual(mock.operations, ['start']);
    assert.equal(mock.creates(), 0);
  });
});

test('a previously opened unpaid token is never handed out for automatic reuse', async () => {
  const mock = gatewayMock({row: {buy_order: 'CV' + 'c'.repeat(20), session_id: sessionId, state: 'open', token}});
  await runWith(mock, async ({start}) => {
    const result = await start(request());
    assert.equal(result.status, 409);
    assert.equal((await result.json()).code,'restart_available');
    assert.equal(mock.creates(), 0);
    assert.deepEqual(mock.operations, ['start', 'expire']);
  });
});

test('already approved transaction is recorded and blocks a second purchase', async () => {
  const mock = gatewayMock({
    row: {buy_order: 'CV' + 'c'.repeat(20), session_id: sessionId, state: 'open', token},
    status: {status: 'AUTHORIZED', response_code: 0, authorization_code: '1234'}
  });
  await runWith(mock, async ({start}) => {
    assert.equal((await start(request())).status, 409);
    assert.equal(mock.order().state, 'paid');
    assert.equal(mock.creates(), 0);
    assert.deepEqual(mock.operations, ['start', 'paid']);
  });
});

test('expired initialized checkout is retired before a new transaction is created', async () => {
  const mock=gatewayMock({
    row:{buy_order:'CV'+'c'.repeat(20),session_id:sessionId,state:'open',token},
    expired:true
  });
  await runWith(mock, async ({start}) => {
    const result=await start(request());
    assert.equal(result.status,200);
    assert.equal(mock.creates(),1);
    assert.deepEqual(mock.operations,['start','expire','start','attach']);
    assert.notEqual(mock.order().buy_order,'CV'+'c'.repeat(20));
  });
});

test('expiry never replaces an in-flight commit', async () => {
  const mock=gatewayMock({
    row:{buy_order:'CV'+'c'.repeat(20),session_id:sessionId,state:'open',token,commit_started_at:'2026-01-01'},
    expired:true
  });
  await runWith(mock, async ({start}) => {
    assert.equal((await start(request())).status,409);
    assert.equal(mock.creates(),0);
    assert.equal(mock.order().state,'open');
  });
});

test('duplicate callbacks can claim the commit only once', async () => {
  const ref='CV'+'c'.repeat(20);
  const mock=gatewayMock({row:{buy_order:ref,session_id:sessionId,state:'open',token,commit_started_at:'2026-01-01'}});
  await runWith(mock,async ({finish})=>{
    const result=await finish(new Request(origin+'/api/validation-return?order='+ref+'&token_ws='+token));
    assert.equal(result.status,303);
    assert.equal(result.headers.get('location'),'/api/validation-receipt');
    assert.deepEqual(mock.operations,['lookup','claim']);
  });
});

test('bank cancellation only reads the provider status', async () => {
  const ref='CV'+'c'.repeat(20);
  const mock=gatewayMock({row:{buy_order:ref,session_id:sessionId,state:'open',token}});
  await runWith(mock,async ({finish})=>{
    await finish(new Request(origin+'/api/validation-return?order='+ref+'&TBK_TOKEN='+token));
    assert.deepEqual(mock.operations,['lookup']);
  });
});

test('successful callback claims and confirms the payment once, including repeated reloads', async () => {
  const ref='CV'+'c'.repeat(20);
  const mock=gatewayMock({row:{buy_order:ref,session_id:sessionId,state:'open',token}});
  await runWith(mock,async ({finish})=>{
    for(let repeat=0;repeat<2;repeat++) {
      const result=await finish(new Request(origin+'/api/validation-return?order='+ref+'&token_ws='+token));
      assert.equal(result.status,303);
      assert.equal(result.headers.get('location'),'/api/validation-receipt');
    }
    assert.equal(mock.order().state,'paid');
    assert.equal(mock.commits(),1);
    assert.deepEqual(mock.operations,['lookup','claim','paid','lookup']);
  });
});

test('explicit restart creates a distinct checkout after checking the previous attempt', async () => {
  const ref='CV'+'c'.repeat(20),oldToken='d'.repeat(64);
  const mock=gatewayMock({row:{buy_order:ref,session_id:sessionId,state:'open',token:oldToken}});
  await runWith(mock,async ({start})=>{
    const result=await start(request({restart:ref}));
    assert.equal(result.status,200);
    assert.notEqual((await result.json()).token,oldToken);
    assert.equal(mock.creates(),1);
    assert.deepEqual(mock.operations,['start','restart','start','attach']);
  });
});

test('restart for another order cannot replace the current attempt', async () => {
  const ref='CV'+'c'.repeat(20);
  const mock=gatewayMock({row:{buy_order:ref,session_id:sessionId,state:'open',token}});
  await runWith(mock,async ({start})=>{
    const result=await start(request({restart:'CV'+'e'.repeat(20)}));
    assert.equal(result.status,409);
    assert.equal((await result.json()).order,ref);
    assert.equal(mock.creates(),0);
    assert.deepEqual(mock.operations,['start','expire']);
  });
});

test('malformed restart request is rejected before touching the ledger', async () => {
  const mock=gatewayMock();
  await runWith(mock,async ({start})=>{
    assert.equal((await start(request({restart:['CV'+'c'.repeat(20)]}))).status,400);
    assert.deepEqual(mock.operations,[]);
  });
});

test('staff can consult a paid validation and open a receipt without starting another payment', async () => {
  const mock=gatewayMock({row:{buy_order:'CV'+'c'.repeat(20),session_id:sessionId,state:'paid',token,approval_code:'1234'}});
  await runWith(mock,async ({start,showReceipt})=>{
    const status=await start(new Request(origin+'/api/validation-pay',{headers:{Authorization:bearer}}));
    assert.equal(status.status,200);
    const data=await status.json();
    assert.equal(data.state,'paid');
    assert.equal(data.receiptUrl,'/api/validation-receipt');
    assert.equal(data.token,undefined);
    const cookie=status.headers.get('set-cookie');
    assert.ok(cookie.includes('HttpOnly'));
    const receipt=await showReceipt(new Request(origin+data.receiptUrl,{headers:{cookie:cookie.split(';')[0]}}));
    assert.equal(receipt.status,200);
    assert.match(await receipt.text(),/1234/);
    assert.deepEqual(mock.operations,['latest','receipt']);
    assert.equal(mock.creates(),0);
    assert.equal(mock.commits(),0);
  });
});

test('receipt rejects missing or tampered access before looking up the order', async () => {
  const mock=gatewayMock();
  await runWith(mock,async ({showReceipt})=>{
    const receipt=await showReceipt(new Request(origin+'/api/validation-receipt'));
    assert.equal(receipt.status,401);
    assert.deepEqual(mock.operations,[]);
  });
});
