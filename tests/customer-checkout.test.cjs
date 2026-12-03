const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const key='unit-test-server-key-that-is-only-used-in-this-fixture';
const hash=s=>createHash('sha256').update(s).digest('hex');
async function database(){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema extensions;create schema camicat_private;create schema auth;
 create function auth.uid() returns uuid language sql as 'select null::uuid';
 create function extensions.gen_random_bytes(n int) returns bytea language sql as 'select substring(decode(md5(random()::text)||md5(random()::text),''hex'') for n)';
 create function extensions.digest(v text,kind text) returns bytea language sql as 'select sha256(convert_to(v,''UTF8''))';
 create table camicat_admin_members(user_id uuid,panel_label text);
 create table camicat_catalog(id text primary key,products jsonb,revision int default 1,updated_at timestamptz default now());
 create table camicat_public_catalog(id text primary key,products jsonb);
 insert into camicat_catalog(id,products)values('main','[]');insert into camicat_public_catalog values('main','[]');`);
 for(const file of ['20261116045401_customer_requests_and_audit.sql','20261120232737_camicat_order_notifications.sql','20261202032503_customer_webpay_checkout.sql','20261202044445_real_editable_catalog.sql','20261202050658_checkout_service_access.sql','20261202171037_camicat_local_delivery.sql','20261202171056_camicat_local_delivery_normalize_region.sql','20261202173136_camicat_catalog_reference_price.sql','20261202205140_camicat_order_variant_snapshot.sql'])await db.exec(readFileSync('supabase/migrations/'+file,'utf8'));
 await db.query('insert into camicat_private.checkout_access values(true,$1)',[hash(key)]);
 await db.exec(`create function camicat_private.test_publish() returns trigger language plpgsql as $$ begin update public.camicat_public_catalog set products=camicat_private.public_products(new.products) where id=new.id;return new;end $$;create trigger test_publish after update on camicat_catalog for each row execute function camicat_private.test_publish();update camicat_catalog set products=products;
 alter table camicat_catalog add constraint valid_catalog_fixture check(camicat_private.valid_products(products));`);
 return db;
}
const rpc=async(db,p,secret=key)=>(await db.query('select public.camicat_checkout_order($1,$2) as data',[secret,p])).rows[0].data;
async function setProduct(db,{price=10000,stock=2}={}){
 const seed=JSON.parse(readFileSync('public/catalog-real.json','utf8'));seed[0].price=price;seed[0].stock=stock;
 await db.query("update camicat_catalog set products=$1 where id='main'",[seed]);return seed[0];
}
async function receive(db,n,item,quantity=1,delivery={}){
 const token=n.toString(16).padStart(64,'0'),request_id=`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 const data=(await db.query('select to_jsonb(public.camicat_receive_request($1)) as data',[{request_id,token_hash:hash(token),receipt_token:token,rate_key:'fixture-'+n,kind:'catalogo',name:'Prueba de integración',email:`cliente${n}@example.invalid`,delivery:'retiro',commune:'',region:'',note:'',items:[{id:item.id,quantity}],...delivery}])).rows[0].data;
 return {token,order:data};
}
test('a real catalogue has no invented prices; DB validates images, crops and gallery while keeping anonymous access private',async()=>{
 const db=await database();try{
  const {rows}=await db.query('select products from camicat_catalog');assert.equal(rows[0].products.length,26);assert.ok(rows[0].products.every(p=>p.price===0&&p.image.startsWith('assets/taller/')));
  const item=rows[0].products[0];assert.equal((await db.query('select camicat_private.valid_products($1) as valid',[[item]])).rows[0].valid,true);
  for(const change of [{image:'javascript:alert(1)'},{gallery:['https://untrusted.example/image.webp']},{photoFrame:{x:50,y:50,zoom:99}}])assert.equal((await db.query('select camicat_private.valid_products($1) as valid',[[{...item,...change}]])).rows[0].valid,false);
  await assert.rejects(rpc(db,{operation:'status',hash:'x'},'incorrect-key'),/insufficient_privilege/);
  assert.equal((await db.query("select has_function_privilege('service_role','public.camicat_checkout_order(text,jsonb)','EXECUTE') allowed")).rows[0].allowed,true);await db.exec('set role anon');await assert.rejects(db.query('select * from camicat_payment_attempts'),/permission denied/);await assert.rejects(db.query('select * from camicat_private.checkout_access'),/permission denied/);await db.exec('reset role');
 }finally{await db.close();}
});
test('checkout charges only the confirmed DB total, commits once and decrements inventory once despite repeated callbacks',async()=>{
 const db=await database();try{
  const product=await setProduct(db);const {token,order}=await receive(db,1,product);
  assert.equal(order.status,'confirmado');assert.equal(order.total,10000);
  const {createCustomerPayments}=await import('../server/customer-payment.mjs');let remote=null,creates=0,commits=0;
  const fetcher=async(url,options)=>{
   if(url.includes('/rpc/camicat_checkout_order')){const body=JSON.parse(options.body);try{return Response.json(await rpc(db,body.p,body.secret));}catch(e){return Response.json({message:e.message},{status:409});}}
   if(url.includes('/functions/v1/'))return Response.json({emailStatus:'sent'});
   if(options.method==='POST'){creates++;const body=JSON.parse(options.body);assert.equal(body.amount,10000);remote={...body,token:'b'.repeat(64),status:'INITIALIZED',response_code:null};return Response.json({url:'https://webpay3g.transbank.cl:443/webpayserver/initTransaction',token:remote.token});}
   if(options.method==='PUT'){commits++;remote={...remote,status:'AUTHORIZED',response_code:0,authorization_code:'TEST-APPROVAL',payment_type_code:'VD',installments_number:0};}
   return Response.json(remote);
  };
  const handler=createCustomerPayments({fetcher,env:{CAMICAT_CHECKOUT_LEDGER_KEY:key,CAMICAT_WEBPAY_PROD_API_KEY:'fixture-api-key',CAMICAT_WEBPAY_PROD_COMMERCE_CODE:'597000000000'}});
  const req=data=>new Request('https://www.camicat.cl/api/checkout-pay',{method:'POST',headers:{Origin:'https://www.camicat.cl'},body:JSON.stringify(data)});
  const first=await handler.start(req({token,accepted:true,amount:50}));assert.equal(first.status,200);const init=await first.json();assert.equal(creates,1);
  const repeated=await handler.start(req({token,accepted:true}));assert.equal(repeated.status,409);assert.equal((await repeated.json()).code,'restart_available');assert.equal(creates,1);
  const initialCookie=first.headers.get('set-cookie');
  assert.match(initialCookie,/HttpOnly; SameSite=Lax/);
  const before=await handler.status(new Request('https://www.camicat.cl/api/checkout-status',{headers:{Cookie:initialCookie.split(';')[0]}}));
  const pending=await before.json();assert.equal(pending.paymentUrl,'/pagar.html#'+token);assert.equal(pending.trackingUrl,null);assert.equal(pending.canPay,true);
  const root='https://www.camicat.cl/api/checkout-return?order='+init.reference;
  for(const suffix of ['', '&token_ws='+init.token+'&TBK_TOKEN='+init.token]){
   const incomplete=await handler.finish(new Request(root+suffix));assert.equal(incomplete.status,303);
   assert.match(incomplete.headers.get('location'),/resultado=pendiente/);
   assert.equal(incomplete.headers.get('set-cookie'),null);assert.match(incomplete.headers.get('cache-control'),/no-store/);
   assert.equal(commits,0);
  }
  const callback=()=>new Request(root+'&token_ws='+init.token);
  const done=await handler.finish(callback());assert.equal(done.status,303);assert.equal(done.headers.get('location'),'https://www.camicat.cl/pagar.html');assert.match(done.headers.get('set-cookie'),/HttpOnly/);
  await handler.finish(callback());assert.equal(commits,1);
  const row=(await db.query('select payment_status from camicat_orders where id=$1',[order.id])).rows[0];assert.equal(row.payment_status,'paid');
  assert.equal((await db.query("select count(*)::int n from camicat_order_notifications where kind in ('customer_paid','owner_paid')")).rows[0].n,2);
  assert.equal((await db.query("select products->0->>'stock' stock from camicat_catalog")).rows[0].stock,'1');
  assert.equal((await handler.start(req({token,accepted:true}))).status,409);assert.equal(creates,1);
  const receipt=await handler.status(new Request('https://www.camicat.cl/api/checkout-status',{headers:{Cookie:done.headers.get('set-cookie').split(';')[0]}}));assert.equal(receipt.status,200);const data=await receipt.json();assert.equal(data.trackingUrl,'/pedidos.html#'+token);assert.equal(data.emailStatus,'sent');assert.ok(!JSON.stringify(data).includes('fixture-api-key'));assert.ok(!JSON.stringify(data).includes(remote.token));
 }finally{await db.close();}
});
test('inventory reservations, creation leases and fulfillment guards prevent duplicates and premature shipping',async()=>{
 const db=await database();try{
  const product=await setProduct(db,{stock:1});const one=await receive(db,11,product),two=await receive(db,12,product);
  const first=await rpc(db,{operation:'start',hash:hash(one.token)});assert.equal(first.created,true);await assert.rejects(db.query("update camicat_orders set commune='Otra comuna' where id=$1",[one.order.id]),/camicat_payment_locked/);
  assert.equal((await rpc(db,{operation:'start',hash:hash(one.token)})).created,false);
  await assert.rejects(rpc(db,{operation:'start',hash:hash(two.token)}),/camicat_unavailable/);
  await assert.rejects(db.query("update camicat_orders set total=50 where id=$1",[one.order.id]),/camicat_payment_locked/);
  await assert.rejects(db.query("update camicat_orders set status='preparando' where id=$1",[one.order.id]),/camicat_payment_required/);
  const t='c'.repeat(64);await rpc(db,{operation:'attach',reference:first.attempt.buy_order,token:t});
  const a=await rpc(db,{operation:'claim',reference:first.attempt.buy_order,token:t}),b=await rpc(db,{operation:'claim',reference:first.attempt.buy_order,token:t});assert.equal(a.claimed,true);assert.equal(b.claimed,false);
  await rpc(db,{operation:'restart',reference:first.attempt.buy_order,token:t});await assert.rejects(rpc(db,{operation:'start',hash:hash(two.token)}),/camicat_unavailable/);
 }finally{await db.close();}
});
test('receipt cookies reject tampering and expiry, and Webpay checkout remains limited to the exact production path',async()=>{
 const {paymentCookie,paymentCookieRef,validPaymentCheckout}=await import('../server/customer-payment.mjs');const reference='CP'+'a'.repeat(20),now=1700000000000,c=paymentCookie(reference,key,now).split(';')[0];
 const req=value=>new Request('https://www.camicat.cl/api/checkout-status',{headers:{Cookie:value}});
 assert.equal(paymentCookieRef(req(c),key,now+500),reference);assert.equal(paymentCookieRef(req(c+'x'),key,now+500),null);assert.equal(paymentCookieRef(req(c),key,now+86400001),null);
 assert.equal(validPaymentCheckout('https://webpay3g.transbank.cl:443/webpayserver/initTransaction'),true);assert.equal(validPaymentCheckout('https://webpay3gint.transbank.cl/webpayserver/initTransaction'),false);assert.equal(validPaymentCheckout('https://webpay3g.transbank.cl/webpayserver/initTransaction?token=x'),false);
});

test('local delivery is $4,000 once per cart after the product discount; unknown destinations remain quotes',async()=>{
 const db=await database();try{
  const product=await setProduct(db,{stock:5});
  const local={delivery:'envio',commune:'  MACHALI\u0301  ',region:'Libertador General Bernardo O’Higgins',address:{street:'Av. de prueba 100'},promotion_code:'BIENVENIDA5',shipping_fee:50,total:50};
  const machali=await receive(db,21,product,2,local);
  assert.equal(machali.order.shipping_fee,4000);assert.equal(machali.order.estimate,19000);assert.equal(machali.order.total,23000);assert.equal(machali.order.status,'confirmado');
  const rancagua=await receive(db,22,product,1,{...local,commune:'RANCAGUA'});
  assert.equal(rancagua.order.total,13500);assert.equal(rancagua.order.status,'confirmado');
  const outside=await receive(db,23,product,1,{...local,commune:'Rancagua',region:'Metropolitana de Santiago'});
  const other=await receive(db,24,product,1,{...local,commune:'San Vicente'});
  for(const {order} of [outside,other]){assert.equal(order.shipping_fee,null);assert.equal(order.total,null);assert.equal(order.status,'recibido');}
  const pickup=await receive(db,25,product);assert.equal(pickup.order.shipping_fee,0);assert.equal(pickup.order.total,10000);
  const short=await receive(db,26,product,1,{...local,address:{street:'X'}});assert.equal(short.order.status,'recibido');assert.equal(short.order.total,null);
  const notEnough=await receive(db,27,product,6,local);assert.equal(notEnough.order.status,'recibido');
  const payment=await rpc(db,{operation:'start',hash:hash(machali.token)});assert.equal(payment.attempt.amount,23000);
  await assert.rejects(rpc(db,{operation:'start',hash:hash(outside.token)}),/camicat_need_confirmation/);
 }finally{await db.close();}
});

test('tracking Edge API returns no shipment timeline until payment is approved',async()=>{
 const {runInNewContext}=require('node:vm');let handler,payment_status='unpaid',eventReads=0;
 const code=readFileSync('supabase/functions/camicat-orders/index.js','utf8').replace(/^import[^\n]+\n/,'');
 runInNewContext(code,{Deno:{env:{get:()=> 'https://fixture.example.invalid'},serve:fn=>{handler=fn;}},createMailerLoader:({create})=>async()=>create({}),createMailer:()=>({}),Response,TextEncoder,TextDecoder,AbortSignal,URL,crypto,
  fetch:async path=>{if(path.includes('camicat_order_events')){eventReads++;return Response.json([{status:'pago_confirmado'}]);}return Response.json([{id:'fixture',public_number:'CAM-PRUEBA',payment_status}]);}});
 const req=()=>new Request('https://fixture.example.invalid',{method:'POST',headers:{Origin:'https://www.camicat.cl'},body:JSON.stringify({action:'track',token:'b'.repeat(64)})});
 const denied=await handler(req());assert.equal(denied.status,409);assert.equal((await denied.json()).code,'payment_required');assert.equal(eventReads,0);
 payment_status='paid';const allowed=await handler(req());assert.equal(allowed.status,200);assert.equal((await allowed.json()).events[0].status,'pago_confirmado');assert.equal(eventReads,1);
});

test('the payment page only adds the tracking step, code and link after approval',async()=>{
 const {JSDOM}=require('jsdom'),token='a'.repeat(64),html=readFileSync('public/pagar.html','utf8');
 const dom=new JSDOM(html,{url:'https://www.camicat.cl/pagar.html#'+token,runScripts:'outside-only'}),w=dom.window,d=w.document;
 const view={order:{public_number:'CAM-DEMO',kind:'catalogo',delivery:'envio',commune:'Machalí',region:'O’Higgins',status:'confirmado',items:[],total:19000,shipping_fee:4000,payment_status:'unpaid'},payment:{},canPay:true};
 w.AbortSignal=AbortSignal;w.fetch=async()=>({ok:true,json:async()=>view});
 w.eval(readFileSync('public/orders-common.js','utf8'));
 w.eval(readFileSync('public/customer-payment.js','utf8'));
 try{
  await new Promise(setImmediate);
  assert.equal(d.querySelector('#paymentFollowStep'),null);
  assert.equal(d.querySelector('#paymentTrack').hidden,true);
  assert.equal(d.querySelector('#paymentProof').hidden,true);
  view.order.payment_status='paid';view.canPay=false;view.trackingUrl='/pedidos.html#'+token;
  d.querySelector('#paymentRefresh').click();await new Promise(setImmediate);
  assert.match(d.querySelector('#paymentFollowStep').textContent,/Seguimiento/);
  assert.equal(d.querySelector('#paymentTrack').hidden,false);
  assert.match(d.querySelector('#paymentProof').textContent,/Código de seguimientoCAM-DEMO/);
 }finally{dom.window.close();}
});

test('real checkout ledger, outbox and renderer deliver two test receipts with no tab and recover a temporary mail failure',async()=>{
 const db=await database();
 try{
  const {createCustomerPayments}=await import('../server/customer-payment.mjs');
  const {createMailer}=await import('../supabase/functions/camicat-orders/notifications.mjs');
  const product=await setProduct(db),{token,order}=await receive(db,38,product);
  await db.query('update camicat_order_notifications set state=$1 where order_id=$2',['sent',order.id]);
  const accepted=new Map(),seen=new Map();let denyOwner=true,provider,commits=0;
  const outbox=async(table,query,{method,body}={})=>{
   if(table==='rpc/camicat_claim_notifications')return (await db.query('select * from camicat_claim_notifications($1)',[body.p])).rows;
   assert.equal(table,'camicat_order_notifications');
   const p=new URLSearchParams(query);
   if(method==='PATCH'){
    const entries=Object.entries(body);
    const set=entries.map(([k],i)=>k+'=$'+(i+3)).join(',');
    return (await db.query(`update camicat_order_notifications set ${set} where id=$1 and lease_id=$2 and state='sending' returning *`,[p.get('id').slice(3),p.get('lease_id').slice(3),...entries.map(x=>x[1])])).rows;
   }
   const fields=p.get('select');assert.match(fields,/^(tracking_token|state)$/);
   return (await db.query(`select ${fields} from camicat_order_notifications where order_id=$1 and kind=$2 limit 1`,[p.get('order_id').slice(3),p.get('kind').slice(3)])).rows;
  };
  const mailer=createMailer({db:outbox,rpc:async()=>{},origin:'https://www.camicat.cl',key:'fixture',from:'CamiCat <shop@example.invalid>',ownerRecipients:['owner@example.invalid'],fetchMail:async(_,p)=>{
   const id=p.headers['Idempotency-Key'],body=JSON.parse(p.body);
   if(seen.has(id))assert.deepEqual(body,seen.get(id));else seen.set(id,body);
   if(body.to.includes('owner@example.invalid')&&denyOwner)return new Response(null,{status:503});
   accepted.set(id,body);return Response.json({id:'receipt-'+accepted.size});
  }});
  const fetcher=async(url,p)=>{
   const body=p.body&&JSON.parse(p.body);
   if(url.includes('/rpc/camicat_checkout_order'))try{return Response.json(await rpc(db,body.p,body.secret));}catch(e){return Response.json({message:e.message},{status:409});}
   if(url.includes('/functions/v1/')){assert.equal(body.action,'payment-notify');return Response.json({emailStatus:await mailer.dispatch(order.id)});}
   if(p.method==='POST'){
    provider={buy_order:body.buy_order,session_id:body.session_id,amount:body.amount,status:'INITIALIZED',response_code:null};
    return Response.json({url:'https://webpay3g.transbank.cl/webpayserver/initTransaction',token:'b'.repeat(64)});
   }
   if(p.method==='PUT'){commits++;provider={...provider,status:'AUTHORIZED',response_code:0,authorization_code:'FIXTURE'};}
   return Response.json(provider);
  };
  const h=createCustomerPayments({fetcher,env:{CAMICAT_CHECKOUT_LEDGER_KEY:key,CAMICAT_WEBPAY_PROD_API_KEY:'fixture-api-key',CAMICAT_WEBPAY_PROD_COMMERCE_CODE:'597000000000'}});
  const init=await h.start(new Request('https://www.camicat.cl/api/checkout-pay',{method:'POST',headers:{Origin:'https://www.camicat.cl'},body:JSON.stringify({accepted:true,token})}));
  const p=await init.json(),callback=()=>new Request('https://www.camicat.cl/api/checkout-return?order='+p.reference+'&token_ws='+p.token);
  await h.finish(callback());await h.finish(callback());assert.equal(commits,1);
  const read=async()=> (await db.query("select payment_status, public_number from camicat_orders where id=$1",[order.id])).rows[0];
  const notices=async()=> (await db.query("select kind,state from camicat_order_notifications where order_id=$1 and kind in ('customer_paid','owner_paid') order by kind",[order.id])).rows;
  assert.deepEqual(await read(),{payment_status:'paid',public_number:order.public_number});
  assert.deepEqual(await notices(),[{kind:'customer_paid',state:'sent'},{kind:'owner_paid',state:'failed'}]);
  assert.equal(accepted.size,1);
  const [customer]=accepted.values();assert.deepEqual(customer.to,['cliente38@example.invalid']);
  assert.match(customer.text,new RegExp(order.public_number));assert.match(customer.text,new RegExp('/pedidos.html#'+token));
  // The scheduled worker retries, without another page request, payment callback or charge.
  denyOwner=false;await db.query("update camicat_order_notifications set retry_after=now() where state='failed' and order_id=$1",[order.id]);
  await mailer.dispatch(order.id);await mailer.dispatch(order.id);
  assert.equal(accepted.size,2);assert.equal(seen.size,2);
  const owner=[...accepted.values()].find(x=>x.to.includes('owner@example.invalid'));
  assert.match(owner.text,new RegExp('/admin\\?pedido='+order.public_number+'#pedidos'));assert.equal(owner.text.includes(token),false);
  assert.deepEqual(await notices(),[{kind:'customer_paid',state:'sent'},{kind:'owner_paid',state:'sent'}]);
 }finally{await db.close();}
});

test('bounded checkout request reader preserves valid streamed UTF-8 and releases an incomplete stream',async()=>{
 const {limitedText}=await import('../server/limited-request-body.mjs');
 const encoder=new TextEncoder(),expected='retiro en Requínoa';
 const sample=encoder.encode(expected),split=sample.indexOf(0xc3)+1;
 const good=new Request('https://fixture.invalid',{method:'POST',duplex:'half',body:new ReadableStream({start(c){c.enqueue(sample.slice(0,split));c.enqueue(sample.slice(split));c.close();}})});
 assert.equal(await limitedText(good,sample.byteLength),expected);
 let cancelled=false;
 const late=new Request('https://fixture.invalid',{method:'POST',duplex:'half',body:new ReadableStream({cancel(){cancelled=true;}})});
 assert.equal(await limitedText(late,256,10),null);assert.equal(cancelled,true);
});

test('checkout endpoints handle bounded inputs before attempting external service calls',async()=>{
 const {createCustomerPayments}=await import('../server/customer-payment.mjs');
 let calls=0;
 const handler=createCustomerPayments({fetcher:async()=>{calls++;throw Error('Unexpected outbound connection');},env:{CAMICAT_CHECKOUT_LEDGER_KEY:key,CAMICAT_WEBPAY_PROD_API_KEY:'fixture-api-key',CAMICAT_WEBPAY_PROD_COMMERCE_CODE:'597000000000'}});
 const opt=body=>({method:'POST',headers:{Origin:'https://www.camicat.cl'},body});
 const url='https://www.camicat.cl/api/';
 assert.equal((await handler.status(new Request(url+'checkout-status',opt('{')))).status,400);
 assert.equal((await handler.start(new Request(url+'checkout-pay',opt('{')))).status,400);
 assert.equal((await handler.status(new Request(url+'checkout-status',opt('á'.repeat(129))))).status,400);
 assert.equal((await handler.start(new Request(url+'checkout-pay',opt('a'.repeat(513))))).status,400);
 assert.equal((await handler.finish(new Request(url+'checkout-return?order=CP'+'a'.repeat(20),opt('a'.repeat(4097))))).status,400);
 assert.equal(calls,0);
});

test('colored cart rows keep distinct SKUs, trusted variants, amounts and quantities through the paid order and both mail snapshots',async()=>{
 const db=await database();try{
  const product=await setProduct(db,{price:12000,stock:7});
  const blue={...product,id:'aro-fixture-azul',name:'Aro de prueba Azul',groupName:'Aro de prueba',colorName:'Azul'};
  const green={...blue,id:'aro-fixture-verde',name:'Aro de prueba Verde',colorName:'Verde',stock:5};
  await db.query("update camicat_catalog set products=$1 where id='main'",[[blue,green]]);
  const {token,order}=await receive(db,44,blue,2,{
   delivery:'envio',commune:'Machalí',region:'O’Higgins',address:{street:'Calle de prueba 31'},
   items:[{id:blue.id,quantity:2,colorName:'Nombre no confiable',unit:1},{id:green.id,quantity:1,colorName:'Otro nombre no confiable',unit:1}]
  });
  const rows=items=>items.map(({id,groupName,colorName,quantity,price})=>({id,groupName,colorName,quantity,price}));
  assert.deepEqual(rows(order.items),[
   {id:blue.id,groupName:'Aro de prueba',colorName:'Azul',quantity:2,price:12000},
   {id:green.id,groupName:'Aro de prueba',colorName:'Verde',quantity:1,price:12000}
  ]);
  assert.equal(order.total,40000);assert.equal(order.shipping_fee,4000);
  await db.query("update camicat_catalog set products=$1 where id='main'",[[{...blue,colorName:'Nuevo nombre de catálogo'},green]]);
  const open=await rpc(db,{operation:'start',hash:hash(token)}),ref=open.attempt.buy_order,bankToken='c'.repeat(64);
  assert.equal(open.attempt.amount,40000);
  await rpc(db,{operation:'attach',reference:ref,token:bankToken});
  await rpc(db,{operation:'claim',reference:ref,token:bankToken});
  const paid=()=>rpc(db,{operation:'paid',reference:ref,token:bankToken,amount:40000,approval:'FIXTURE',paymentType:'VD'});
  await paid();await paid();
  const current=await rpc(db,{operation:'status',hash:hash(token)});
  assert.equal(current.order.public_number,order.public_number);
  assert.equal(current.order.payment_status,'paid');
  assert.deepEqual(rows(current.order.items),rows(order.items));
  const {rows:notifications}=await db.query("select kind,snapshot from camicat_order_notifications where order_id=$1 and kind in ('customer_paid','owner_paid') order by kind",[order.id]);
  assert.deepEqual(notifications.map(n=>n.kind),['customer_paid','owner_paid']);
  for(const {snapshot} of notifications){assert.equal(snapshot.public_number,order.public_number);assert.deepEqual(rows(snapshot.items),rows(order.items));assert.equal(snapshot.total,40000);}
  assert.deepEqual((await db.query("select products from camicat_catalog where id='main'")).rows[0].products.map(p=>p.stock),[5,4]);
 }finally{await db.close();}
});
