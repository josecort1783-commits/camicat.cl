'use strict';
// Show the last valid public catalogue while reconnecting. Only the live
// catalogue can remove items or adjust quantities saved in the cart.
(()=>{
 const snapshotKey=KEY+'-catalog-snapshot-v1', maxAge=12*60*60*1000;
 const connection=$('#catalogConnectionNote'),status=$('#catalogConnectionStatus'),retry=$('#catalogRetry');
 function showConnectionProblem(failed){
  if(!connection||!status||!retry)return;
  connection.hidden=!failed;
  retry.disabled=false;
  if(failed){
   status.textContent='Mostramos una copia del catálogo. Confirma disponibilidad con el taller.';
   if(document.documentElement.dataset.catalogSource!=='supabase')document.documentElement.dataset.catalogSource='snapshot';
   window.dispatchEvent(new Event('camicat:catalog-offline'));
  }
 }
 let inFlight=null,lastAttempt=0,loadedRevision=null,reconnectPending=false;
 function validRow(row){
  const items=row?.products;
  return Number.isSafeInteger(row?.revision)&&row.revision>=0&&Array.isArray(items)&&items.length<=300&&
   items.every(p=>validProduct(p)&&(p.stock===null||Number.isInteger(p.stock)&&p.stock>=0&&p.stock<=99999)&&p.visible===true)&&
   new Set(items.map(p=>p.id)).size===items.length;
 }
 function display(row,live){
  const previous=live?JSON.stringify(cart):null,wasLive=document.documentElement.dataset.catalogSource==='supabase';
  const dialog=$('#productDialog'),detailId=live&&dialog.open?$('#productDetail').dataset.productId:null;
  const family=(items,id)=>{
   const item=items.find(p=>p.id===id),key=item&&variantKey(item);
   return !item?[]:key?items.filter(p=>variantKey(p)===key):[item];
  };
  const oldDetail=detailId?JSON.stringify(family(products,detailId)):null;
  const nextProducts=row.products.map(p=>({...p,available:p.available&&(p.stock===null||p.stock>0)}));
  const catalogueChanged=JSON.stringify(products)!==JSON.stringify(nextProducts);
  products=nextProducts;
  if(live){
   const byId=new Map(products.map(p=>[p.id,p]));
   for(const id of Object.keys(cart)){
    const p=byId.get(id);
    if(!p)delete cart[id];
    else if(quantityLimit(p)>0)cart[id]=Math.min(cart[id],quantityLimit(p));
   }
   if(previous!==JSON.stringify(cart))write('-cart',cart);
  }
  document.documentElement.dataset.catalogSource=live?'supabase':'snapshot';
  if(catalogueChanged){
   renderProducts();renderHighlights();
   if(typeof syncAtelierCatalog==='function')syncAtelierCatalog();
   if(typeof renderSeasonalEdit==='function')renderSeasonalEdit();
  }else window.dispatchEvent(new Event('camicat:catalog-render'));
  if(catalogueChanged||(live&&previous!==JSON.stringify(cart)))renderCart();
  if(detailId&&dialog.open){
   const current=family(products,detailId);
   if(!current.length){dialog.close();toast('Esta pieza ya no está en el catálogo.');}
   else if(oldDetail!==JSON.stringify(current)){detailFamily='';showProduct(detailId);}
   else if(!wasLive)showProduct(detailId);
  }
  if(live&&previous!==JSON.stringify(cart))$('#cartLiveStatus').textContent='Actualizamos tu selección según la disponibilidad del catálogo.';
 }
 function cached(){
  try{
   const value=JSON.parse(localStorage.getItem(snapshotKey)||'null'),age=Date.now()-value?.savedAt;
   return Number.isFinite(age)&&age>=0&&age<maxAge&&validRow(value.row)?value.row:null;
  }catch{return null;}
 }
 const initial=cached();
 if(initial)display(initial,false);
 function refresh(force=false){
  if(inFlight){if(force)reconnectPending=true;return inFlight;}
  if(!force&&Date.now()-lastAttempt<30000)return Promise.resolve();
  lastAttempt=Date.now();
  if(retry&&!connection.hidden){retry.disabled=true;status.textContent='Actualizando el catálogo…';}
  inFlight=(async()=>{
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),7000);
   try{
    const result=await fetch('https://wbqpcunyzvdvhaiduyem.supabase.co/rest/v1/camicat_public_catalog?id=eq.main&select=revision,products',{headers:{apikey:'sb_publishable_cYM7lEnUtR51n2-Gqhv5kQ_TKbRnu_h'},cache:'no-store',signal:controller.signal});
    if(!result.ok){showConnectionProblem(true);return;}
    const row=(await result.json())?.[0];
    if(!validRow(row)||row.revision<(loadedRevision??initial?.revision??-1)){showConnectionProblem(true);return;}
    showConnectionProblem(false);
    if(row.revision!==loadedRevision){display(row,true);loadedRevision=row.revision;}
    try{localStorage.setItem(snapshotKey,JSON.stringify({savedAt:Date.now(),row}));}catch{/* Low-storage visitors can still shop. */}
   }catch{showConnectionProblem(true);}
   finally{clearTimeout(timeout);}
  })().finally(()=>{inFlight=null;if(reconnectPending){reconnectPending=false;void refresh(true);}});
  return inFlight;
 }
 retry?.addEventListener('click',()=>void refresh(true));
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refresh();});
 window.addEventListener('pageshow',event=>{if(event.persisted)void refresh();});
 window.addEventListener('online',()=>{void refresh(true);});
 void refresh();
})();
