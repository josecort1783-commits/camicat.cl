'use strict';
(async()=>{
 if($('#encuentranos').dataset.agendaOnline!=='true')return;
 const month=new Intl.DateTimeFormat('es-CL',{month:'long',timeZone:'UTC'});
 const full=new Intl.DateTimeFormat('es-CL',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 const toDate=value=>new Date(value+'T12:00:00Z');
 const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(+toDate(value))&&toDate(value).toISOString().slice(0,10)===value;
 const hasRange=p=>Boolean(p.ends_on&&p.ends_on!==p.starts_on);
 const label=p=>hasRange(p)?'Del '+full.format(toDate(p.starts_on))+' al '+full.format(toDate(p.ends_on)):full.format(toDate(p.starts_on));
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
 try{
  // A feria remains visible until midnight in Chile, not midnight UTC.
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(({type,value})=>[type,value]));
  const today=parts.year+'-'+parts.month+'-'+parts.day;
  const params=new URLSearchParams({select:'name,location,starts_on,ends_on,hours',published:'eq.true',order:'starts_on.asc.nullslast,name.asc',or:'(starts_on.is.null,ends_on.gte.'+today+',and(ends_on.is.null,starts_on.gte.'+today+'))',limit:'4'});
  const res=await fetch('https://wbqpcunyzvdvhaiduyem.supabase.co/rest/v1/camicat_agenda?'+params,{headers:{apikey:'sb_publishable_cYM7lEnUtR51n2-Gqhv5kQ_TKbRnu_h'},signal:controller.signal});
  if(!res.ok)return;
  const rows=await res.json();
  if(!Array.isArray(rows)||rows.length>4||!rows.every(p=>p&&typeof p.name==='string'&&p.name.length<=80&&typeof p.location==='string'&&p.location.length<=130&&typeof p.hours==='string'&&p.hours.length<=55&&(p.starts_on===null||validDate(p.starts_on))&&(p.ends_on==null||validDate(p.ends_on)&&Boolean(p.starts_on)&&p.ends_on>=p.starts_on)))return;
  const current=rows.filter(entry=>entry.name.trim()&&(entry.starts_on===null||(entry.ends_on??entry.starts_on)>=today));
  if(!current.length)return;
  const locationLabel=entry=>normalizeCatalogText(entry.name.trim())===normalizeCatalogText(entry.location.trim())?'':entry.location.trim();
  const canAnnounce=entry=>Boolean(locationLabel(entry)||entry.starts_on&&entry.location.trim());
  const card=entry=>{
   const date=entry.starts_on?new Date(entry.starts_on+'T12:00:00Z'):null;
   const location=locationLabel(entry),confirmed=canAnnounce(entry);
   const rangeStamp=hasRange(entry)?'<div class="agenda-date"><small>'+escapeHtml(label(entry))+'</small></div>':null;
   const stamp=rangeStamp??(date?`<time class="agenda-date" datetime="${entry.starts_on}" aria-label="${escapeHtml(full.format(date))}"><span>${date.getUTCDate()}</span><small>${escapeHtml(month.format(date))} · ${date.getUTCFullYear()}</small></time>`:`<div class="agenda-date agenda-fixed">${uiIcon('pin')}<small>${confirmed?'PUNTO FIJO':'POR COORDINAR'}</small></div>`);
   return `<article class="agenda-card">${stamp}<h3>${escapeHtml(entry.name)}</h3>${location?`<p>${uiIcon('pin')}${escapeHtml(location)}</p>`:''}${entry.hours?`<p class="agenda-hours">${escapeHtml(entry.hours)}</p>`:''}${confirmed?'':'<p class="agenda-hours">Confirma el lugar y horario <a href="#contacto">con el taller</a>.</p>'}</article>`;
  };
  $('#agendaCards').innerHTML=current.map(card).join('');
  $('#agendaCards').hidden=false;
  $('#agendaEmpty').hidden=true;
  const banner=$('[data-live-agenda]'), first=current.find(canAnnounce);
  if(banner&&first){
   banner.dataset.agendaReady='true';
   banner.hidden=document.documentElement.dataset.camicatView==='mas';
   $('#agendaTeaser').textContent=[first.name,first.starts_on?label(first):null,locationLabel(first)].filter(Boolean).join(' · ');
  }
  document.documentElement.dataset.agendaSource='supabase';
 }catch{/* Keep the existing static agenda when the connection is unavailable. */}
 finally{clearTimeout(timer);}
})();
