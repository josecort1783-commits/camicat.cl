'use strict';
const prefersReducedMotion=()=>typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const filterPanel=$('#filterPanel');
function updateFilterStatus(){const parts=[];if(availableOnly)parts.push('Solo disponibles');if(Number.isFinite(maxPrice))parts.push(`Hasta ${money(maxPrice)}`);$('#filterStatus').textContent=parts.length?parts.join(' · '):'Disponibilidad y precio';filterPanel.classList.toggle('has-filters',parts.length>0);}
window.addEventListener('camicat:catalog-render',updateFilterStatus);
$('#catalogReturnFilters')?.addEventListener('click',()=>{
 const controls=$('#coleccion .shop-sidebar'),summary=filterPanel.querySelector('summary');
 controls?.scrollIntoView({block:'start',behavior:'instant'});
 summary?.focus({preventScroll:true});
});

$$('.guide-accordion details').forEach(item=>item.addEventListener('toggle',()=>{if(!item.open)return;$$('.guide-accordion details').forEach(other=>{if(other!==item)other.open=false;});}));
// Keep the two progress indicators in one scroll task. Only remeasure the
// document when its dimensions change, never for each finger movement.
const scrollRoot=document.documentElement,backToTop=$('#backToTop'),scrollRing=$('#scrollProgressRing');
const cinemaMeter=$('#cinemaReading'),ambientDecoration=$('.ambient-canvas');
const scrollLightweight=typeof matchMedia==='function'?matchMedia('(max-width:760px), (pointer:coarse)'):null;
let scrollableDistance=0,scrollGeometryDirty=true,scrollUpdatePending=false,lastScrollProgress=-1,lastAmbientProgress=null;
function updateScrollTools(){
 if(scrollGeometryDirty){scrollGeometryDirty=false;scrollableDistance=Math.max(0,scrollRoot.scrollHeight-window.innerHeight);}
 const position=Math.max(0,window.scrollY||scrollRoot.scrollTop||0),hidden=position<360||scrollableDistance<360;
 if(backToTop.hidden!==hidden)backToTop.hidden=hidden;
 // A tenth of a percent is below the meter's display resolution.
 const progress=scrollableDistance>0?Math.round(Math.min(1,position/scrollableDistance)*1000)/1000:0;
 if(progress!==lastScrollProgress){
  lastScrollProgress=progress;
  scrollRing.style.strokeDashoffset=String(100-progress*100);
  if(cinemaMeter)cinemaMeter.style.transform='scaleX('+progress+')';
 }
 const ambientProgress=!scrollLightweight?.matches&&!scrollRoot.classList.contains('ambient-static')?progress:null;
 if(ambientProgress!==lastAmbientProgress){
  lastAmbientProgress=ambientProgress;
  if(ambientProgress===null)ambientDecoration?.style.removeProperty('--ambient-scroll');
  else ambientDecoration?.style.setProperty('--ambient-scroll',String(ambientProgress));
 }
}
const scheduleScrollUpdate=()=>{
 if(scrollUpdatePending)return;
 scrollUpdatePending=true;
 const frame=window.requestAnimationFrame||((fn)=>setTimeout(fn,16));
 frame(()=>{scrollUpdatePending=false;updateScrollTools();});
};
const invalidateScrollGeometry=()=>{scrollGeometryDirty=true;scheduleScrollUpdate();};
window.addEventListener('scroll',scheduleScrollUpdate,{passive:true});
window.addEventListener('resize',invalidateScrollGeometry,{passive:true});
window.addEventListener('load',invalidateScrollGeometry);
window.addEventListener('camicat:catalog-render',invalidateScrollGeometry);
scrollLightweight?.addEventListener?.('change',invalidateScrollGeometry);
if(typeof ResizeObserver==='function')new ResizeObserver(invalidateScrollGeometry).observe(document.body);
$('#backToTop').onclick=()=>{window.scrollTo({top:0,behavior:prefersReducedMotion()?'auto':'smooth'});$('.brand').focus({preventScroll:true});};
updateFilterStatus();updateScrollTools();
