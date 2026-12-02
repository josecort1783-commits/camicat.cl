'use strict';
(()=>{
 const status=document.getElementById('receiptActionStatus');
 const copy=document.getElementById('copyPaymentReference');
 if(copy)copy.onclick=async()=>{
  const reference=document.querySelector('[data-reference]')?.textContent;
  if(!reference)return;
  try{await navigator.clipboard.writeText(reference);status.textContent='Número de operación copiado.';}
  catch{status.textContent='Selecciona el número de operación del comprobante para copiarlo.';}
 };
 const print=document.getElementById('printPaymentReceipt');
 if(print)print.onclick=()=>{status.textContent='Se abrirán las opciones para guardar o imprimir tu comprobante.';window.print();};
})();
