const test=require('node:test'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const modulePromise=import('../src/webpay-tests.js');
test('sandbox controls remain locked without a session and reject production destinations',async()=>{
 const {createWebpayTestTools}=await modulePromise;
 const dom=new JSDOM('<p id="webpayTestStatus"></p><button id="webpayTestCheck" disabled></button><button id="webpayTestStart" disabled></button>',{url:'https://www.camicat.cl/admin'});
 const previous={document:global.document,fetch:global.fetch};global.document=dom.window.document;
 try{
  const tools=createWebpayTestTools({auth:{getSession:async()=>({data:{session:{access_token:'test-session'}}})}}),$=id=>document.getElementById(id);
  let calls=0,submitted=0;dom.window.HTMLFormElement.prototype.submit=()=>submitted++;
  global.fetch=async(url,options)=>{calls++;return Response.json(options.method==='GET'?{enabled:true,mode:'integration',amount:1000}:{mode:'integration',amount:1000,token:'a'.repeat(64),url:'https://webpay3g.transbank.cl/webpayserver/initTransaction'});};
  tools.connect(null);assert.equal($('webpayTestCheck').disabled,true);assert.equal($('webpayTestStart').disabled,true);assert.equal(calls,0);
  tools.connect({id:'staff'});assert.equal($('webpayTestCheck').disabled,false);assert.equal($('webpayTestStart').disabled,true);
  await $('webpayTestCheck').onclick();assert.equal($('webpayTestStart').disabled,false);
  await $('webpayTestStart').onclick();assert.equal(submitted,0);assert.match($('webpayTestStatus').textContent,/no corresponde al ambiente de pruebas/);
  tools.connect(null);assert.equal($('webpayTestStart').disabled,true);
 }finally{Object.assign(global,previous);dom.window.close();}
});
test('signing out while a test is being prepared prevents redirect',async()=>{
 const {createWebpayTestTools}=await modulePromise;
 const dom=new JSDOM('<p id="webpayTestStatus"></p><button id="webpayTestCheck"></button><button id="webpayTestStart"></button>',{url:'https://www.camicat.cl/admin'});
 const previous={document:global.document,fetch:global.fetch};global.document=dom.window.document;
 try{
  const tools=createWebpayTestTools({auth:{getSession:async()=>({data:{session:{access_token:'test-session'}}})}}),$=id=>document.getElementById(id);let release,submitted=0;
  dom.window.HTMLFormElement.prototype.submit=()=>submitted++;
  global.fetch=async(url,options)=>options.method==='GET'?Response.json({enabled:true,mode:'integration',amount:1000}):new Promise(resolve=>release=()=>resolve(Response.json({mode:'integration',amount:1000,token:'a'.repeat(64),url:'https://webpay3gint.transbank.cl/webpayserver/initTransaction'})));
  tools.connect({id:'staff'});await $('webpayTestCheck').onclick();const pending=$('webpayTestStart').onclick();await new Promise(resolve=>setImmediate(resolve));tools.connect(null);release();await pending;
  assert.equal(submitted,0);assert.equal($('webpayTestStart').disabled,true);assert.match($('webpayTestStatus').textContent,/Inicia sesión/);
 }finally{Object.assign(global,previous);dom.window.close();}
});
test('un segundo toque o volver atrás no crea otra orden; salir elimina la referencia',async()=>{
 const {createWebpayTestTools}=await modulePromise;
 const dom=new JSDOM('<p id="webpayTestStatus"></p><p id="webpayLastOrder" hidden></p><button id="webpayTestStart"></button><button id="webpayTestCheck"></button>',{url:'https://www.camicat.cl/admin'});
 const previous={document:global.document,fetch:global.fetch};global.document=dom.window.document;
 try{
  const ui=createWebpayTestTools({auth:{getSession:async()=>({data:{session:{access_token:'test'}}})}}),get=id=>document.getElementById(id);
  const order='CT'+'a'.repeat(20);let creates=0,submits=0;
  global.fetch=async(u,{method})=>{if(method==='GET')return Response.json({enabled:true,mode:'integration',amount:1000});creates++;return Response.json({mode:'integration',amount:1000,buyOrder:order,token:'b'.repeat(64),url:'https://webpay3gint.transbank.cl/webpayserver/initTransaction'});};
  dom.window.HTMLFormElement.prototype.submit=function(){submits++;assert.equal(this.method,'post');assert.equal(this.querySelector('[name=token_ws]').value,'b'.repeat(64));};
  ui.connect({id:'staff1'});await get('webpayTestCheck').onclick();
  await Promise.all([get('webpayTestStart').onclick(),get('webpayTestStart').onclick()]);await get('webpayTestStart').onclick();
  assert.equal(creates,1);assert.equal(submits,1);assert.equal(get('webpayTestStart').disabled,true);
  dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pageshow',{persisted:true}));
  assert.equal(creates,1);assert.equal(get('webpayTestStart').disabled,true);assert.match(get('webpayLastOrder').textContent,new RegExp(order));
  assert.equal(dom.window.sessionStorage.length,1);assert.equal(dom.window.sessionStorage.getItem(dom.window.sessionStorage.key(0)),order);
  ui.connect(null);assert.equal(get('webpayLastOrder').hidden,true);assert.equal(dom.window.sessionStorage.length,0);
 }finally{Object.assign(global,previous);dom.window.close();}
});

test('production validation reports progress, prevents simultaneous clicks and allows retry after failure', async () => {
 const {createWebpayTestTools} = await modulePromise;
 const dom = new JSDOM('<p id="webpayTestStatus"></p><button id="webpayTestCheck"></button><button id="webpayTestStart"></button><button id="validationPay"></button><p id="validationMessage"></p>', {url:'https://www.camicat.cl/admin'});
 const previous = {document:global.document,fetch:global.fetch};
 global.document = dom.window.document;
 try {
  const ui = createWebpayTestTools({auth:{getSession:async()=>({data:{session:{access_token:'test-session'}}})}});
  const button = document.getElementById('validationPay');
  const message = document.getElementById('validationMessage');
  let release, calls = 0, submitted = 0;
  global.fetch = async (url, options) => {
   assert.equal(url,'/api/validation-pay');
   assert.equal(options.cache,'no-store');
   assert.ok(options.signal);
   calls++;
   return new Promise(resolve => {release=()=>resolve(Response.json({message:'Vuelve a intentarlo.'},{status:503}));});
  };
  dom.window.HTMLFormElement.prototype.submit = function() {
   submitted++;
   assert.equal(this.action,'https://webpay3g.transbank.cl/webpayserver/initTransaction');
   assert.equal(this.querySelector('[name=token_ws]').value,'a'.repeat(64));
  };
  ui.connect({id:'staff'});
  const pending=button.onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(message.textContent,/Preparando el pago/);
  assert.equal(button.disabled,true);
  await button.onclick();
  assert.equal(calls,1);
  release();
  await pending;
  assert.equal(button.disabled,false);
  assert.match(message.textContent,/Vuelve a intentarlo/);
  global.fetch=async()=>Response.json({url:'https://webpay3g.transbank.cl/webpayserver/initTransaction',token:'a'.repeat(64)});
  await button.onclick();
  assert.equal(submitted,1);
  assert.equal(button.disabled,true);
  const form=document.querySelector('form[action="https://webpay3g.transbank.cl/webpayserver/initTransaction"]');
  assert.ok(form?.isConnected);
  assert.equal(form.target,'_self');
  await button.onclick();
  assert.equal(submitted,1);
  dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pageshow',{persisted:true}));
  assert.equal(button.disabled,false);
  assert.equal(form.isConnected,false);
 } finally {
  Object.assign(global,previous);
  dom.window.close();
 }
});

test('failed bank attempt requires an explicit restart and sends the previous reference once', async () => {
 const {createWebpayTestTools}=await modulePromise;
 const dom=new JSDOM('<p id="webpayTestStatus"></p><button id="webpayTestCheck"></button><button id="webpayTestStart"></button><button id="validationPay"></button><p id="validationMessage"></p>',{url:'https://www.camicat.cl/admin'});
 const previous={document:global.document,fetch:global.fetch};
 global.document=dom.window.document;
 try {
  const ui=createWebpayTestTools({auth:{getSession:async()=>({data:{session:{access_token:'test'}}})}});
  const button=document.getElementById('validationPay'),ref='CV'+'c'.repeat(20),requests=[];
  let submitted=0;
  dom.window.HTMLFormElement.prototype.submit=()=>submitted++;
  global.fetch=async(url,options)=>{
   requests.push(JSON.parse(options.body));
   return requests.length===1
    ?Response.json({code:'restart_available',order:ref,message:'Puedes iniciar un nuevo intento.'},{status:409})
    :Response.json({url:'https://webpay3g.transbank.cl/webpayserver/initTransaction',token:'a'.repeat(64)});
  };
  ui.connect({id:'staff'});
  await button.onclick();
  assert.equal(submitted,0);
  assert.equal(button.disabled,false);
  assert.match(button.textContent,/Iniciar nuevo intento/);
  await button.onclick();
  assert.equal(submitted,1);
  assert.deepEqual(requests,[{},{restart:ref}]);
  assert.equal(button.disabled,true);
 } finally {Object.assign(global,previous);dom.window.close();}
});

test('paid validation is read on entry and the panel offers its receipt while preventing another charge',async()=>{
 const {createWebpayTestTools}=await modulePromise;
 const dom=new JSDOM('<p id="webpayTestStatus"></p><button id="webpayTestCheck"></button><button id="webpayTestStart"></button><button id="validationPay"></button><button id="validationRefresh"></button><a id="validationReceiptLink" href="/api/validation-receipt" hidden></a><div id="validationSummary" hidden><span id="validationReference"></span><span id="validationApproval"></span></div><p id="validationMessage"></p>',{url:'https://www.camicat.cl/admin'});
 const previous={document:global.document,fetch:global.fetch};
 global.document=dom.window.document;
 try {
  let calls=0;
  global.fetch=async(url,options)=>{
   assert.equal(url,'/api/validation-pay');
   assert.equal(options.method,undefined);
   calls++;
   return Response.json({state:'paid',reference:'CV'+'c'.repeat(20),approval:'1234',receiptUrl:'/api/validation-receipt'});
  };
  const ui=createWebpayTestTools({auth:{getSession:async()=>({data:{session:{access_token:'test'}}})}});
  ui.connect({id:'staff'});
  await new Promise(resolve=>setImmediate(resolve));
  const get=id=>document.getElementById(id);
  assert.equal(get('validationPay').disabled,true);
  assert.match(get('validationPay').textContent,/confirmado/);
  assert.equal(get('validationReceiptLink').hidden,false);
  assert.equal(get('validationSummary').hidden,false);
  assert.equal(get('validationApproval').textContent,'1234');
  await get('validationPay').onclick();
  assert.equal(calls,1);
  ui.connect(null);
  assert.equal(get('validationSummary').hidden,true);
  assert.equal(get('validationReceiptLink').hidden,true);
 } finally {Object.assign(global,previous);dom.window.close();}
});
