const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const source=()=>import('../../supabase/functions/camicat-orders/notifications.mjs');
const order={id:'11111111-1111-4111-8111-111111111111',public_number:'CAM-1234567890ABCDEF',customer_name:'Prueba <script>',customer_email:'cliente@example.invalid',kind:'catalogo',status:'recibido',items:[{quantity:2,name:'Flor dorada'}],delivery:'envio',commune:'Rancagua',region:'O’Higgins',estimate:29980,total:null,note:'Para regalo'};
test('API exige correo confirmado, membresía y política privada; auditoría conserva su permiso',async()=>{
 const {runInNewContext}=require('node:vm');let handler,member=true,allowed=true,confirmed=true,factors=[];
 const code=readFileSync('../supabase/functions/camicat-orders/index.js','utf8').replace(/^import[^\n]+\n/,'');
 runInNewContext(code,{Deno:{env:{get:k=>k==='SUPABASE_URL'?'https://test.example.invalid':'test'},serve:f=>{handler=f;}},atob,createMailerLoader:({create})=>async()=>create({}),createMailer:()=>({configured:false,summary:async()=>[]}),Response,TextDecoder,TextEncoder,AbortSignal,
  fetch:async path=>new Response(JSON.stringify(path.includes('/auth/v1/user')?{factors,id:order.id,email:'staff@example.invalid',email_confirmed_at:confirmed?'2026-01-01':null}:path.includes('camicat_admin_members')?(member?[{panel_label:'Equipo de prueba'}]:[]):path.includes('camicat_order_staff_policy')?(allowed?[{can_read_audit:true}]:[]):[]),{status:200})});
 const request=(action,token='a'.repeat(50))=>new Request('https://test.example.invalid',{method:'POST',headers:{Origin:'https://www.camicat.cl',Authorization:'Bearer '+token},body:JSON.stringify({action})});
 assert.equal((await handler(request('staff-list'))).status,200);
 assert.equal((await (await handler(request('staff-list'))).json()).actor.audit,true);
 factors=[{status:'verified'}];
 const bearer=aal=>'header.'+Buffer.from(JSON.stringify({aal})).toString('base64url')+'.'+'x'.repeat(40);
 assert.equal((await handler(request('staff-list',bearer('aal1')))).status,401);
 assert.equal((await handler(request('staff-list',bearer('aal2')))).status,200);
 factors=[];
 allowed=false;assert.equal((await handler(request('staff-list'))).status,401);
 allowed=true;member=false;assert.equal((await handler(request('staff-list'))).status,401);
 member=true;confirmed=false;assert.equal((await handler(request('staff-list'))).status,401);
});
test('panel avisa nuevos pedidos sin borrar lo que se está editando y se limpia al salir',async()=>{
 const {JSDOM}=require('jsdom');const dom=new JSDOM(readFileSync('src/index.html','utf8'),{url:'https://www.camicat.cl/admin/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window;let tick,calls=0;
 try{
  w.setInterval=f=>{tick=f;return 1;};w.clearInterval=()=>{};
  w.eval(readFileSync('../public/orders-common.js','utf8'));
  w.CamicatOrders.request=async action=>{calls++;return action==='staff-alerts'?{needsResponse:2,mailConfigured:false}:{orders:[{...order,items:[{quantity:1,name:'Anillo enrejado · Rosado',groupName:'Anillos enrejados',colorName:'Rosado'},{quantity:2,name:'Flor de cristal',groupName:'Aros de flor',colorName:'Lila'}],created_at:'2026-11-20T12:00:00Z',mail_status:'pending'}],actor:{audit:false},needsResponse:1,mailConfigured:false,notifications:[{order_id:order.id,kind:'owner_request',state:'pending'}]};};
  w.eval(readFileSync('src/orders.js','utf8').replace('export function createOrders','window.createOrders=function'));
  const ui=w.createOrders({auth:{getSession:async()=>({data:{session:{access_token:'test'}}})}});ui.connect({id:'staff'});await new Promise(r=>setTimeout(r,10));
  const d=w.document;assert.equal(d.getElementById('staffOrderNotice').hidden,false);assert.match(d.getElementById('staffMailStatus').textContent,/pendientes de configuración/);
  assert.equal([...d.querySelectorAll('#staffOrdersList dt')].find(e=>e.textContent==='Selección').nextElementSibling.textContent,'1 × Anillo enrejado · Rosado · 2 × Flor de cristal · Lila');
  const input=d.querySelector('#staffOrdersList textarea');input.value='No perder este borrador';await tick();
  assert.equal(d.querySelector('#staffOrdersList textarea'),input);assert.equal(input.value,'No perder este borrador');assert.match(d.getElementById('staffOrderNotice').textContent,/2 solicitudes/);
  ui.connect(null);assert.equal(d.getElementById('staffOrderNotice').hidden,true);assert.equal(d.getElementById('staffOrdersList').children.length,0);
  const before=calls;await tick();assert.equal(calls,before);
 }finally{w.close();}
});
test('avisos diferencian solicitud, entrega y pago; protegen el HTML y los destinatarios',async()=>{
 const {buildMessage}=await source(),ownerEmails=['owner@example.invalid'],config={origin:'https://www.camicat.cl',from:'Camicat <pedidos@example.invalid>',ownerRecipients:ownerEmails};
 const owner=buildMessage({kind:'owner_request',snapshot:order},config);
 assert.deepEqual(owner.to,ownerEmails);assert.match(owner.text,/antes de cobrar/);assert.match(owner.text,/2 × Flor dorada/);assert.match(owner.html,/&lt;script&gt;/);assert.ok(!owner.html.includes('<script>'));assert.match(owner.text,/admin\?pedido=CAM-1234567890ABCDEF#pedidos/);
 const receipt=buildMessage({kind:'customer_receipt',snapshot:order,tracking_token:'a'.repeat(64)},config);
 assert.deepEqual(receipt.to,[order.customer_email]);assert.match(receipt.text,/todavía no está pagado/);assert.match(receipt.text,/pagar.html#a{64}/);
 const paid=buildMessage({kind:'owner_paid',snapshot:{...order,total:32980}},config);
 assert.match(paid.subject,/Pago confirmado/);assert.match(paid.text,/Prepara las piezas/);assert.match(paid.text,/32.980/);
});
test('despacho confirmado se desglosa y el enlace privado de seguimiento aparece después del pago',async()=>{
 const {buildMessage}=await source(),token='a'.repeat(64),config={origin:'https://www.camicat.cl',from:'Camicat <pedidos@example.invalid>',ownerRecipients:['owner@example.invalid','second@example.invalid']};
 const fixed={...order,status:'confirmado',total:33980,shipping_fee:4000,tracking:'Carrier-001'};
 const before=buildMessage({kind:'customer_receipt',snapshot:fixed,tracking_token:token},config);
 assert.match(before.text,/Subtotal de productos:.*29\.980/);
 assert.match(before.text,/Despacho:.*4\.000/);
 assert.match(before.text,/Total acordado:.*33\.980/);
 assert.match(before.text,/pagar\.html#a{64}/);
 assert.doesNotMatch(before.text,/Código de seguimiento|Carrier-001|pedidos\.html|Total pagado/);
 const after=buildMessage({kind:'customer_paid',snapshot:{...fixed,payment_status:'paid'},tracking_token:token},config);
 assert.deepEqual(after.to,[order.customer_email]);
 assert.match(after.text,/Gracias por tu compra/);
 assert.match(after.text,/Total pagado:.*33\.980/);
 assert.match(after.text,/Código de seguimiento del pedido: CAM-1234567890ABCDEF/);
 assert.match(after.text,/pedidos\.html#a{64}/);
 assert.match(after.html,/Código de seguimiento del pedido: CAM-1234567890ABCDEF/);
 assert.doesNotMatch(after.text,/pagar\.html/);
 const owner=buildMessage({kind:'owner_paid',snapshot:fixed,tracking_token:token},config);
 assert.deepEqual(owner.to,config.ownerRecipients);
 assert.match(owner.text,/admin\?pedido=CAM-1234567890ABCDEF#pedidos/);
 assert.doesNotMatch(owner.text,/#a{64}|Código de seguimiento del pedido/);
 const quote=buildMessage({kind:'customer_receipt',snapshot:{...order,shipping_fee:null},tracking_token:token},config);
 assert.doesNotMatch(quote.text,/Despacho:|Total acordado/);
 const legacy=buildMessage({kind:'customer_paid',snapshot:fixed,tracking_token:'invalid/token'},config);
 assert.match(legacy.text,/contacta a Camicat/);
 assert.doesNotMatch(legacy.text,/pedidos\.html/);
 const oldToken=buildMessage({kind:'customer_paid',snapshot:fixed,tracking_token:'ABCDEFGH12345678'},config);
 assert.doesNotMatch(oldToken.text,/pedidos\.html/);
});
test('proveedor caído conserva cola; reintento mantiene exactamente mensaje y clave; enviados no se repiten',async()=>{
 const {createMailer}=await source();let note={id:'mail-1',order_id:order.id,kind:'customer_receipt',snapshot:order,tracking_token:'a'.repeat(64),state:'pending'},sent=[];
 let providerOK=false;
 const db=async(table,query='',p={})=>{
  if(table==='rpc/camicat_claim_notifications'){if(note.state==='sent')return [];note.state='sending';note.lease_id='lease';return [{...note}];}
  if(table==='camicat_orders')return [];
  if(p.method==='PATCH'){Object.assign(note,p.body);return [{...note}];}
  return [{...note}];
 };
 const mailer=createMailer({db,rpc:async()=>{},key:'test-key',ownerRecipients:['owner@example.invalid'],from:'test@example.invalid',origin:'https://www.camicat.cl',fetchMail:async(_,p)=>{sent.push(p);return {ok:providerOK};}});
 assert.equal(await mailer.dispatch(order.id),'failed');assert.equal(note.state,'failed');
 providerOK=true;assert.equal(await mailer.dispatch(order.id),'sent');assert.equal(note.state,'sent');
 assert.equal(sent[0].body,sent[1].body);assert.equal(sent[0].headers['Idempotency-Key'],sent[1].headers['Idempotency-Key']);
 await mailer.dispatch(order.id);assert.equal(sent.length,2);
 const off=createMailer({db:async()=>{throw Error('must not claim');},rpc:async()=>{},origin:'https://www.camicat.cl'});
 assert.equal(await off.dispatch(order.id),'unconfigured');
});
test('outbox transaccional: permisos, eventos, leases, token y pagos reales',async()=>{
 const {PGlite}=require('@electric-sql/pglite');const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema extensions;
   create function extensions.digest(text,text) returns bytea language sql immutable as 'select decode(md5($1),''hex'')';
   create table public.camicat_orders(id uuid primary key,token_hash text,public_number text,customer_name text,customer_email text,items jsonb,status text,total int,next_step text,mail_status text);
   create table public.camicat_order_events(id uuid primary key default gen_random_uuid(),order_id uuid,status text,detail text default '');`);
  await db.exec(readFileSync('../supabase/migrations/20261120232737_camicat_order_notifications.sql','utf8'));
  const id=order.id,token='a'.repeat(64),hash=createHash('md5').update(token).digest('hex');
  await db.query('insert into camicat_orders values ($1,$2,$3,$4,$5,$6,$7,null,$8,$9)',[id,hash,'CAM-1234567890ABCDEF','Prueba','test@example.invalid','[]','recibido','','pending']);
  await db.query("insert into camicat_order_events(order_id,status) values ($1,'recibido')",[id]);
  assert.equal((await db.query('select kind from camicat_order_notifications')).rows[0].kind,'owner_request');
  await assert.rejects(db.query('select camicat_queue_receipt($1)',[{id,token:'wrong'}]),/camicat_order_missing/);
  await db.query('select camicat_queue_receipt($1)',[{id,token}]);await db.query('select camicat_queue_receipt($1)',[{id,token}]);
  assert.equal((await db.query('select count(*)::int as n from camicat_order_notifications')).rows[0].n,2);
  const first=(await db.query('select * from camicat_claim_notifications($1)',[{id}])).rows;assert.equal(first.length,2);
  assert.equal((await db.query('select * from camicat_claim_notifications($1)',[{id}])).rows.length,0);
  await db.exec("update camicat_order_notifications set state='failed',first_attempt_at=now()-interval '25 hours'");
  await db.query('select * from camicat_claim_notifications($1)',[{id}]);assert.equal((await db.query("select count(*)::int n from camicat_order_notifications where state='review'")).rows[0].n,2);
  await db.query("insert into camicat_order_events(order_id,status,detail) values ($1,'listo','Retirar mañana a las 17 h')",[id]);
  assert.equal((await db.query("select snapshot->>'next_step' as detail from camicat_order_notifications where kind='customer_update'")).rows[0].detail,'Retirar mañana a las 17 h');
  await db.query("insert into camicat_order_events(order_id,status) values ($1,'pago_confirmado')",[id]);
  assert.equal((await db.query("select count(*)::int n from camicat_order_notifications where kind like '%_paid'")).rows[0].n,0);
  await db.exec('create table camicat_payment_attempts(order_id uuid,state text,mode text)');
  await db.query("insert into camicat_payment_attempts values ($1,'paid','integration')",[id]);
  await db.query("insert into camicat_order_events(order_id,status) values ($1,'pago_confirmado')",[id]);
  assert.equal((await db.query("select count(*)::int n from camicat_order_notifications where kind like '%_paid'")).rows[0].n,0);
  await db.exec("update camicat_payment_attempts set mode='production'");
  await db.query("insert into camicat_order_events(order_id,status) values ($1,'pago_confirmado')",[id]);
  assert.equal((await db.query("select count(*)::int n from camicat_order_notifications where kind like '%_paid'")).rows[0].n,2);
  for(const role of ['anon','authenticated']) {await db.exec('set role '+role);await assert.rejects(db.query('select * from camicat_order_notifications'),/permission denied/);await assert.rejects(db.query('select * from camicat_claim_notifications($1)',[{id}]),/permission denied/);await db.exec('reset role');}
 }finally{await db.close();}
});

test('los dos correos de pago muestran código, variantes, precios, entrega y los enlaces acordes a su acceso',async()=>{
 const {buildMessage}=await source(),token='b'.repeat(64),config={origin:'https://www.camicat.cl',from:'Camicat <pedidos@example.invalid>',ownerRecipients:['owner@example.invalid']};
 const paid={...order,status:'confirmado',payment_status:'paid',customer_phone:'+56 9 1234 5678',shipping_address:{street:'Calle de prueba 101',apartment:'Dpto 2'},items:[{id:'item-1',name:'Aro tejido',groupName:'Flores',colorName:'Ámbar',quantity:2,price:9500}],estimate:19000,total:23000,shipping_fee:4000,next_step:'Despacho confirmado a Rancagua.'};
 const a=buildMessage({kind:'customer_paid',snapshot:paid,tracking_token:token},config);
 const b=buildMessage({kind:'owner_paid',snapshot:paid,tracking_token:token},config);
 for(const message of [a,b]){
  assert.match(message.text,/Pago confirmado · CAM-1234567890ABCDEF/);
  assert.match(message.text,/2 × Aro tejido \(Flores · Ámbar\) ·.*9\.500 c\/u ·.*19\.000 total/);
  assert.match(message.text,/Despacho:.*4\.000/);
  assert.match(message.text,/Total pagado:.*23\.000/);
  assert.match(message.text,/Dirección: Calle de prueba 101, Dpto 2/);
  assert.match(message.text,/Indicaciones de entrega: Despacho confirmado a Rancagua/);
 }
 assert.match(a.text,/pedidos\.html#b{64}/);
 assert.match(a.text,/#contacto/);
 assert.doesNotMatch(a.text,/\+56 9 1234 5678|cliente@example.invalid/);
 assert.match(b.text,/Contacto: cliente@example.invalid/);
 assert.match(b.text,/Teléfono: \+56 9 1234 5678/);
 assert.match(b.text,/Código del pedido: CAM-1234567890ABCDEF/);
 assert.match(b.text,/admin\?pedido=CAM-1234567890ABCDEF#pedidos/);
 assert.doesNotMatch(b.text,/#b{64}/);
 const delivery=buildMessage({kind:'customer_update',snapshot:{...paid,status:'enviado',tracking:'CARRIER-123',next_step:'En camino con transportista.'},tracking_token:token},config);
 assert.match(delivery.text,/Despachado|Seguimiento del transporte: CARRIER-123/);
 assert.match(delivery.text,/Seguimiento del transporte: CARRIER-123/);
 assert.match(delivery.text,/En camino con transportista/);
 assert.match(delivery.text,/pedidos\.html#b{64}/);
 const pickup=buildMessage({kind:'customer_update',snapshot:{...paid,status:'listo',delivery:'retiro',tracking:'CARRIER-123',next_step:'Retirar mañana en Requínoa.'},tracking_token:token},config);
 assert.match(pickup.text,/Listo para retirar/);
 assert.match(pickup.text,/Retirar mañana en Requínoa/);
 assert.doesNotMatch(pickup.text,/CARRIER-123|Calle de prueba/);
});

test('si faltan dueños o vence la toma del aviso, no se pierde el correo cliente ni se envía un payload sin congelar',async()=>{
 const {createMailer}=await source();
 const notes=[{id:'cliente',kind:'customer_paid',snapshot:order,tracking_token:'a'.repeat(64),lease_id:'l1'},{id:'dueño',kind:'owner_paid',snapshot:order,lease_id:'l2'}];
 const requests=[],clears=[];
 let leaseLost=true;
 const db=async(table,query,p)=>{
  if(table==='rpc/camicat_claim_notifications')return notes;
  if(table==='camicat_orders')return [];
  if(p?.method==='PATCH'&&p.body.message){assert.equal(p.prefer,'return=representation');return leaseLost?[]:[p.body];}
  if(p?.method==='PATCH'){clears.push([query,p.body.state]);return [p.body];}
  return [];
 };
 const mailer=createMailer({db,rpc:async()=>{},origin:'https://www.camicat.cl',from:'orders@example.invalid',key:'fake',getOwnerRecipients:async()=>{throw Error('staff list unavailable');},fetchMail:async(_,p)=>{requests.push(JSON.parse(p.body));return {ok:true};}});
 await mailer.dispatch(order.id);assert.equal(requests.length,0);
 assert.ok(!clears.some(([query])=>query.includes('cliente')));
 leaseLost=false;
 await mailer.dispatch(order.id);
 assert.equal(requests.length,1);assert.deepEqual(requests[0].to,[order.customer_email]);
 assert.ok(clears.some(([q,s])=>q.includes('dueño')&&s==='failed'));
});

test('guardar un pedido fija el modelo y color del SKU desde catálogo, sin editar pedidos anteriores',async()=>{
 const {PGlite}=require('@electric-sql/pglite');const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create table public.camicat_public_catalog(id text,products jsonb);create table public.camicat_orders(kind text,items jsonb);`);
  await db.query('insert into camicat_public_catalog values ($1,$2)', ['main',JSON.stringify([{id:'verde',name:'Aro tejido',groupName:'Flores',colorName:'Verde'},{id:'azul',name:'Aro tejido',groupName:'Flores',colorName:'Azul'}])]);
  const items=[{id:'azul',name:'Aro tejido',quantity:2,price:9500,colorName:'NO CONFIAR'},{id:'verde',name:'Aro tejido',quantity:1,price:9000}];
  await db.query('insert into camicat_orders values ($1,$2)', ['catalogo',JSON.stringify(items)]);
  await db.exec(readFileSync('../supabase/migrations/20261202205140_camicat_order_variant_snapshot.sql','utf8'));
  const newOrder=(await db.query('insert into camicat_orders values ($1,$2) returning items', ['catalogo',JSON.stringify(items)])).rows[0].items;
  assert.deepEqual(newOrder.map(x=>[x.id,x.groupName,x.colorName,x.quantity,x.price]),[['azul','Flores','Azul',2,9500],['verde','Flores','Verde',1,9000]]);
  await db.query('update camicat_public_catalog set products=$1',['[]']);
  assert.equal((await db.query("select count(*) n from camicat_orders where items->0->>'colorName'='Azul'")).rows[0].n,1);
  assert.equal((await db.query("select count(*) n from camicat_orders where items->0->>'colorName'='NO CONFIAR'")).rows[0].n,1);
 }finally{await db.close();}
});

test('el enlace del dueño abre solo el pedido elegido después de autorizar el panel',async()=>{
 const {JSDOM}=require('jsdom');
 const target={...order,status:'confirmado',payment_status:'paid',created_at:'2026-12-02T21:00:00Z'};
 const recent={...target,id:'otro',public_number:'CAM-1234567890AAAAAA',status:'recibido'};
 const dom=new JSDOM(readFileSync('src/index.html','utf8'),{url:'https://www.camicat.cl/admin?pedido='+target.public_number+'#pedidos',runScripts:'outside-only'});
 const w=dom.window,d=w.document;
 try{
  const calls=[];
  w.eval(readFileSync('../public/orders-common.js','utf8'));
  w.CamicatOrders.request=async(action,p,token)=>{calls.push([action,p,token]);return {orders:[recent,target],notifications:[],needsResponse:1,mailConfigured:true,actor:{audit:false}};};
  w.eval(readFileSync('src/orders.js','utf8').replace('export function createOrders','window.createOrders=function'));
  const control=w.createOrders({auth:{getSession:async()=>({data:{session:{access_token:'synthetic-staff-session'}}})}});
  assert.equal(calls.length,0);
  control.connect({id:'staff'});await new Promise(setImmediate);
  assert.equal(calls[0][0],'staff-list');assert.equal(calls[0][1].orderCode,target.public_number);assert.equal(calls[0][2],'synthetic-staff-session');
  const cards=[...d.querySelectorAll('#staffOrdersList>details')];
  assert.match(cards[0].querySelector('summary').textContent,RegExp(target.public_number));assert.equal(cards[0].open,true);
  assert.equal(cards[1].open,false);
  d.querySelector('[data-order-filter="pending"]').click();
  const pending=[...d.querySelectorAll('#staffOrdersList>details')];
  assert.equal(pending.length,1);assert.match(pending[0].textContent,RegExp(recent.public_number));
  control.connect(null);
  assert.equal(d.querySelector('#staffOrdersList').children.length,0);
 }finally{w.close();}
});

test('el backend solo busca códigos exactos fuera de los recientes para un miembro autorizado',async()=>{
 const {runInNewContext}=require('node:vm');let handler,lookups=0;
 const code=readFileSync('../supabase/functions/camicat-orders/index.js','utf8').replace(/^import[^\n]+\n/,'');
 runInNewContext(code,{Deno:{env:{get:k=>k==='SUPABASE_URL'?'https://test.example.invalid':'test'},serve:f=>{handler=f;}},atob,createMailerLoader:({create})=>async()=>create({}),createMailer:()=>({configured:false,summary:async()=>[]}),Response,TextDecoder,TextEncoder,AbortSignal,
  fetch:async path=>{let rows=[];if(path.includes('/auth/v1/user'))rows={id:order.id,email:'staff@example.invalid',email_confirmed_at:'2026-01-01'};else if(path.includes('camicat_admin_members'))rows=[{panel_label:'QA'}];else if(path.includes('camicat_order_staff_policy'))rows=[{can_read_audit:false}];else if(path.includes('public_number=eq.')){lookups++;rows=[order];}return new Response(JSON.stringify(rows),{status:200});}});
 const request=(orderCode,authorized=true)=>new Request('https://test.example.invalid',{method:'POST',headers:{Origin:'https://www.camicat.cl',...(authorized?{Authorization:'Bearer '+'a'.repeat(50)}:{})},body:JSON.stringify({action:'staff-list',orderCode})});
 assert.equal((await handler(request(order.public_number,false))).status,401);
 assert.equal((await handler(request('CAM-123&other=1'))).status,400);
 assert.equal(lookups,0);
 const result=await handler(request(order.public_number));
 assert.equal(result.status,200);
 const body=await result.json();assert.equal(body.orders[0].public_number,order.public_number);assert.equal(lookups,1);
});
