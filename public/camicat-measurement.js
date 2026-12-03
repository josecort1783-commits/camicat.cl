'use strict';
(() => {
 const boot=document.currentScript;
 const path=location.pathname;
 if(boot?.dataset.measurementProvider!=='vercel'||path!=='/')return;
 const prefKey='camicat-analytics-choice-v1';
 const optedOut=()=>navigator.globalPrivacyControl===true;
 const productEvents=new Set(['jewelry_view','variant_select','cart_add']);
 const categories=new Set(['Aros','Collares','Pulseras','Anillos','Otros']);
 const requestStages=new Set(['quote_requested','checkout_ready']);
 const requestKinds=new Set(['catalogo','personalizada']);
 let localChoice='',sdk=null,catalogSeen=false,observer=null;
 const referrerSafe=()=>{
  if(!document.referrer)return true;
  try{
   const url=new URL(document.referrer);
   return !url.username&&!url.password&&!url.search&&!url.hash&&(url.pathname==='/'||url.origin===location.origin&&['/joyas-de-alambre-requinoa.html','/joyas-personalizadas.html','/aros-de-alambre.html'].includes(url.pathname));
  }catch{return false;}
 };
 function choice(){try{return localChoice||localStorage.getItem(prefKey)||'';}catch{return localChoice;}}
 function consent(){return !optedOut()&&choice()==='yes'&&referrerSafe();}
 function beforeSend(event){
  if(!consent()||location.pathname!=='/'||!event?.url)return null;
  try{
   const url=new URL(event.url,location.origin);
   if(url.origin!==location.origin||url.pathname!=='/')return null;
   return {...event,url:location.origin+'/'};
  }catch{return null;}
 }
 function recordCatalog(){
  if(catalogSeen||!sdk||!consent())return;
  catalogSeen=true;observer?.disconnect();track('catalog_open',{});
 }
 function watchCatalog(){
  const catalog=document.getElementById('coleccion');
  if(!catalog||catalogSeen)return;
  if(!observer&&typeof IntersectionObserver==='function'){
   observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))recordCatalog();});
   observer.observe(catalog);
  }
 }
 document.addEventListener('click',event=>{
  if(event.target.closest?.('a[href="#coleccion"]'))recordCatalog();
 });
 function activate(){
  if(sdk||!consent())return;
  window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments);};
  window.va('beforeSend',beforeSend);
  sdk=document.createElement('script');
  sdk.src='/_vercel/insights/script.js';sdk.defer=true;sdk.referrerPolicy='no-referrer';
  sdk.addEventListener('error',()=>{sdk.remove();sdk=null;window.vaq=[];});
  document.head.append(sdk);
  watchCatalog();
 }
 function track(name,data){
  if(!sdk||!consent())return;
  try{window.va?.('event',{name,data});}catch{/* Metrics never affect shopping. */}
 }
 window.CamicatMeasurement=Object.freeze({
  product(event,sku,category){
   if(!productEvents.has(event)||typeof sku!=='string'||!/^[-a-z0-9]{2,99}$/.test(sku)||!categories.has(category))return;
   track(event,{sku,category});
  },
  category(category){
   if(categories.has(category))track('category_open',{category});
  },
  request(stage,kind){
   if(!requestStages.has(stage)||!requestKinds.has(kind))return;
   track(stage,{kind});
  }
 });
 const footer=document.querySelector('footer');
 if(footer){
  const panel=document.createElement('details'),title=document.createElement('summary'),description=document.createElement('p'),status=document.createElement('p'),yes=document.createElement('button'),no=document.createElement('button');
  panel.className='appearance-settings';
  title.textContent='Privacidad y medición';
  description.textContent='Si aceptas, usamos Vercel para medir qué joyas se miran y cómo se usa la tienda. No enviamos nombres, correos, direcciones, pagos ni enlaces privados. Puedes comprar igual sin aceptar.';
  status.setAttribute('role','status');
  yes.type=no.type='button';yes.className=no.className='text-link';
  yes.textContent='Aceptar medición';no.textContent='No medir';
  const update=()=>{
   const current=choice(),blocked=optedOut();
   yes.disabled=blocked||current==='yes';no.disabled=blocked||current==='no';
   status.textContent=blocked?'La señal de privacidad del navegador mantiene la medición desactivada.':current==='yes'?'Medición aceptada. Puedes cambiarla aquí.':'Medición desactivada.';
  };
  function save(value){
   localChoice=value;try{localStorage.setItem(prefKey,value);localChoice='';}catch{/* Keep the choice in this tab. */}
   if(value==='yes')activate();
   update();
  }
  yes.addEventListener('click',()=>save('yes'));no.addEventListener('click',()=>save('no'));
  window.addEventListener('storage',event=>{if(event.key===prefKey||event.key===null){if(consent())activate();update();}});
  panel.append(title,description,status,yes,no);footer.append(panel);
  update();
 }
 activate();
})();
