import {createHmac,timingSafeEqual} from 'node:crypto';

const cookieName='camicat_validation_receipt';
const duration=86400;
const referencePattern=/^CV[a-f0-9]{20}$/;
const headers={
  'Cache-Control':'private, no-store',
  'Referrer-Policy':'no-referrer',
  'X-Robots-Tag':'noindex, nofollow',
  'Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
};
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function signature(value,key) {
  if(!/^[a-f0-9]{64}$/i.test(key||'')) throw Error('Receipt configuration missing');
  return createHmac('sha256',Buffer.from(key,'hex')).update('CamiCatReceipt|'+value).digest('base64url');
}
export function redirectToReceipt(reference,key,now=Date.now()) {
  if(!referencePattern.test(reference)) throw Error('Invalid reference');
  const payload=reference+'.'+(Math.floor(now/1000)+duration);
  const cookie=cookieName+'='+payload+'.'+signature(payload,key)+'; Max-Age='+duration+'; Path=/api/validation-receipt; Secure; HttpOnly; SameSite=Lax';
  return new Response(null,{status:303,headers:{...headers,Location:'/api/validation-receipt','Set-Cookie':cookie}});
}
export function receiptReference(request,key,now=Date.now()) {
  const matches=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(cookieName+'='));
  if(matches.length!==1) return null;
  const parts=matches[0].slice(cookieName.length+1).split('.');
  if(parts.length!==3||!referencePattern.test(parts[0])||!/^\d{10}$/.test(parts[1])||!/^[\w-]{43}$/.test(parts[2])) return null;
  const expiry=Number(parts[1]),seconds=Math.floor(now/1000);
  if(expiry<=seconds||expiry>seconds+duration) return null;
  const expected=Buffer.from(signature(parts[0]+'.'+parts[1],key),'base64url');
  const actual=Buffer.from(parts[2],'base64url');
  return actual.length===expected.length&&timingSafeEqual(actual,expected)?parts[0]:null;
}
export function paymentReceipt(order={},state=order.state,status=200) {
  const hasOrder=referencePattern.test(order.buy_order||'');
  const paid=state==='paid',failed=state==='failed',missing=state==='missing';
  const title=paid?'Gracias por tu confianza.':failed?'Podemos intentarlo otra vez.':missing?'Tu comprobante, en CamiCat.':'Estamos revisando tu pago.';
  const label=paid?'Pago confirmado':failed?'Intento finalizado':missing?'Acceso al comprobante':'Confirmación pendiente';
  const description=paid
    ?'Tu pago de validación de $50 quedó registrado. Juany y Gabriel agradecen que seas parte de CamiCat.'
    :failed?'Vuelve al panel para revisar el estado y abrir un formulario nuevo de Webpay.'
    :missing?'Entra al panel con tu cuenta y abre el comprobante de tu pago.'
    :'Gracias por tu paciencia. Revisa el estado del pago en el panel antes de iniciar otro intento.';
  const money=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'}).format(50);
  const date=order.created_at&&!Number.isNaN(Date.parse(order.created_at))
    ?new Intl.DateTimeFormat('es-CL',{dateStyle:'long',timeZone:'America/Santiago'}).format(new Date(order.created_at)):'';
  const fields=[
    ['Comercio','CamiCat'],
    ['Concepto','Validación de Webpay'],
    ...(order.buy_order?[['Número de operación',order.buy_order]]:[]),
    ...(date?[['Fecha de inicio',date]]:[]),
    ...(paid&&order.approval_code?[['Autorización',order.approval_code]]:[])
  ].map(([name,value])=>'<div><dt>'+escape(name)+'</dt><dd'+(name==='Número de operación'?' data-reference':'')+'>'+escape(value)+'</dd></div>').join('');
  const next=paid
    ?'<h2>¿Qué pasa ahora?</h2><ul class="receipt-steps"><li><strong>Guarda tu comprobante</strong><span>Conserva el número de operación para cualquier consulta.</span></li><li><strong>CamiCat recibe el abono</strong><span>Transbank lo deposita en la cuenta registrada del comercio según sus plazos y condiciones. Juany puede revisar el detalle en su portal de Transbank.</span></li></ul>'
    :'<h2>El siguiente paso</h2><p>'+escape(missing?'Desde el panel puedes consultar el estado y recuperar el comprobante.':'Consulta el estado en el panel. CamiCat conservará la referencia de este intento para revisarlo contigo.')+'</p>';
  return new Response(`<!doctype html>
<html lang="es-CL"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#e5eadf"><title>${escape(label)} · CamiCat</title><link rel="icon" href="/assets/camicat-mark.svg"><link rel="stylesheet" href="/receipt-type.css"><link rel="stylesheet" href="/payment-receipt.css"><script src="/payment-receipt.js" defer></script></head>
<body><div class="receipt-shell"><header class="receipt-top"><a href="/" aria-label="CamiCat, inicio"><img src="/assets/camicat-firma-v1.svg" width="148" alt="CamiCat" height="61"></a><a href="/#coleccion">Ver las joyas</a></header>
<main data-state="${escape(state||'pending')}" class="${hasOrder?'payment-receipt':'payment-receipt receipt-empty'}"><section class="receipt-intro"><div class="receipt-state"><span class="state-mark" aria-hidden="true"></span>${escape(label)}</div><h1>${escape(title)}</h1><p>${escape(description)}</p><p class="receipt-signature">Juany y Gabriel · Hecho a mano en Requínoa</p></section>
${hasOrder?`<section class="receipt-card" aria-labelledby="paymentDetailsTitle"><div class="receipt-amount"><h2 id="paymentDetailsTitle">${paid?'Monto pagado':'Monto del intento'}</h2><p>${money}<small>CLP</small></p></div><dl>${fields}</dl><p class="receipt-kind">Pago de validación del servicio Webpay.</p>
${paid?'<div class="receipt-tools"><button type="button" id="copyPaymentReference">Copiar número</button><button type="button" id="printPaymentReceipt">Guardar comprobante</button></div><p id="receiptActionStatus" role="status" aria-live="polite"></p>':''}</section>`:''}
<section class="receipt-next">${next}<div class="receipt-links"><a class="receipt-primary" href="/admin#webpayTests">Volver al panel</a><a class="receipt-secondary" href="/#coleccion">Seguir viendo las joyas</a></div></section></main>
<footer class="receipt-footer"><p>Joyas hechas a mano, desde Requínoa.</p><span>CamiCat Accesorios</span></footer></div></body></html>`,{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}
