const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{JSDOM}=require('jsdom');
const file=name=>readFileSync('public/'+name,'utf8');
const tick=()=>new Promise(setImmediate);
const secret='a'.repeat(64);
test('encargo saves a request before payment, not a tracking record or bank payment',async()=>{
 const dom=new JSDOM(file('index.html'),{url:'https://www.camicat.cl/',runScripts:'outside-only'});
 const w=dom.window,$=id=>w.document.getElementById(id);const calls=[];
 try{
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.CamicatOrders={token:()=>secret,request:async(action,data)=>{
   calls.push([action,data.kind]);return {order:{status:'recibido',payment_status:'unpaid',public_number:'CAM-DEMO'},emailStatus:'pending'};
  }};
  w.eval(file('orders-store.js'));
  assert.equal($('requestCustomOrder').textContent.trim(),'Guardar mi solicitud');
  $('customQuoteText').textContent='Aros de alambre de prueba';
  $('requestCustomOrder').click();
  $('requestReceiptName').value='Persona de prueba';
  $('requestReceiptEmail').value='prueba@example.invalid';$('receiptConsent').checked=true;
  $('requestReceiptForm').dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();
  assert.deepEqual(calls,[['create','personalizada']]);
  assert.equal($('requestReceiptTitle').textContent,'Recibimos tu solicitud');
  assert.match($('receiptNextStep').textContent,/Todavía no tienes que pagar/);
  assert.equal($('receiptLink').textContent,'Ver mi solicitud');
  assert.equal($('receiptLink').getAttribute('href'),'/pagar.html#'+secret);
  assert.doesNotMatch($('receiptLink').textContent,/pago|seguimiento/);
 }finally{dom.window.close();}
});
test('private order page distinguishes pending quote, bank verification and ready payment',async()=>{
 const dom=new JSDOM(file('pagar.html'),{url:'https://www.camicat.cl/pagar.html#'+secret,runScripts:'outside-only'});
 const w=dom.window,$=id=>w.document.getElementById(id);
 const data={order:{public_number:'CAM-DEMO',kind:'personalizada',status:'recibido',items:[],total:null,payment_status:'unpaid'},payment:null,canPay:false};
 try{
  w.AbortSignal=AbortSignal;w.fetch=async()=>({ok:true,json:async()=>data});
  w.eval(file('orders-common.js'));w.eval(file('customer-payment.js'));await tick();
  assert.equal($('paymentActionTitle').textContent,'Todavía no tienes que pagar.');
  assert.equal($('paymentTrack').hidden,true);assert.equal($('paymentForm').hidden,true);
  data.order.status='confirmado';data.payment={state:'verifying'};
  $('paymentRefresh').click();await tick();
  assert.match($('paymentStateLabel').textContent,/Sin confirmación del banco/);
  assert.equal($('paymentForm').hidden,true);assert.equal($('paymentTrack').hidden,true);
  data.canPay=true;data.payment=null;data.order.total=12000;
  $('paymentRefresh').click();await tick();
  assert.match($('paymentPay').textContent,/Pagar.*12.000.*Webpay/);
  assert.equal($('paymentForm').hidden,false);assert.equal($('paymentTrack').hidden,true);
 }finally{dom.window.close();}
});
