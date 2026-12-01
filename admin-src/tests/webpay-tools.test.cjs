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
