const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const later = () => new Promise(resolve => setTimeout(resolve, 5));
function page(open = true) {
  const dom = new JSDOM('<body data-staff-panel="'+(open?'open':'locked')+'"><section id="webpayTests"><p id="webpayLastOrder">Último intento: CT'+'a'.repeat(20)+'</p></section></body>', {url:'https://www.camicat.cl/admin',runScripts:'outside-only'});
  dom.window.eval(readFileSync('src/webpay-token-receipts.js','utf8'));
  return dom;
}
function submitForm(w, action = 'https://webpay3gint.transbank.cl/webpayserver/initTransaction') {
  const form = w.document.createElement('form');
  form.method = 'POST';form.action = action;
  const token = w.document.createElement('input');token.name='token_ws';token.type='hidden';token.value='a'.repeat(64);
  form.append(token);w.document.body.append(form);form.remove();
}
test('saves a removed sandbox form and restores its token after returning', async () => {
  const d = page();const w=d.window;
  try {submitForm(w);await later();assert.match(w.sessionStorage.getItem('camicat.webpay.validation-tokens'), /a{64}/);assert.match(w.document.getElementById('webpayTokenReceipts').textContent,/a{64}/);} finally {w.close();}
});
test('ignores production forms and locked sessions', async () => {
  for (const [open,action] of [[true,'https://webpay3g.transbank.cl/webpayserver/initTransaction'],[false,'https://webpay3gint.transbank.cl/webpayserver/initTransaction']]) {
    const d=page(open);try {submitForm(d.window,action);await later();assert.equal(d.window.sessionStorage.length,0);}finally{d.window.close();}
  }
});
test('clears saved tokens on logout', async () => {
  const d=page();try{submitForm(d.window);await later();d.window.document.body.dataset.staffPanel='locked';await later();assert.equal(d.window.sessionStorage.length,0);assert.equal(d.window.document.getElementById('webpayTokenReceipts').hidden,true);}finally{d.window.close();}
});
