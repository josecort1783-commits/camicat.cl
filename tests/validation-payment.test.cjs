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
const request = () => new Request(origin + '/api/validation-pay', {
  method: 'POST',
  headers: {Origin: origin, Authorization: bearer}
});
const response = data => Response.json(data);

function gatewayMock({create, attach, row, status} = {}) {
  const operations = [];
  let order = row;
  let creates = 0;
  const fetcher = async (url, options = {}) => {
    if (url.includes('/auth/v1/user')) {
      return response({id: userId, email: 'tech@example.invalid', email_confirmed_at: '2026-01-01'});
    }
    if (url.includes('/camicat_admin_members')) return response([{user_id: userId}]);
    if (url.includes('/rpc/')) {
      const body = JSON.parse(options.body);
      operations.push(body.operation);
      if (body.operation === 'start') {
        order ||= {buy_order: body.reference, session_id: sessionId, state: 'creating', token: null};
      }
      if (body.operation === 'attach') {
        order = {...order, state: 'open', token: body.gateway_token};
        if (attach) return attach(order);
      }
      if (body.operation === 'release' && order.state === 'creating') order.state = 'failed';
      if (body.operation === 'paid') order.state = 'paid';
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
    assert.equal(options.method, 'GET');
    return response({
      buy_order: order.buy_order, session_id: order.session_id,
      amount: 50, status: 'INITIALIZED', ...status
    });
  };
  return {fetcher, operations, order: () => order, creates: () => creates};
}

async function runWith(mock, fn) {
  const originalFetch = global.fetch;
  const originalError = console.error;
  global.fetch = mock.fetcher;
  console.error = () => {};
  try { return await fn(await validation); }
  finally { global.fetch = originalFetch; console.error = originalError; }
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

test('retry resumes an existing unpaid token without creating another transaction', async () => {
  const mock = gatewayMock({row: {buy_order: 'CV' + 'c'.repeat(20), session_id: sessionId, state: 'open', token}});
  await runWith(mock, async ({start}) => {
    const result = await start(request());
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), {url: checkout, token});
    assert.equal(mock.creates(), 0);
    assert.deepEqual(mock.operations, ['start']);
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
