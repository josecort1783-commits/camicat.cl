'use strict';
(()=>{
 const sections=[...document.querySelectorAll('[data-camicat-page]')],switcher=document.querySelector('#siteMenu'),wayfinding=document.querySelector('#pageWayfinding'),label=document.querySelector('#pageCurrentLabel');
 const productDialog=document.querySelector('#productDialog');
 const more=new Set(['mas','destacados','diario','tu-estilo','combinar','guia','regalos','contacto','estudio-3d','encuentranos']);
 const routeHeading={coleccion:'#catalogTitle',encuentranos:'#fairTitle','estudio-3d':'#threeInviteTitle'};
 const allowed=new Set(['','coleccion','personaliza','nuestra-historia',...more]);const title=document.title;
 let activeHash=location.hash,restoringProduct=false,restoreFrame=0,knownHistory=history.state;
 if('scrollRestoration' in history)history.scrollRestoration='manual';
 function route(hash,{scroll=true,focus=true,position=null,focusDestination=false}={}){
  activeHash=hash;
  let id;try{id=decodeURIComponent((hash||'').replace(/^#/,''));}catch{id='';}if(!allowed.has(id))id='';
  const page=more.has(id)?'mas':'inicio';sections.forEach(section=>section.hidden=section.dataset.camicatPage!==page||(section.dataset.liveAgenda!==undefined&&section.dataset.agendaReady!=='true'));document.documentElement.dataset.camicatView=page;
  wayfinding.hidden=page==='inicio';label.textContent='Más de Camicat';label.setAttribute('role','heading');label.setAttribute('aria-level','1');label.tabIndex=-1;
  document.title=page==='inicio'?title:'Más de Camicat · Accesorios artesanales';
  switcher.href=page==='inicio'?'#mas':'#coleccion';switcher.innerHTML=page==='inicio'?'Más de Camicat '+uiIcon('arrow-up-right'):'Volver a la tienda '+uiIcon('arrow-up-right');
  if(restoreFrame)cancelAnimationFrame(restoreFrame);
  if(scroll)restoreFrame=requestAnimationFrame(()=>{
   restoreFrame=0;
   const target=document.getElementById(id==='regalos'?'destacados':id);
   if(Number.isFinite(position))window.scrollTo({top:position,behavior:'instant'});
   else if(target)target.scrollIntoView({behavior:'instant',block:'start'});
   else window.scrollTo({top:0,behavior:'instant'});
   if(focus&&id==='personaliza')document.querySelector('#customTitle').focus({preventScroll:true});
   else if(page==='mas'&&focus&&id==='mas')label.focus({preventScroll:true});
   else if(focus&&focusDestination&&routeHeading[id])document.querySelector(routeHeading[id])?.focus({preventScroll:true});
   if(typeof invalidateScrollGeometry==='function')invalidateScrollGeometry();
  });
 }
 function rememberPosition(){
  const state={...history.state,camicatY:window.scrollY};
  history.replaceState(state,'');knownHistory=state;
 }
 function go(hash,{focusDestination=false}={}){
  if(location.hash!==hash){
   rememberPosition();history.pushState({},'',hash||location.pathname+location.search);knownHistory=history.state;
  }
  route(hash,{focusDestination});
 }
 document.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  const anchor=event.target.closest('a[href^="#"]');if(anchor){const hash=anchor.getAttribute('href');let id;try{id=decodeURIComponent(hash.slice(1));}catch{return;}if(allowed.has(id)){event.preventDefault();if(anchor.hasAttribute('data-full-catalog'))document.querySelector('#clearFilters').click();go(hash,{focusDestination:true});return;}}
  if(event.target.closest('#favoritesToggle,#mobileFavorites,#giftFind,#emptyExplore,#welcomeApply'))go('#coleccion');
 },true);
 window.addEventListener('camicat:product-open',event=>{
  if(restoringProduct||new URLSearchParams(location.search).has('pieza'))return;
  const id=event.detail.id;
  if(history.state?.camicatProduct){
   if(history.state.camicatProduct!==id){history.replaceState({...history.state,camicatProduct:id},'');knownHistory=history.state;}
   return;
  }
  rememberPosition();
  history.pushState({camicatProduct:id,camicatY:window.scrollY},'');knownHistory=history.state;
 });
 productDialog?.addEventListener('close',()=>{
  if(!productDialog.open&&history.state?.camicatProduct)history.back();
 });
 window.addEventListener('popstate',event=>{
  const previous=knownHistory;knownHistory=event.state;
  const id=event.state?.camicatProduct;
  if(productDialog.open&&!id)productDialog.close();
  const nextHash=location.hash,changed=nextHash!==activeHash;
  if(changed||(!id&&!previous?.camicatProduct)){
   route(nextHash,{focus:false,position:event.state?.camicatY??null});
  }
  // After a modal closes, native focus restoration can scroll the document
  // independently of history.scrollRestoration. Use the recorded card position
  // after the close and its focus work, without resetting the current filters.
  if(!id&&!changed&&previous?.camicatProduct&&Number.isFinite(event.state?.camicatY)){
   if(restoreFrame)cancelAnimationFrame(restoreFrame);
   const position=event.state.camicatY;
   restoreFrame=requestAnimationFrame(()=>{
    restoreFrame=0;
    window.scrollTo({top:position,behavior:'instant'});
    if(typeof invalidateScrollGeometry==='function')invalidateScrollGeometry();
   });
  }
  if(id){
   if(Number.isFinite(event.state.camicatY)&&!changed)window.scrollTo({top:event.state.camicatY,behavior:'instant'});
   restoringProduct=true;
   try{showProduct(id);}finally{restoringProduct=false;}
  }
 });
 // Browsers can dispatch both events for a single history traversal.
 window.addEventListener('hashchange',()=>{if(activeHash!==location.hash)route(location.hash);});
 window.addEventListener('pagehide',rememberPosition);
 window.addEventListener('pageshow',event=>{
  if(event.persisted&&Number.isFinite(history.state?.camicatY))window.scrollTo({top:history.state.camicatY,behavior:'instant'});
 });
 // A reload of an entry created for a dialog should not leave a ghost entry.
 if(knownHistory?.camicatProduct){
  history.replaceState({camicatY:knownHistory.camicatY},'');knownHistory=history.state;
 }
 route(location.hash,{scroll:!!location.hash,focus:false,position:knownHistory?.camicatY??null});
})();
