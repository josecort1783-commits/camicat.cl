const test=require('node:test');
const assert=require('node:assert/strict');
const views=import('../server/payment-receipt.mjs');
const key='f'.repeat(64),reference='CV'+'a'.repeat(20);
const url='https://www.camicat.cl/api/validation-receipt';
test('receipt access is signed, expires, stays private and removes provider tokens from the destination',async()=>{
 const {redirectToReceipt,receiptReference}=await views,now=Date.now();
 const response=redirectToReceipt(reference,key,now);
 assert.equal(response.status,303);
 assert.equal(response.headers.get('location'),'/api/validation-receipt');
 const cookie=response.headers.get('set-cookie');
 for(const flag of ['Secure','HttpOnly','SameSite=Lax','Path=/api/validation-receipt'])assert.ok(cookie.includes(flag));
 const request=value=>new Request(url,{headers:{cookie:value}});
 const value=cookie.split(';')[0];
 assert.equal(receiptReference(request(value),key,now),reference);
 assert.equal(receiptReference(request(value),'e'.repeat(64),now),null);
 assert.equal(receiptReference(request(value),key,now+86400000),null);
 assert.equal(receiptReference(request(value+'x'),key,now),null);
 assert.equal(receiptReference(request(value+'; '+value),key,now),null);
 assert.equal(response.headers.get('referrer-policy'),'no-referrer');
});
test('approved receipt uses confirmed details and escapes values',async()=>{
 const {paymentReceipt}=await views;
 const response=paymentReceipt({state:'paid',buy_order:reference,approval_code:'<script>evil()</script>',created_at:'2026-12-02T01:09:46Z'});
 const html=await response.text();
 assert.match(html,/Gracias por tu confianza/);
 assert.match(html,/Juany y Gabriel/);
 assert.match(html,/Monto pagado/);
 assert.match(html,/\$50/);
 assert.match(html,/&lt;script&gt;/);
 assert.ok(!html.includes('<script>evil()'));
 assert.match(html,/Guardar comprobante/);
 assert.match(html,/Consulta|consultar|revisar/);
 assert.match(html,/payment-receipt.css/);
 assert.equal(response.headers.get('cache-control'),'private, no-store');
});
test('pending and failed receipts communicate the state without displaying approval actions',async()=>{
 const {paymentReceipt}=await views;
 for(const state of ['open','failed','missing']) {
  const html=await paymentReceipt({buy_order:reference},state).text();
  assert.ok(!html.includes('Monto pagado'));
  assert.ok(!html.includes('id="printPaymentReceipt"'));
  assert.ok(!html.includes('Pago confirmado'));
  assert.match(html,/Volver al panel/);
 }
});
