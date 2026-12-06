'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
function uiIcon(name,filled=false){return `<svg class="ui-icon${filled?' is-filled':''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#icon-${name}"></use></svg>`}
const money=n=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0}).format(n);
const defaults=JSON.parse($('#catalogSeed').textContent);
const KEY='camicat-prototype-v1';let storageAvailable=true;
function read(k,f){try{const v=JSON.parse(localStorage.getItem(KEY+k));return v===null?f:v}catch{return f}}
function write(k,v){try{localStorage.setItem(KEY+k,JSON.stringify(v));return true}catch{storageAvailable=false;toast('No pudimos guardar en el navegador. Exporta tu catálogo para conservarlo.');return false}}
const escapeHtml=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeImage=v=>typeof v==='string'&&(/^assets\/(?:joya-\d+|taller\/pieza-\d{2})\.webp$/.test(v)||/^https:\/\/wbqpcunyzvdvhaiduyem\.supabase\.co\/storage\/v1\/object\/public\/camicat-products\/[a-z0-9/-]+\.webp$/.test(v)||/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v));
function validProduct(p){return p&&typeof p.id==='string'&&p.id.length<100&&/^[a-z][a-z0-9-]+$/.test(p.id)&&typeof p.name==='string'&&p.name.trim().length>0&&p.name.length<=90&&Number.isInteger(p.price)&&p.price>=0&&p.price<=99999999&&['Aros','Collares','Pulseras','Otros'].includes(p.category)&&safeImage(p.image)&&typeof p.description==='string'&&p.description.length<=600&&typeof p.available==='boolean'&&(p.featured===undefined||typeof p.featured==='boolean')}
let saved=read('-products',null);if(Array.isArray(saved)&&defaults.some(p=>p.source==='taller-20261201')&&!saved.some(p=>p.source==='taller-20261201'))saved=null;let products=Array.isArray(saved)&&saved.length&&saved.every(validProduct)?saved:structuredClone(defaults);
let favorites=read('-favorites',[]);if(!Array.isArray(favorites))favorites=[];
const rawCart=read('-cart',{});let cart=Object.create(null);
if(rawCart&&typeof rawCart==='object'&&!Array.isArray(rawCart))for(const [id,q] of Object.entries(rawCart).slice(0,300)){
 if(/^[a-z][a-z0-9-]{1,98}$/.test(id)&&Number.isInteger(q)&&q>0&&q<=99)cart[id]=q;
}
let filter='Todos',search='',sort='featured',toastTimer,maxPrice=Infinity,availableOnly=false;let formImage='';
// Supporting guides can open a category without creating duplicate indexable pages.
const initialCategory=new URLSearchParams(location.search).get('categoria');
if(['Aros','Collares','Pulseras','Otros','Anillos'].includes(initialCategory))filter=initialCategory;
function toast(t){const host=$('dialog[open]')||document.body;host.append($('#toast'));$('#toast').textContent=t;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3300)}
function openDialog(id){const d=$(id);d.showModal();document.body.classList.add('modal-open')}
$$('dialog').forEach(d=>{d.addEventListener('close',()=>{if(!$$('dialog[open]').length)document.body.classList.remove('modal-open')});d.addEventListener('click',e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()})});
$$('[data-close]').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
function persistCart(){write('-cart',cart);$('#draftStatus').textContent='';renderCart()}
function quantityLimit(p){return !p?.available||p.visible===false||p.stock===0?0:Number.isInteger(p.stock)?Math.min(20,Math.max(0,p.stock)):20;}
const CART_SELECTION_LIMIT=15;
const CART_SELECTION_LIMIT_NOTE='Puedes elegir hasta 15 piezas distintas. Quita una para agregar otra.';
function cartHasRoom(id){return !!cart[id]||cartEntries().length<CART_SELECTION_LIMIT;}
function canAdd(id){
 const p=products.find(p=>p.id===id),limit=quantityLimit(p);
 if(!cartHasRoom(id)){toast(CART_SELECTION_LIMIT_NOTE);return false;}
 if(!limit){toast('Esta pieza ya no está disponible.');return false;}
 if((cart[id]||0)>=limit){toast(limit===1?'Ya tienes la única unidad disponible.':`Ya tienes el máximo de ${limit} unidades de esta pieza.`);return false;}
 return true;
}
function add(id,quantity=1,{notify=true}={}){
 const p=products.find(p=>p.id===id),remaining=quantityLimit(p)-(cart[id]||0);
 if(!Number.isSafeInteger(quantity)||quantity<1||!canAdd(id))return false;
 if(quantity>remaining){toast('Revisa cuántas unidades quedan disponibles para tu selección.');return false;}
 cart[id]=(cart[id]||0)+quantity;persistCart();window.CamicatMeasurement?.product('cart_add',p.id,p.productType==='Anillos'?'Anillos':p.category);
 if(notify)toast(`${quantity===1?p.name+' se agregó':quantity+' unidades se agregaron'} a tu selección${p.price===0?' para cotizar':''}`);return true;
}
const catalogCategory=p=>p.productType==='Anillos'?'Anillos':p.category;
const normalizeCatalogText=value=>String(value).toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
// A visual family never replaces a sellable SKU: price, photo, cart and stock
// always come from the selected record. Only explicit catalog metadata groups records.
const catalogVariantSelection=new Map();
const catalogSwatches={
 rosado:'#bf6680',rosa:'#bf6680',azul:'#31629a',turquesa:'#308882',verde:'#55734d',
 rojo:'#a0474a',blanco:'#faf7eb',claro:'#ded6bb',claros:'#ded6bb',negro:'#252526',negros:'#252526',plateado:'#aeb6bf',
 dorado:'#b79040',fucsia:'#ad3279',lila:'#9a7dbd',morado:'#72529b','morado oscuro':'#463043','verde oscuro':'#354f40','azul oscuro':'#213751',oscuro:'#34343b',ambar:'#b9783e','azul claro':'#72a6c9','azul intenso':'#244d99',transparente:'#e9eeeb',amarillo:'#d9ae48',naranjo:'#cb733a',cafe:'#775645',gris:'#84848a',celeste:'#8dc9d5',irisado:'#525072',malva:'#997388',durazno:'#e6a878','gris ahumado':'#706b78','rosa palido':'#e8bacb','centro blanco':'radial-gradient(circle,#faf7eb 0 38%,#b7c0c9 42% 100%)','centro oscuro':'radial-gradient(circle,#34343b 0 38%,#b7c0c9 42% 100%)',multicolor:'conic-gradient(#bf6680,#d9ae48,#55734d,#31629a,#bf6680)'
};
const variantLabel=value=>typeof value==='string'&&value.trim().length<=85?value.trim():'';
function variantKey(p){
 const group=variantLabel(p.groupName),color=variantLabel(p.colorName);
 return group&&color?catalogCategory(p)+'|'+normalizeCatalogText(group):'';
}
function catalogFamilies(items){
 const groups=new Map();
 for(const p of items){
  const key=variantKey(p)||p.id;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(p);
 }
 return groups;
}
function swatchBackground(label){
 const key=normalizeCatalogText(label);
 if(Object.hasOwn(catalogSwatches,key))return catalogSwatches[key];
 const center=key.split(' con centro ');
 if(center.length===2&&center.every(c=>Object.hasOwn(catalogSwatches,c)))return 'radial-gradient(circle,'+catalogSwatches[center[1]]+' 0 32%,'+catalogSwatches[center[0]]+' 37% 100%)';
 const parts=key.split(/ (?:y|e|con) /);
 if(parts.length===2&&parts.every(c=>Object.hasOwn(catalogSwatches,c)))return 'linear-gradient(135deg,'+catalogSwatches[parts[0]]+' 50%,'+catalogSwatches[parts[1]]+' 50%)';
 return '';
}
function sharesQuotePhoto(p,family=[]){
 return p.price===0&&p.stock===null&&family.some(v=>v.id!==p.id&&v.image===p.image);
}
function variantControls(p,options,context,family=options){
 const shared=context==='card'&&sharesQuotePhoto(p,family);
 if(options.length<2&&!shared)return '';
 const color=variantLabel(p.colorName),attr=context==='detail'?'data-detail-variant':'data-card-variant';
 return `<div class="catalog-variants" data-variant-context="${context}"><span class="catalog-variant-caption" style="white-space:normal;overflow-wrap:anywhere">Color: <strong>${escapeHtml(color)}</strong></span>${context==='card'?`<small class="catalog-variant-caption" style="white-space:normal" data-shared-quote-photo ${shared?'':'hidden'}>Foto compartida · disponibilidad por confirmar</small>`:''}${options.length>1?`<div class="catalog-variant-swatches" role="group" aria-label="Colores de ${escapeHtml(variantLabel(p.groupName))}">${options.map(v=>{
  const label=variantLabel(v.colorName),swatch=swatchBackground(label);
  return `<button type="button" class="catalog-variant-button" ${attr}="${escapeHtml(v.id)}" aria-label="${escapeHtml(label)}" aria-pressed="${v.id===p.id}" title="${escapeHtml(label)}"><span class="catalog-variant-dot${swatch?'':' is-pattern'}" ${swatch?`style="--variant-color:${swatch}"`:''} aria-hidden="true"></span></button>`;
 }).join('')}</div>`:''}</div>`;
}
// A real photo batch publishes a date in its source; undated pieces follow dated batches.
function catalogArrivalDate(p){
 const batch=typeof p.source==='string'?p.source.match(/-(\d{4})(\d{2})(\d{2})$/):null;
 const date=batch?batch.slice(1).join('-'):'';
 if(!date)return 0;
 const utc=new Date(date+'T00:00:00Z');
 return Number.isFinite(utc.valueOf())&&utc.toISOString().startsWith(date+'T')?utc.valueOf():0;
}
const isCompactCatalogPhoto=src=>typeof src==='string'&&src.replace(/^\//,'')==='assets/taller/pieza-31.webp';
const compactPhotoFallback='/assets/taller/pieza-31-648.webp';
const catalogPhotoSrc=src=>isCompactCatalogPhoto(src)?compactPhotoFallback:src;
const CATALOG_BATCH=16;
let catalogLimit=CATALOG_BATCH,lastCatalogQuery='',lastCatalogMarkup=null;
function favorite(id){
 const restoreFocus=document.activeElement?.dataset.fav===id;
 favorites=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];write('-favorites',favorites);renderProducts();
 if(restoreFocus)($$('[data-fav]').find(b=>b.dataset.fav===id)||$('[data-fav]')||$('#clearFilters')).focus({preventScroll:true});
}
function resetCatalogFilters(){
 filter='Todos';search='';maxPrice=Infinity;availableOnly=false;$('#search').value='';$('#availableOnly').checked=false;renderProducts();
}
function renderProducts({appendFrom=0}={}){
 const hasPublishedPrice=products.some(p=>p.price>0&&quantityLimit(p)>0);
 $$('[data-sale-promotion],[data-sale-guide]').forEach(el=>{el.hidden=!hasPublishedPrice;});
 const hasSelectablePieces=products.some(p=>quantityLimit(p)>0);
 $$('[data-quote-only]').forEach(el=>{el.hidden=hasPublishedPrice||!hasSelectablePieces;});
 const words=normalizeCatalogText(search).trim().split(/\s+/).filter(Boolean);
 const query=JSON.stringify([filter,words,sort,maxPrice,availableOnly]);
 if(query!==lastCatalogQuery){catalogLimit=CATALOG_BATCH;lastCatalogQuery=query;}
 const favoriteIds=new Set(favorites);
 const families=catalogFamilies(products);
 const counts=new Map([['Todos',families.size],['Favoritos',0]]);
 for(const group of families.values()){
  const category=catalogCategory(group[0]);
  counts.set(category,(counts.get(category)||0)+1);
  if(group.some(p=>favoriteIds.has(p.id)))counts.set('Favoritos',counts.get('Favoritos')+1);
 }
 for(const category of ['Anillos','Pulseras','Otros']){
  if(!counts.has(category)||$('.chips [data-filter="'+category+'"]'))continue;
  const button=document.createElement('button');button.type='button';button.dataset.filter=category;button.textContent=category;$('.chips').insertBefore(button,$('.chips [data-filter="Favoritos"]'));
 }
 $$('.chips [data-filter]').forEach(button=>{
  const category=button.dataset.filter,n=counts.get(category)||0;
  button.hidden=!n&&!['Todos','Favoritos',filter].includes(category);
  button.classList.toggle('active',category===filter);button.setAttribute('aria-pressed',String(category===filter));
  let count=button.querySelector('.category-count');
  if(!count){count=document.createElement('small');count.className='category-count';count.setAttribute('aria-hidden','true');button.append(count);}
  count.textContent=n;
 });
 // Reference amounts help customers browse but never enter checkout totals.
 const shownPrice=p=>p.price||priceReference(p)||null;
 const hasReferences=products.some(p=>priceReference(p)>0);
 const ceiling=Math.max(20000,Math.ceil(Math.max(0,...products.map(p=>shownPrice(p)||0),Number.isFinite(maxPrice)?maxPrice:0)/1000)*1000);
 $('#maxPrice').max=ceiling;$('#maxPrice').value=Number.isFinite(maxPrice)?maxPrice:ceiling;$('#budgetLabel').textContent=Number.isFinite(maxPrice)?`Hasta ${money(maxPrice)}`:'Sin límite';
 $('#budgetReferenceHint').hidden=!hasReferences;
 $('#budgetReset').disabled=!Number.isFinite(maxPrice);
 let shown=products.filter(p=>(!Number.isFinite(maxPrice)||shownPrice(p)!==null&&shownPrice(p)<=maxPrice)&&(!availableOnly||quantityLimit(p)>0&&!confirmedQuotePrice(p)&&!sharesQuotePhoto(p,families.get(variantKey(p)||p.id)))&&(filter==='Todos'||filter==='Favoritos'&&favoriteIds.has(p.id)||catalogCategory(p)===filter)&&words.every(word=>normalizeCatalogText(`${p.name} ${p.description} ${p.category} ${p.tag||''} ${variantLabel(p.groupName)} ${variantLabel(p.colorName)}`).includes(word)));
 if(sort==='asc'||sort==='desc')shown.sort((a,b)=>{
  const left=shownPrice(a),right=shownPrice(b);
  if(left===null||right===null)return Number(left===null)-Number(right===null);
  return sort==='asc'?left-right:right-left;
 });
 if(sort==='name')shown.sort((a,b)=>a.name.localeCompare(b.name,'es'));
 if(sort==='featured')shown.sort((a,b)=>Number(quantityLimit(b)>0)-Number(quantityLimit(a)>0)||Number(b.featured??featureDefaults.has(b.id))-Number(a.featured??featureDefaults.has(a.id)));
 const shownGroups=catalogFamilies(shown),renderGroups=[...shownGroups.entries()];
 const newestByGroup=new Map();
 if(sort==='newest'){
  const arrivals=new Map(products.map((p,index)=>[p.id,[catalogArrivalDate(p),index]]));
  const compareArrival=(a,b)=>{
   const [dayA,idxA]=arrivals.get(a.id),[dayB,idxB]=arrivals.get(b.id);
   return dayB-dayA||(dayA?idxB-idxA:0);
  };
  for(const [key,group] of renderGroups)newestByGroup.set(key,group.reduce((best,p)=>compareArrival(p,best)<0?p:best));
  renderGroups.sort(([a],[b])=>compareArrival(newestByGroup.get(a),newestByGroup.get(b)));
 }
 const grid=$('#products');
 const canAppend=appendFrom>0&&grid.children.length===appendFrom;
 const cards=renderGroups.slice(canAppend?appendFrom:0,catalogLimit).map(([key,group])=>{
  const p=group.find(v=>v.id===catalogVariantSelection.get(key))||newestByGroup.get(key)||group[0], grouped=(families.get(key)?.length||0)>1;
  const title=grouped?escapeHtml(variantLabel(p.groupName)):escapeHtml(p.name);
  const name=escapeHtml(p.name),id=escapeHtml(p.id),saved=favoriteIds.has(p.id),available=quantityLimit(p)>0,consult=p.price===0;const f=p.photoFrame;const frame=f&&[f.x,f.y,f.zoom].every(Number.isFinite)&&f.x>=0&&f.x<=100&&f.y>=0&&f.y<=100&&f.zoom>=1&&f.zoom<=2?` style="object-position:${f.x}% ${f.y}%;transform:scale(${f.zoom});transform-origin:${f.x}% ${f.y}%"`:'';
  const reference=defaults.find(item=>item.id===p.id&&item.image===p.image);
  const photoAlt=[p.imageAlt,reference?.imageAlt].find(value=>typeof value==='string'&&value.trim()&&value.length<=160)||p.name+' de Camicat';
  return `<article class="product-card"><div class="product-image"><button type="button" class="product-view" data-view="${id}" aria-label="Ver pieza: ${name}"><img src="${catalogPhotoSrc(p.image)}"${frame} alt="${escapeHtml(photoAlt)}" loading="lazy" decoding="async" width="360" height="640"><span class="catalog-view-label" aria-hidden="true">Ver pieza ${uiIcon('arrow-up-right')}</span></button>${available?'':'<span class="catalog-sold">Agotado</span>'}<button type="button" class="favorite ${saved?'saved':''}" data-fav="${id}" aria-label="${saved?'Quitar de':'Agregar a'} favoritos: ${name}" aria-pressed="${saved}">${uiIcon('heart',saved)}</button></div><div class="product-meta"><span class="catalog-category">${escapeHtml(catalogCategory(p))}</span><h3><button type="button" data-view="${id}">${title}</button></h3><b>${p.price>0?money(p.price):priceReference(p)?quotePriceLabel(p):'Consultar precio'}</b>${variantControls(p,group,'card',families.get(key))}</div><button type="button" class="quick-add" data-add="${id}" aria-label="${available?consult?`${quoteCta(p)} ${name}`:`Agregar ${name} al carrito`:`${name} agotado`}" ${available?'':'disabled'}>${available?uiIcon('plus')+(consult?' '+quoteCta(p):' Agregar'):'Agotado'}</button></article>`;
 }).join('');
 // Keep decoded images, controls and focus when rendered results have not changed.
 if(canAppend){
  grid.insertAdjacentHTML('beforeend',cards);
  if(lastCatalogMarkup!==null)lastCatalogMarkup+=cards;
 }else if(cards!==lastCatalogMarkup){
  grid.innerHTML=cards;lastCatalogMarkup=cards;
 }
 $('#resultCount').textContent=`${shownGroups.size} ${shownGroups.size===1?'pieza':'piezas'}`;
 $('#empty').hidden=shownGroups.size!==0;
 $('#catalogEmptyText').textContent=filter==='Favoritos'&&!counts.get('Favoritos')?'Guarda una pieza con el corazón para encontrarla aquí.':words.length?'Prueba con otro nombre o color, o vuelve a ver todo.':availableOnly?'Quita el filtro «Solo disponibles» para explorar más piezas.':Number.isFinite(maxPrice)?'Aumenta el presupuesto o limpia los filtros.':'Vuelve a ver todos los diseños del taller.';
 $('#clearCatalogFilters').hidden=filter==='Todos'&&!words.length&&!availableOnly&&!Number.isFinite(maxPrice);
 const more=$('#catalogMore');more.hidden=shownGroups.size<=catalogLimit;if(!more.hidden)more.textContent=`Ver más piezas (${Math.min(CATALOG_BATCH,shownGroups.size-catalogLimit)})`;
 window.dispatchEvent(new Event('camicat:catalog-render'));
}
// Featured choices share the same product records as the storefront and editor.
const featureDefaults=new Set(['flor-dorada','collar-color','borlas-jardin']);
function renderHighlights(){
 const featured=products.filter(p=>(p.featured??featureDefaults.has(p.id))&&p.visible!==false&&p.available&&p.stock!==0).slice(0,3);
 $('#featureProducts').innerHTML=featured.map(p=>`<article class="feature-piece"><button class="feature-piece-button" data-feature-view="${escapeHtml(p.id)}" aria-label="Ver detalles de ${escapeHtml(p.name)}"><span class="feature-photo"><img src="${p.image}" alt="" loading="lazy" width="360" height="420"></span><span class="feature-piece-copy"><small>${escapeHtml(p.category)}</small><strong>${escapeHtml(p.name)}</strong><span class="feature-price">${p.price>0?money(p.price):priceReference(p)?quotePriceLabel(p):'Consultar precio'}</span></span><span class="feature-arrow" aria-hidden="true">${uiIcon('arrow-up-right')}</span></button></article>`).join('');
 $('#featureEmpty').hidden=featured.length!==0;
}
$('#featureProducts').addEventListener('click',event=>{const button=event.target.closest('[data-feature-view]');if(button)showProduct(button.dataset.featureView);});
function selectCatalogVariant(p,card){
 lastCatalogMarkup=null;
 catalogVariantSelection.set(variantKey(p),p.id);
 if(!card)return;
 const {id,name}=p,available=quantityLimit(p)>0,consult=p.price===0,saved=favorites.includes(id);
 const photo=card.querySelector('.product-view img'),f=p.photoFrame;
 const frame=f&&[f.x,f.y,f.zoom].every(Number.isFinite)&&f.x>=0&&f.x<=100&&f.y>=0&&f.y<=100&&f.zoom>=1&&f.zoom<=2;
 photo.style.objectPosition=frame?f.x+'% '+f.y+'%':'';
 photo.style.transformOrigin=photo.style.objectPosition;
 photo.style.transform=frame?'scale('+f.zoom+')':'';
 photo.alt=typeof p.imageAlt==='string'&&p.imageAlt.length<=160?p.imageAlt:name+' de Camicat';
 const photoSrc=catalogPhotoSrc(p.image);
 if(photo.getAttribute('src')!==photoSrc)photo.src=photoSrc;
 const view=card.querySelector('.product-view');view.dataset.view=id;view.setAttribute('aria-label','Ver pieza: '+name);
 card.querySelector('h3 button').dataset.view=id;
 const fav=card.querySelector('[data-fav]');fav.dataset.fav=id;fav.classList.toggle('saved',saved);
 fav.setAttribute('aria-pressed',String(saved));fav.setAttribute('aria-label',(saved?'Quitar de':'Agregar a')+' favoritos: '+name);fav.innerHTML=uiIcon('heart',saved);
 let sold=card.querySelector('.catalog-sold');
 if(available){sold?.remove();}else if(!sold){sold=document.createElement('span');sold.className='catalog-sold';sold.textContent='Agotado';view.after(sold);}
 const add=card.querySelector('[data-add]');add.dataset.add=id;add.disabled=!available;
 add.setAttribute('aria-label',available?(consult?quoteCta(p)+' '+name:'Agregar '+name+' al carrito'):name+' agotado');
 add.innerHTML=available?uiIcon('plus')+(consult?' '+quoteCta(p):' Agregar'):'Agotado';
 card.querySelector('.product-meta b').textContent=p.price>0?money(p.price):priceReference(p)?quotePriceLabel(p):'Consultar precio';
 card.querySelector('.catalog-variant-caption strong').textContent=variantLabel(p.colorName);
 const sharedNote=card.querySelector('[data-shared-quote-photo]');
 if(sharedNote)sharedNote.hidden=!sharesQuotePhoto(p,products.filter(v=>variantKey(v)===variantKey(p)));
 card.querySelectorAll('[data-card-variant]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cardVariant===id)));
 card.dispatchEvent(new CustomEvent('camicat:variant-selected',{bubbles:true}));
}
$('#products').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.cardVariant){
  const p=products.find(v=>v.id===b.dataset.cardVariant);
  if(!p||!variantKey(p)||b.getAttribute('aria-pressed')==='true')return;
  selectCatalogVariant(p,b.closest('.product-card'));
  window.CamicatMeasurement?.product('variant_select',p.id,p.productType==='Anillos'?'Anillos':p.category);
  b.focus({preventScroll:true});
  return;
 }
 if(b.dataset.view)showProduct(b.dataset.view);if(b.dataset.add&&confirmedQuotePrice(products.find(p=>p.id===b.dataset.add))){showProduct(b.dataset.add);return;}if(b.dataset.add&&add(b.dataset.add))b.dispatchEvent(new CustomEvent('camicat:added',{bubbles:true}));if(b.dataset.fav)favorite(b.dataset.fav)});
$('.chips').addEventListener('click',e=>{const button=e.target.closest('[data-filter]');if(button){const previous=filter;filter=button.dataset.filter;renderProducts();if(previous!==filter)window.CamicatMeasurement?.category(filter);}});
$('#search').addEventListener('input',e=>{search=e.target.value.toLocaleLowerCase('es');renderProducts()});$('#sort').addEventListener('change',e=>{sort=e.target.value;renderProducts()});$('#clearFilters').onclick=$('#clearCatalogFilters').onclick=event=>{
 const restoreFocus=document.activeElement===event.currentTarget;
 resetCatalogFilters();
 if(restoreFocus){const result=$('#resultCount');result.tabIndex=-1;result.focus({preventScroll:true});}
};$('#availableOnly').onchange=()=>{availableOnly=$('#availableOnly').checked;renderProducts();};$('#catalogMore').onclick=()=>{const next=catalogLimit;catalogLimit+=CATALOG_BATCH;renderProducts({appendFrom:next});$$('.product-card')[next]?.querySelector('[data-view]')?.focus();};$('#favoritesToggle').onclick=()=>{filter='Favoritos';renderProducts();$('#coleccion').scrollIntoView({behavior:'smooth'})};
// Optional facts and photos stay separate from the seed price and stock preview.
function productFacts(p){
 const seed=defaults.find(item=>item.id===p.id&&item.image===p.image);
 const limits={material:180,dimensions:120,variants:180,care:300,delivery:180};
 const fact=key=>typeof p[key]==='string'&&p[key].trim()&&p[key].length<=limits[key]?p[key].trim():'';
 const wornImage=[p.wornImage,seed?.wornImage].find(url=>url!==p.image&&safeImage(url));
 return {material:fact('material'),dimensions:fact('dimensions'),variants:fact('variants'),care:fact('care'),delivery:fact('delivery'),wornImage};
}
let detailFamily='';
function detailPictures(p){
 const {wornImage}=productFacts(p);
 return [...new Set([p.image,...(Array.isArray(p.gallery)?p.gallery.filter(safeImage).slice(0,8):[]),...(wornImage?[wornImage]:[])])];
}
function showProduct(id){
 const p=products.find(item=>item.id===id);
 if(!p)return;
 const dialog=$('#productDialog'),key=variantKey(p),options=key?products.filter(v=>variantKey(v)===key):[];
 const family=options.length>1?key:id,title=options.length>1?variantLabel(p.groupName):p.name;
 const detail=$('#productDetail'),sameFamily=dialog.open&&detailFamily===family;
 const previousQty=sameFamily&&detail.dataset.productId===id?Number($('#detailQuantity')?.textContent):1;
 detail.dataset.productId=id;
 const related=options.length>1?options:[p];
 const knownGallery=related.some(v=>detailPictures(v).length>1);
 const knownStone=related.some(v=>variantLabel(v.stoneName));
 if(!sameFamily){
  detail.innerHTML=`<div class="product-detail-layout detail-compact">
   <div class="detail-media">
    <figure class="detail-photo"><img width="360" height="480" decoding="async" alt=""></figure>
    <div class="detail-gallery" role="group" aria-label="Vistas de la pieza" ${knownGallery?'':'hidden'}></div>
   </div>
   <div class="detail-copy">
    <span class="detail-category">${escapeHtml(catalogCategory(p))}</span>
    <h2 id="detailProductTitle">${escapeHtml(title)}</h2>
    <p class="detail-price" aria-live="polite"><span class="detail-price-value"></span><span class="detail-price-tag" hidden>Referencial</span></p>
    ${variantControls(p,options,'detail')}
    ${knownStone?`<p class="detail-stone"></p>`:options.length<2&&variantLabel(p.colorName)?`<p class="detail-stone">Color: ${escapeHtml(variantLabel(p.colorName))}</p>`:''}
    <p class="detail-note" hidden></p>
    <p class="detail-known-facts" hidden></p>
    <p class="detail-stock" aria-live="polite"></p>
    <div class="detail-purchase">
     <div class="detail-quantity" role="group" aria-labelledby="detailQuantityLabel">
      <span id="detailQuantityLabel">Unidades</span>
      <div class="detail-stepper">
       <button type="button" id="detailQtyLess" aria-label="Quitar una unidad">−</button>
       <output id="detailQuantity" aria-live="polite">1</output>
       <button type="button" id="detailQtyMore" aria-label="Agregar una unidad">+</button>
      </div>
     </div>
     <button type="button" class="button full" id="detailAdd"></button>
     <p class="detail-quantity-note" hidden></p>
    </div>
    <div class="detail-order-note"></div>
    <div class="detail-links" role="group" aria-label="Consultar o compartir esta pieza">
     <a id="detailContact" href="" target="_blank" rel="noopener" aria-label="Consultar por WhatsApp">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.5 11.5a8.5 8.5 0 0 1-12.7 7.4L4 20l1.1-3.7a8.5 8.5 0 1 1 15.4-4.8Z"/><path d="M8.5 12h7m-7-3h5"/></svg><span>WhatsApp</span>
     </a>
     <button type="button" id="sharePiece">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/></svg><span>Copiar enlace</span>
     </button>
     <p id="shareStatus" role="status"></p>
     <div id="shareFallback" hidden><label for="shareUrl">Enlace de esta pieza</label><input id="shareUrl" type="text" readonly></div>
    </div>
   </div>
  </div>`;
  detailFamily=family;
 }
 const contact=new URL($('#camicatContactWhatsApp').href),confirmedQuote=confirmedQuotePrice(p);
 const tone=variantLabel(p.colorName);
 contact.searchParams.set('text',confirmedQuote?`Hola, Camicat. Me interesa ${p.name}${tone&&!p.name.includes(tone)?' · '+tone:''} (${money(confirmedQuote)}). ¿Me confirman la disponibilidad${tone?' de este tono':''}? Gracias.`:`Hola, CamiCat. Me interesa ${p.name} (referencia ${p.id}). ¿Me pueden orientar? Gracias.`);
 $('#detailContact').href=contact.href;
 const limit=quantityLimit(p),sold=!limit;
 const stock=$('#productDetail .detail-stock');
 stock.textContent=confirmedQuote?'Disponibilidad por confirmar':sold?'Agotado':document.documentElement.dataset.catalogSource==='snapshot'?'Confirma disponibilidad con el taller':Number.isInteger(p.stock)?(p.stock===1?'Última unidad':p.stock+' unidades disponibles'):sharesQuotePhoto(p,related)?'Disponibilidad por confirmar':'Disponible';
 stock.dataset.available=String(!sold);
 const stone=detail.querySelector('.detail-stone');
 if(knownStone&&stone){const name=variantLabel(p.stoneName);stone.textContent=name?'Piedra: '+name:'';}
 const {material,dimensions,care,delivery}=productFacts(p),facts=detail.querySelector('.detail-known-facts');
 const details=[material&&'Material: '+material,dimensions&&'Medida: '+dimensions,care&&'Cuidados: '+care].filter(Boolean);
 const shipping=detail.querySelector('.detail-order-note');
 if(delivery)shipping.textContent='Entrega: '+delivery;
 else shipping.innerHTML='<span><b>Retiro gratis</b> en Requínoa</span><span><b>Despacho $4.000</b> en Rancagua y Machalí · otras comunas a confirmar</span>';
 facts.textContent=details.join(' · ');facts.hidden=!details.length;
 const note=detail.querySelector('.detail-note');
 const description=p.description.trim();
 const hasDescription=!!description&&!/^Pieza del taller Camicat, hecha a mano en Requínoa[.]/i.test(description);
 note.textContent=hasDescription?(description.length>160?description.slice(0,157).trimEnd()+'…':description):'';
 note.hidden=!hasDescription;
 const reference=Number.isInteger(p.referencePrice)&&p.referencePrice>0&&p.referencePrice<=99999999?p.referencePrice:0;
 detail.querySelector('.detail-price-value').textContent=p.price>0?money(p.price):reference?money(reference):'Precio por confirmar';
 detail.querySelector('.detail-price-tag').hidden=!(p.price===0&&reference)||!!confirmedQuote;
 const addButton=$('#detailAdd'),less=$('#detailQtyLess'),more=$('#detailQtyMore'),qty=$('#detailQuantity'),quantityNote=detail.querySelector('.detail-quantity-note');
 const remaining=Math.max(0,limit-(cart[id]||0));
 let quantity=remaining?Math.min(remaining,Math.max(1,previousQty||1)):0;
 const syncQuantity=()=>{
  qty.value=String(quantity);
  less.disabled=quantity<=1;more.disabled=quantity>=remaining;
 };
 syncQuantity();
 less.onclick=()=>{if(quantity>1){quantity--;syncQuantity();}};
 more.onclick=()=>{if(quantity<remaining){quantity++;syncQuantity();}};
 detail.querySelector('.detail-quantity').hidden=sold||!!confirmedQuote;
 quantityNote.hidden=sold||remaining>0||!!confirmedQuote;
 quantityNote.textContent=remaining?'':'Ya tienes el máximo de esta pieza en tu selección.';
 addButton.disabled=!confirmedQuote&&(sold||remaining===0);
 addButton.textContent=confirmedQuote?(tone?'Consultar este color':'Consultar disponibilidad'):sold?'Agotado':p.price===0?'Añadir a cotización':'Agregar al carrito';
 addButton.onclick=()=>{
  if(confirmedQuote){$('#detailContact').click();return;}
  if(!add(id,quantity,{notify:false}))return;
  dialog.close();openDialog('#cartDialog');
  $('#cartAddFeedback').textContent=`${quantity===1?'1 unidad añadida':quantity+' unidades añadidas'} ${p.price===0?'a tu cotización':'al carrito'}.`;
 };
 const caption=detail.querySelector('.catalog-variant-caption strong');
 if(caption)caption.textContent=variantLabel(p.colorName);
 detail.querySelectorAll('[data-detail-variant]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.detailVariant===id)));
 setDetailPhoto(p,p.image,sameFamily);
 renderProductGallery(p);
 if(!dialog.open)openDialog('#productDialog');
 if(!sameFamily)window.CamicatMeasurement?.product('jewelry_view',p.id,p.productType==='Anillos'?'Anillos':p.category);
 window.dispatchEvent(new CustomEvent('camicat:product-open',{detail:{id}}));
}
$('#productDetail').addEventListener('click',e=>{
 const button=e.target.closest('[data-detail-variant]');
 if(!button||button.getAttribute('aria-pressed')==='true')return;
 const p=products.find(v=>v.id===button.dataset.detailVariant);
 if(!p||!variantKey(p))return;
 selectCatalogVariant(p,$(`[data-card-variant="${p.id}"]`)?.closest('.product-card'));showProduct(p.id);
 window.CamicatMeasurement?.product('variant_select',p.id,p.productType==='Anillos'?'Anillos':p.category);
});
function setDetailPhoto(p,source,animate){
 const img=$('#productDetail .detail-photo img'),f=p.photoFrame;
 const isMain=source===p.image,framed=isMain&&f&&[f.x,f.y,f.zoom].every(Number.isFinite)&&f.x>=0&&f.x<=100&&f.y>=0&&f.y<=100&&f.zoom>=1&&f.zoom<=2;
 img.style.setProperty('--detail-frame-x',framed?f.x+'%':'50%');
 img.style.setProperty('--detail-frame-y',framed?f.y+'%':'50%');
 img.style.setProperty('--detail-frame-scale',framed?String(Math.min(f.zoom,1.2)):'1');
 img.alt=isMain?(p.imageAlt||p.name+' de Camicat'):p.name+' · otra vista';
 const changed=img.getAttribute('src')!==source;
 if(changed)img.src=source;
 if(changed&&animate&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  img.animate?.([{opacity:.65},{opacity:1}],{duration:220,easing:'ease-out'});
}
function renderProductGallery(p){
 const group=$('#productDetail .detail-gallery'),photos=detailPictures(p);
 group.replaceChildren();
 group.classList.toggle('is-placeholder',photos.length<2);
 group.setAttribute('aria-hidden',String(photos.length<2));
 if(photos.length<2)return;
 photos.forEach((src,i)=>{
  const b=document.createElement('button');b.type='button';b.setAttribute('aria-label','Ver fotografía '+(i+1));b.setAttribute('aria-pressed',String(i===0));
  const image=document.createElement('img');image.src=src;image.alt='';image.loading='lazy';b.append(image);
  b.onclick=()=>{setDetailPhoto(p,src,true);group.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));};
  group.append(b);
 });
}
function cartEntries(){return products.filter(p=>cart[p.id]).map(p=>({...p,qty:cart[p.id]}))}
function cartHasConflicts(items=cartEntries()){return items.some(p=>p.qty>quantityLimit(p));}
function total(){return cartEntries().reduce((s,p)=>s+p.qty*p.price,0)}
function cartNeedsQuote(items=cartEntries()){return items.some(p=>p.price===0);}
function priceReference(p){return p.price===0&&Number.isSafeInteger(p.referencePrice)&&p.referencePrice>0&&p.referencePrice<=2147483647?p.referencePrice:0;}
function confirmedQuotePrice(p){return p?.tag==='Consultar disponibilidad'?priceReference(p):0;}
function quoteCta(p){return confirmedQuotePrice(p)?'Consultar disponibilidad':'Cotizar';}
function quotePriceLabel(p){const amount=priceReference(p);return amount?money(amount)+(confirmedQuotePrice(p)?'':' referencial'):'Precio por confirmar';}
function cartLineTotal(p,qty=p.qty){return p.price>0?money(p.price*qty):priceReference(p)?money(priceReference(p)*qty)+(confirmedQuotePrice(p)?'':' ref.'):'Por cotizar';}
let lastCartRemoval=null;
function renderCart(){
 const items=cartEntries(),quote=cartNeedsQuote(items),count=items.reduce((sum,p)=>sum+p.qty,0);
 $('#cartCount').textContent=count;$('#mobileCartCount').textContent=count;$('#cartSelectionCount').textContent=count;
 $('#cartOpen').setAttribute('aria-label',`Abrir carrito: ${count} productos`);
 $('#cartBottom').hidden=items.length===0;$('#cartOptions').hidden=items.length===0;$('#cartBenefit').hidden=items.length===0;
 $('#cartItems').innerHTML=items.length?items.map(p=>`<article class="cart-line" data-cart-item="${escapeHtml(p.id)}"><img src="${p.image}" alt="${escapeHtml(p.name)}" width="80" height="108"><div class="cart-line-copy"><h3>${escapeHtml(p.name)}</h3><p>${p.price>0?money(p.price)+' c/u':quotePriceLabel(p)+(priceReference(p)?' c/u':'')}${quantityLimit(p)?'':' · No disponible'}</p><div class="qty"><button data-qty="${escapeHtml(p.id)}" data-step="-1" aria-label="Reducir cantidad de ${escapeHtml(p.name)}" ${p.qty===1||!quantityLimit(p)?'disabled':''}>−</button><input type="number" inputmode="numeric" min="1" max="${Math.max(1,quantityLimit(p))}" step="1" value="${p.qty}" ${quantityLimit(p)?'':'disabled'} data-cart-quantity="${escapeHtml(p.id)}" aria-label="Cantidad de ${escapeHtml(p.name)}"><button data-qty="${escapeHtml(p.id)}" data-step="1" aria-label="Aumentar cantidad de ${escapeHtml(p.name)}" ${p.qty>=quantityLimit(p)?'disabled':''}>+</button></div><button class="cart-save" data-cart-favorite="${escapeHtml(p.id)}" aria-label="${favorites.includes(p.id)?'Quitar de favoritos':'Guardar favorito'}: ${escapeHtml(p.name)}" aria-pressed="${favorites.includes(p.id)}">${uiIcon('heart',favorites.includes(p.id))}${favorites.includes(p.id)?'En tus favoritos':'Guardar favorito'}</button></div><div class="cart-line-actions"><b class="cart-line-total" aria-label="${p.price>0?'Total':'Estimación'} de ${escapeHtml(p.name)}: ${cartLineTotal(p)}">${cartLineTotal(p)}</b><button class="remove" data-remove="${escapeHtml(p.id)}" aria-label="Eliminar ${escapeHtml(p.name)}">${uiIcon('close')}</button></div></article>`).join(''):`<div class="cart-empty"><span>${uiIcon('bag')}</span><span class="eyebrow">TU PRÓXIMO FAVORITO TE ESPERA</span><h3>Un espacio para<br><em>lo que te encanta.</em></h3><p>Explora las piezas de Camicat y arma una selección muy tuya.</p><button class="button" id="emptyExplore">Descubrir la colección ${uiIcon('arrow-up-right')}</button></div>`;
 $('#subtotal').textContent=cartNeedsQuote()&&!total()?'Por cotizar':money(total());
 if($('#emptyExplore'))$('#emptyExplore').onclick=()=>{$('#cartDialog').close();$('#coleccion').scrollIntoView({behavior:typeof prefersReducedMotion==='function'&&prefersReducedMotion()?'auto':'smooth'})};
 const blocked=cartHasConflicts(items);$('#cartStockNotice').hidden=!blocked;$('#checkout').disabled=!items.length||blocked||quote;$('#checkout').hidden=quote;
 const quoteLink=$('#cartQuote');quoteLink.hidden=!quote||blocked;if(!quote||blocked)quoteLink.removeAttribute('href');
 $('#cartQuoteNotice').hidden=!quote;
 if(typeof renderCheckoutTotals==='function')renderCheckoutTotals();
}
function restoreCartControl(id,selector){const row=$$('[data-cart-item]').find(el=>el.dataset.cartItem===id);const control=row?.querySelector(selector);if(control&&!control.disabled)control.focus({preventScroll:true});else row?.querySelector('[data-cart-quantity]')?.focus({preventScroll:true});}
function announceCart(){$('#cartAddFeedback').textContent='';const count=cartEntries().reduce((sum,p)=>sum+p.qty,0);$('#cartLiveStatus').textContent=`${count} ${count===1?'pieza':'piezas'} en tu selección. ${cartNeedsQuote()?'Precio por confirmar.':`Total de productos: ${$('#cartTotal').textContent}.`}`;}
$('#cartOpen').onclick=()=>{renderCart();openDialog('#cartDialog')};
$('#cartDialog').addEventListener('close',()=>{$('#cartAddFeedback').textContent='';});
$('#cartItems').onclick=event=>{
 const button=event.target.closest('button');if(!button)return;
 if(button.dataset.qty){const id=button.dataset.qty,limit=quantityLimit(products.find(p=>p.id===id));if(!limit)return;cart[id]=Math.max(1,Math.min(limit,cart[id]+Number(button.dataset.step)));persistCart();restoreCartControl(id,`[data-step="${button.dataset.step}"]`);announceCart();}
 if(button.dataset.remove){const id=button.dataset.remove,p=products.find(p=>p.id===id);lastCartRemoval={id,quantity:cart[id]};delete cart[id];persistCart();$('#cartUndoMessage').textContent=`${p.name} se quitó de tu selección.`;$('#cartUndo').hidden=false;$('#cartUndoButton').focus();announceCart();}
 if(button.dataset.cartFavorite){const id=button.dataset.cartFavorite;favorite(id);renderCart();restoreCartControl(id,'[data-cart-favorite]');}
};
// Update valid typed quantities immediately without replacing the focused input.
$('#cartItems').addEventListener('input',event=>{
 const input=event.target.closest('[data-cart-quantity]');if(input)updateCartQuantity(input,false);
});
// Commit in place: replacing the input on blur used to swallow Tab and adjacent clicks.
function updateCartQuantity(input,commit){
 const value=Number(input.value),id=input.dataset.cartQuantity;
 const product=products.find(p=>p.id===id),limit=quantityLimit(product);
 const valid=input.value.trim()!==''&&Number.isInteger(value);
 if(!limit||!valid){if(commit)input.value=cart[id];return;}
 if(!commit&&(value<1||value>limit))return;
 const quantity=Math.min(limit,Math.max(1,value));
 if(commit)input.value=quantity;
 if(cart[id]===quantity)return;
 cart[id]=quantity;write('-cart',cart);$('#draftStatus').textContent='';
 const row=input.closest('[data-cart-item]');
 const lineTotal=row.querySelector('.cart-line-total');lineTotal.textContent=cartLineTotal(product,quantity);
 lineTotal.setAttribute('aria-label',`${product.price>0?'Total':'Estimación'} de ${product.name}: ${cartLineTotal(product,quantity)}`);
 row.querySelector('[data-step="-1"]').disabled=quantity===1;row.querySelector('[data-step="1"]').disabled=quantity>=limit;
 const count=cartEntries().reduce((sum,p)=>sum+p.qty,0);
 $('#cartCount').textContent=count;$('#mobileCartCount').textContent=count;$('#cartSelectionCount').textContent=count;$('#cartOpen').setAttribute('aria-label',`Abrir carrito: ${count} productos`);
 $('#subtotal').textContent=cartNeedsQuote()&&!total()?'Por cotizar':money(total());renderCheckoutTotals();announceCart();
}
$('#cartItems').addEventListener('change',event=>{
 const input=event.target.closest('[data-cart-quantity]');if(input)updateCartQuantity(input,true);
});
$('#cartUndoButton').onclick=()=>{
 if(!lastCartRemoval)return;
 const {id,quantity}=lastCartRemoval;
 if(!cartHasRoom(id)){$('#cartUndoMessage').textContent=CART_SELECTION_LIMIT_NOTE;return;}
 const limit=quantityLimit(products.find(p=>p.id===id));
 if(limit){cart[id]=Math.min(limit,(cart[id]||0)+quantity);persistCart();restoreCartControl(id,'[data-cart-quantity]');}
 lastCartRemoval=null;$('#cartUndo').hidden=true;announceCart();
};
$('#year').textContent=new Date().getFullYear();
function renderAdmin(){$('#adminList').innerHTML=products.map(p=>`<div class="admin-item"><img src="${p.image}" alt=""><div><strong>${escapeHtml(p.name)}</strong><small>${money(p.price)} · ${escapeHtml(p.category)}</small></div><div><button data-edit="${escapeHtml(p.id)}">Editar</button><button data-delete="${escapeHtml(p.id)}">Eliminar</button></div></div>`).join('')}
$('#adminOpen').hidden=true;

function resetForm(){$('#productForm').reset();$('#editId').value='';formImage='';$('#imagePreview').hidden=true;$('#formTitle').textContent='Agregar un producto'}
$('#resetForm').onclick=resetForm;
async function optimizeImage(file){if(file.size>10*1024*1024)throw Error('La foto debe pesar menos de 10 MB.');if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Usa una foto JPG, PNG o WebP.');const bitmap=await createImageBitmap(file);const scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();return canvas.toDataURL('image/webp',.83)}
$('#pImage').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{formImage=await optimizeImage(f);$('#imagePreview').src=formImage;$('#imagePreview').hidden=false;toast('Fotografía lista y optimizada')}catch(err){toast(err.message);e.target.value=''}};
$('#productForm').onsubmit=e=>{e.preventDefault();const id=$('#editId').value||`pieza-${Date.now()}`;const p={id,name:$('#pName').value.trim(),price:Number($('#pPrice').value),category:$('#pCategory').value,image:formImage,description:$('#pDescription').value.trim(),available:$('#pAvailable').checked,tag:'Hecho a mano'};if(!formImage){toast('Agrega una fotografía del producto');return}if(!validProduct(p)){toast('Revisa el nombre, precio y descripción');return}const index=products.findIndex(x=>x.id===id);const next=products.slice();if(index>=0)next[index]=p;else next.push(p);if(!write('-products',next))return;products=next;resetForm();renderAdmin();renderProducts();renderCart();toast('Producto guardado en este navegador')};
$('#adminList').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.edit){const p=products.find(p=>p.id===b.dataset.edit);$('#editId').value=p.id;$('#pName').value=p.name;$('#pPrice').value=p.price;$('#pCategory').value=p.category;$('#pDescription').value=p.description;$('#pAvailable').checked=p.available;formImage=p.image;$('#imagePreview').src=p.image;$('#imagePreview').hidden=false;$('#formTitle').textContent='Editar producto';$('#pName').focus()}if(b.dataset.delete){if(products.length===1){toast('Conserva al menos un producto en el catálogo.');return}const next=products.filter(p=>p.id!==b.dataset.delete);if(!write('-products',next))return;products=next;delete cart[b.dataset.delete];persistCart();renderAdmin();renderProducts();resetForm();toast('Producto eliminado de este catálogo de prueba')}};
$('#exportCatalog').onclick=()=>{const blob=new Blob([JSON.stringify({brand:'Camicat',prototype:true,version:1,products},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='camicat-catalogo-prototipo.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);toast('Copia del catálogo exportada')};
$('#importCatalog').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>5*1024*1024)throw Error('El archivo supera 5 MB.');const data=JSON.parse(await f.text());if(data.brand!=='Camicat'||!Array.isArray(data.products)||data.products.length<1||data.products.length>100||!data.products.every(validProduct)||new Set(data.products.map(p=>p.id)).size!==data.products.length)throw Error('El archivo no contiene un catálogo válido de Camicat.');if(!write('-products',data.products))return;products=data.products;cart={};persistCart();renderAdmin();renderProducts();resetForm();toast('Catálogo importado en este navegador')}catch(err){toast(err.message)}finally{e.target.value=''}};
renderProducts();renderCart();renderHighlights();
// Vitrina 2: regalos, presupuesto, combinaciones y publicaciones originales.
$('#maxPrice').oninput=e=>{maxPrice=Number(e.target.value);$('#budgetLabel').textContent=`Hasta ${money(maxPrice)}`;renderProducts()};
$('#budgetReset').onclick=()=>{maxPrice=Infinity;renderProducts();};
function setView(list,persist=true){if(persist)write('-catalog-list',list);$('#products').classList.toggle('list-mode',list);$('#gridView').classList.toggle('active',!list);$('#listView').classList.toggle('active',list);$('#gridView').setAttribute('aria-pressed',!list);$('#listView').setAttribute('aria-pressed',list)}
$('#gridView').onclick=()=>setView(false);$('#listView').onclick=()=>setView(true);setView(read('-catalog-list',false)===true,false);
$$('[data-feature]').forEach(b=>b.onclick=()=>{if(products.some(p=>p.id===b.dataset.feature))showProduct(b.dataset.feature);else toast('Esta pieza fue retirada del catálogo de prueba')});
$('#giftOpen2').onclick=()=>openDialog('#giftDialog');
$('#giftFind').onclick=()=>{filter=$('#giftCategory').value;maxPrice=Number($('#giftBudget').value);search='';$('#search').value='';$('#maxPrice').value=maxPrice;$('#budgetLabel').textContent=`Hasta ${money(maxPrice)}`;renderProducts();$('#giftDialog').close();$('#coleccion').scrollIntoView({behavior:'smooth'});toast('Estas piezas coinciden con tu búsqueda de regalo')};
$('#mobileFavorites').onclick=()=>$('#favoritesToggle').click();$('#mobileCart').onclick=()=>$('#cartOpen').click();$('#mobileGift').onclick=()=>openDialog('#giftDialog');$('#faqOpen').onclick=()=>openDialog('#faqDialog');
const stories=[
{title:'Flores de primavera',image:'assets/joya-12.webp',text:'Color, alegría y estilo en cada detalle. Una publicación original de Camicat para su colección de primavera.',url:'https://www.instagram.com/camicat_accesorios/reel/Ddu1ZsiuTNc/'},
{title:'Una idea sobre la mesa',image:'assets/joya-17.webp',text:'Herramientas, pequeñas flores y colores en la mesa de trabajo. Así se ve una parte del universo artesanal de Camicat.',url:'https://www.instagram.com/camicat_accesorios/reel/DcbgWIBRNof/'},
{title:'Nuestra técnica: alambrismo',image:'assets/joya-22.webp',text:'Camicat presenta su técnica de alambrismo en esta publicación: hilos que se transforman en flores de tonos dorados y plateados.',url:'https://www.instagram.com/camicat_accesorios/reel/DcJam3Xtd_k/'},
{title:'La resina también tiene su lugar',image:'assets/joya-15.webp',text:'Una de las publicaciones de Camicat dedicada a sus diseños en resina. Puedes ver la pieza en movimiento en el reel original.',url:'https://www.instagram.com/camicat_accesorios/reel/Dc6VUZcupEc/'}];
let currentStory=0;
function renderStory(){const s=stories[currentStory];$('#storyContent').innerHTML=`<div class="social-layout"><img src="${s.image}" alt="${escapeHtml(s.title)} · publicación original de Camicat"><div class="social-copy"><span class="eyebrow">@CAMICAT_ACCESORIOS · ${currentStory+1} / ${stories.length}</span><h2>${escapeHtml(s.title)}</h2><p>${escapeHtml(s.text)}</p><a class="button" href="${s.url}" target="_blank" rel="noopener">Ver reel original ${uiIcon('arrow-up-right')}</a><p class="muted" style="margin-top:15px">El video se reproduce en Instagram.</p><div class="social-controls"><button id="storyPrev" aria-label="Publicación anterior">${uiIcon('arrow-left')} Anterior</button><button id="storyNext" aria-label="Publicación siguiente">Siguiente ${uiIcon('arrow-right')}</button></div></div></div>`;$('#storyPrev').onclick=()=>{currentStory=(currentStory+stories.length-1)%stories.length;renderStory()};$('#storyNext').onclick=()=>{currentStory=(currentStory+1)%stories.length;renderStory()}}
$$('[data-story]').forEach(b=>b.onclick=()=>{currentStory=Number(b.dataset.story);renderStory();openDialog('#storyDialog')});
function mixOptions(){const available=products.filter(p=>p.available);const html=available.map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} · ${money(p.price)}</option>`).join('');$('#mixA').innerHTML=html;$('#mixB').innerHTML=html;if(available.length>1)$('#mixB').value=(available.find(p=>p.category==='Collares'&&p.id!==available[0].id)||available[1]).id;renderMix()}
function renderMix(){const a=products.find(p=>p.id===$('#mixA').value),b=products.find(p=>p.id===$('#mixB').value);const pair=[a,b].filter(Boolean);$('#mixPreview').innerHTML=pair.map(p=>`<figure><img src="${p.image}" alt="${escapeHtml(p.name)}"><figcaption>${escapeHtml(p.name)}<br>${money(p.price)} · referencial</figcaption></figure>`).join('');$('#mixTotal').textContent=money(pair.reduce((s,p)=>s+p.price,0));$('#mixAdd').disabled=pair.length<2||a.id===b.id;if(a&&b&&a.id===b.id)$('#mixTotal').textContent='Elige dos piezas diferentes'}
$('#mixOpen').onclick=()=>{mixOptions();openDialog('#mixDialog')};$('#mixA').onchange=$('#mixB').onchange=renderMix;
$('#mixAdd').onclick=()=>{const a=$('#mixA').value,b=$('#mixB').value;if(a===b||!canAdd(a)||!canAdd(b))return;add(a);add(b);$('#mixDialog').close();openDialog('#cartDialog')};
