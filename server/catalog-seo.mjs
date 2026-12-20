import { createHash } from 'node:crypto';
import { STORE_URL as origin, SUPABASE_URL as dataOrigin, SUPABASE_KEY as apiKey } from '../admin-src/src/config.js';
import { publicRoutePins } from './catalog-seo-pins.mjs';
const dataPath='/rest/v1/camicat_public_catalog?id=eq.main&select=revision,products';
const slugRE=/^[a-z][a-z0-9-]{1,98}$/;
const modelRE=/^modelo-[a-f0-9]{24}$/;
const savedRouteByFamily=new Map(publicRoutePins.map(([family,canonical])=>[family,canonical]));
const savedFamilyBySku=new Map(publicRoutePins.flatMap(([family,...skus])=>skus.map(sku=>[sku,family])));
const modelSlug=family=>'modelo-'+createHash('sha256').update(family).digest('hex').slice(0,24);
const categories={
 aros:['Aros','Aros hechos a mano en Requínoa','Explora aros artesanales de Requínoa: flores de alambre, corazones, argollas y otros diseños de CamiCat. Revisa las fotos y los colores disponibles.'],
 anillos:['Anillos','Anillos artesanales de Requínoa','Descubre los anillos hechos a mano de CamiCat en Requínoa. Compara sus tonos y consulta la medida antes de elegir.'],
 collares:['Collares','Collares hechos a mano en Requínoa','Explora los collares hechos a mano de CamiCat en Requínoa. Mira las fotos de los diseños con discos y consulta cómo queda el largo.'],
 pulseras:['Pulseras','Pulseras artesanales','Explora las pulseras de CamiCat y consulta al taller en Requínoa por sus colores y disponibilidad.'],
 otros:['Otros','Otros accesorios artesanales','Explora más accesorios hechos a mano en el taller CamiCat en Requínoa.'],
};
const categoryGuides={
 aros:['/aros-de-alambre.html','Cómo elegir aros de alambre','Mira la forma y el color de cada modelo. Si necesitas saber el largo o el peso, consulta al taller antes de elegir.'],
 anillos:['/joyas-personalizadas.html','Cómo encargar una joya','Confirma la medida y el tono del anillo con Juany antes de hacer tu pedido.'],
 collares:['/joyas-de-alambre-requinoa.html','Conoce el alambrismo de Requínoa','Para elegir un collar, compara la forma del colgante en las fotos y pregunta por el largo si no aparece en la ficha.']
};
function categoryHelp(slug){
 const guide=categoryGuides[slug];
 return guide?'<aside class="category-help" aria-label="Ayuda para elegir"><p>'+guide[2]+'</p><a href="'+guide[0]+'">'+guide[1]+'</a></aside>':'';
}
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean=(value,max=600)=>typeof value==='string'?value.trim().slice(0,max):'';
const normalize=name=>name.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const catOf=p=>{
 const slug=p.productType==='Anillos'?'anillos':normalize(clean(p.category,16));
 return Object.hasOwn(categories,slug)?slug:'';
};
const imgOf=path=>typeof path==='string'&&/^assets\/(?:joya-\d+|taller\/pieza-\d{2})\.webp$/.test(path)?'/'+path:
 typeof path==='string'&&/^https:\/\/wbqpcunyzvdvhaiduyem\.supabase\.co\/storage\/v1\/object\/public\/camicat-products\/[a-z0-9/-]+\.webp$/.test(path)?path:'';
const money=value=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0}).format(value);
const validMoney=value=>Number.isSafeInteger(value)&&value>0&&value<=99999999;
export async function readCatalog(){
 const response=await fetch(dataOrigin+dataPath,{headers:{apikey:apiKey},signal:AbortSignal.timeout(4500)});
 if(!response.ok)throw Error('Public catalogue unavailable');
 const [row]=await response.json();
 if(!Number.isSafeInteger(row?.revision)||row.revision<0)throw Error('Invalid public revision');
 return row.products;
}
function buildCatalog(rows){
 if(!Array.isArray(rows)||rows.length>300)throw Error('Invalid public catalogue');
 const products=new Map(),groups=new Map();
 for(const p of rows){
  if(p?.visible!==true)continue;
  const id=p.id,name=clean(p.name,90),category=catOf(p),image=imgOf(p.image);
  if(typeof id!=='string'||!slugRE.test(id)||modelRE.test(id)||!name||!category||!image||products.has(id))throw Error('Invalid public product');
  const group=clean(p.groupName,85),color=clean(p.colorName,85);
  const family=group&&color?category+'|'+normalize(group):id;
  const entry={id,name,category,image,color,group,family,description:clean(p.description),material:clean(p.material,180),dimensions:clean(p.dimensions,120),delivery:clean(p.delivery,300),stone:clean(p.stoneName,85),stock:p.stock,available:p.available===true,price:p.price,referencePrice:p.referencePrice,tag:clean(p.tag,60)};
  products.set(id,entry);
  if(!groups.has(family))groups.set(family,[]);
  groups.get(family).push(entry);
 }
 const candidates=new Map();
 for(const [family,variants] of groups){
  variants.sort((a,b)=>a.id<b.id?-1:1);
  const previous=savedRouteByFamily.has(family)?family:null;
  const historical=new Set(variants.map(p=>savedFamilyBySku.get(p.id)).filter(Boolean));
  const oldFamily=previous??(historical.size===1?[...historical][0]:null);
  if(!oldFamily||(oldFamily!==family&&groups.has(oldFamily)))continue;
  const pinned=savedRouteByFamily.get(oldFamily);
  if(products.has(pinned)&&products.get(pinned).family!==family)continue;
  if(!candidates.has(oldFamily))candidates.set(oldFamily,[]);
  candidates.get(oldFamily).push(family);
 }
 const retained=new Map([...candidates].filter(([,families])=>families.length===1).map(([oldFamily,[family]])=>[family,oldFamily]));
 const routes=new Map(),byFamily=new Map(),byHistoricalFamily=new Map();
 for(const [family,variants] of groups){
  const previous=retained.get(family),colored=family.includes('|');
  const identity=previous??family;
  const slug=(previous?savedRouteByFamily.get(previous):null)??(colored?modelSlug(family):variants[0].id);
  if(routes.has(slug)||(products.has(slug)&&products.get(slug).family!==family))throw Error('Conflicting public design route');
  const lead=variants.find(p=>p.id===slug)??variants.find(p=>p.available&&p.stock!==0)??variants[0];
  const design={identity,slug,variants,lead,colored};
  routes.set(slug,design);
  byFamily.set(family,design);
  if(previous)byHistoricalFamily.set(previous,design);
 }
 return {products,routes,byFamily,byHistoricalFamily};
}
const collection=slug=>'/categoria/'+slug;
const piece=p=>'/pieza/'+p.id;
const storefront=(slug='',id='')=>{
 const query=new URLSearchParams();
 if(slug)query.set('categoria',categories[slug][0]);
 if(id)query.set('pieza',id);
 return '/'+(query.size?'?'+query:'')+'#coleccion';
};
const imgAbs=path=>new URL(path,origin).href;
const specs=p=>[p.color&&['Color',p.color],p.material&&['Material',p.material],p.dimensions&&['Medida',p.dimensions],p.stone&&['Piedra',p.stone]].filter(Boolean);
const facts=p=>specs(p).length?'<dl>'+specs(p).map(([key,value])=>'<div><dt>'+escape(key)+'</dt><dd>'+escape(value)+'</dd></div>').join('')+'</dl>':'';
const nav=(slugs,slug='')=>'<nav aria-label="Categorías del catálogo">'+slugs.map(k=>'<a href="'+collection(k)+'"'+(k===slug?' aria-current="page"':'')+'>'+categories[k][0]+'</a>').join('')+'</nav>';
const breadcrumb=entries=>'<nav class="crumb" aria-label="Ruta de navegación"><a href="/">Inicio</a>'+entries.map(([text,url])=>'<span aria-hidden="true">/</span>'+(url?'<a href="'+url+'">'+escape(text)+'</a>':'<span aria-current="page">'+escape(text)+'</span>')).join('')+'</nav>';
const breadcrumbSchema=entries=>({'@type':'BreadcrumbList',itemListElement:[['Inicio','/'],...entries].map(([name,path],i)=>({'@type':'ListItem',position:i+1,name,item:origin+path}))});
function productSchema(p,groupId=''){
 const offer=validMoney(p.price)&&p.available&&Number.isSafeInteger(p.stock)&&p.stock>0?{offers:{'@type':'Offer',price:p.price,priceCurrency:'CLP',availability:'https://schema.org/InStock',url:origin+piece(p)}}:{};
 return {'@type':'Product','@id':origin+piece(p)+'#producto',url:origin+piece(p),name:p.name,image:[imgAbs(p.image)],...(p.description?{description:p.description}:{}),sku:p.id,category:categories[p.category][0],...(p.material?{material:p.material}:{}),brand:{'@type':'Brand',name:'CamiCat'},...(p.color?{color:p.color}:{}),...(groupId?{isVariantOf:{'@id':groupId}}:{}),...offer};
}
function designSchema(design){
 const {variants,lead,identity,slug,colored}=design;
 if(!colored&&variants.length===1)return productSchema(lead);
 const productGroupID=encodeURIComponent(identity);
 const groupId=origin+collection(lead.category)+'#modelo-'+productGroupID;
 return {'@type':'ProductGroup','@id':groupId,productGroupID,variesBy:['https://schema.org/color'],name:lead.group,url:origin+'/pieza/'+slug,image:[...new Set(variants.map(v=>imgAbs(v.image)))],brand:{'@type':'Brand',name:'CamiCat'},hasVariant:variants.map(p=>productSchema(p,groupId))};
}
function document({title,description,canonical,socialPath=canonical,image,body,noindex=false,schema=[],measurement=null}){
 const category=measurement?.sku?measurement.category:'';
 const prefix=category&&category!=='Otros'&&!normalize(title).split(/[^a-z]+/).some(word=>word===normalize(category)||word===normalize(category).replace(/(?:es|s)$/,''))?category+' · ':'';
 const local=category&&prefix.length+title.length<=34&&!/requínoa/i.test(title)?' | Requínoa':'';
 const fullTitle=prefix+title +local+' | CamiCat';
 const schemaText=schema.length?'<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':schema}).replace(/[<>&]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))+'</script>':'';
 // Leave disabled until the project owner verifies the Analytics plan and hosted script.
 const measurementProvider='off';
 const measurementScript=measurement&&!noindex?'<script src="/camicat-measurement.js?v=fichas-20261203" data-measurement-provider="'+measurementProvider+'" data-measurement-path="'+escape(measurement.path)+'" data-measurement-category="'+escape(measurement.category)+'"'+(measurement.sku?' data-measurement-sku="'+escape(measurement.sku)+'"':'')+' defer></script>':'';
 const measurementTag=measurementScript&&measurementProvider==='off'?'<template>'+measurementScript+'</template>':measurementScript;
 return '<!doctype html><html lang="es-CL"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(fullTitle)+'</title><meta name="description" content="'+escape(description)+'"><meta name="robots" content="'+(noindex?'noindex,follow':'index,follow,max-image-preview:large')+'">'+(canonical?'<link rel="canonical" href="'+origin+canonical+'"><meta property="og:url" content="'+origin+socialPath+'">':'')+'<meta property="og:type" content="website"><meta property="og:title" content="'+escape(fullTitle)+'"><meta property="og:description" content="'+escape(description)+'"><meta property="og:locale" content="es_CL">'+(image?'<meta property="og:image" content="'+escape(imgAbs(image))+'"><meta property="og:image:alt" content="'+escape(title)+'"><meta name="twitter:card" content="summary_large_image">':'')+'<link rel="stylesheet" href="/catalog-seo.css?v=alambrismo-20261206">'+schemaText+measurementTag+'</head><body><header><a href="/" class="brand"><img src="/assets/camicat-firma-v1.svg" width="125" alt="CamiCat Accesorios" height="51"></a><a href="/#coleccion">Tienda</a></header><main>'+body+'</main><footer><p>Joyas hechas a mano en Requínoa, Chile.</p><a href="/joyas-de-alambre-requinoa.html">Joyas de alambrismo en Requínoa</a><a href="/joyas-personalizadas.html">Joyas personalizadas</a></footer></body></html>';
}
function output(status,body,xml=false){
 return {status,body,headers:{
  'Content-Type':xml?'application/xml; charset=utf-8':'text/html; charset=utf-8',
  'Cache-Control':status===200?'public, max-age=0, must-revalidate':'no-store',
  ...(status===200?{'Vercel-CDN-Cache-Control':'public, s-maxage=90'}:{'X-Robots-Tag':'noindex, follow'}),
  'Content-Security-Policy':"default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' "+dataOrigin+"; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options':'nosniff',
 }};
}
function error(status,xml=false){
 const title=status===404?'Página no disponible':'Catálogo temporalmente no disponible';
 const description=status===404?'Esta categoría o pieza ya no está publicada.':'Inténtalo de nuevo en unos minutos.';
 const result=output(status,xml?'<error>'+title+'</error>':document({title,description,noindex:true,body:'<h1>'+title+'</h1><p>'+description+'</p><p><a href="/#coleccion">Explorar la tienda</a></p>'}),xml);
 if(status===503)result.headers['Retry-After']='120';
 return result;
}
export async function renderSeo(path,load=readCatalog){
 const match=/^\/(categoria|pieza)\/([a-z][a-z0-9-]{1,98})\/?$/.exec(path);
 const isSitemap=path==='/sitemap-catalogo.xml';
 if(!match&&!isSitemap)return error(404);
 if(match?.[1]==='categoria'&&!Object.hasOwn(categories,match[2]))return error(404);
 let products,routes,byFamily,byHistoricalFamily;
 try{({products,routes,byFamily,byHistoricalFamily}=buildCatalog(await load()));}catch{return error(503,isSitemap);}
 const designs=[...routes.values()];
 const designUrl=d=>'/pieza/'+d.slug;
 const designName=d=>d.colored?d.lead.group:d.lead.name;
 const slugs=Object.keys(categories).filter(k=>designs.some(d=>d.lead.category===k));
 if(isSitemap){
  const pages=new Map([
   ...slugs.map(slug=>[collection(slug),[]]),
   ...designs.map(d=>[designUrl(d),[...new Set([d.lead,...d.variants].map(p=>imgAbs(p.image)))].filter(src=>new URL(src).origin===origin)])
  ]);
  const xml=[...pages].sort(([a],[b])=>a.localeCompare(b)).map(([url,images])=>
   '  <url><loc>'+escape(origin+url)+'</loc>'+images.map(image=>'<image:image><image:loc>'+escape(image)+'</image:loc></image:image>').join('')+'</url>'
  );
  return output(200,'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n'+xml.join('\n')+'\n</urlset>\n',true);
 }
 const [,type,slug]=match;
 if(type==='categoria'){
  if(!slugs.includes(slug))return error(404);
  const [,title,description]=categories[slug],entries=[[title,collection(slug)]];
  const items=designs.filter(d=>d.lead.category===slug);
  const cards=items.map((d,i)=>{
   const {lead:p,variants:family}=d,name=designName(d);
   return '<li><a href="'+designUrl(d)+'"><img src="'+escape(p.image)+'" alt="'+escape(name)+'" width="240" height="280" decoding="async" '+(i?'loading="lazy"':'fetchpriority="high"')+'><span>'+escape(name)+'</span></a>'+(family.length>1?'<small>'+family.length+' variantes publicadas</small>':'')+'</li>';
  }).join('');
  return output(200,document({title,description,canonical:collection(slug),image:items[0].lead.image,measurement:{path:collection(slug),category:categories[slug][0]},
   body:breadcrumb([[title]])+'<h1>'+title+'</h1><p>'+description+'</p>'+nav(slugs,slug)+'<ul class="grid">'+cards+'</ul>'+categoryHelp(slug)+'<p><a class="cta" href="'+storefront(slug)+'">Explorar en la tienda</a></p>',
   schema:[breadcrumbSchema(entries),{'@type':'CollectionPage',name:title,url:origin+collection(slug),mainEntity:{'@type':'ItemList',itemListElement:items.map((d,i)=>({'@type':'ListItem',position:i+1,url:origin+designUrl(d)}))}}]}));
 }
 const selected=products.get(slug),design=routes.get(slug)??(selected&&byFamily.get(selected.family));
 if(!design){
  const archive=byHistoricalFamily.get(savedFamilyBySku.get(slug));
  if(archive)return {status:308,body:'',headers:{Location:designUrl(archive),'Cache-Control':'no-store'}};
  return error(404);
 }
 const p=selected??design.lead,family=design.variants,related=designs.filter(d=>d!==design&&d.lead.category===p.category);
 // Prefer matching materials and stones, then rotate ties to vary links between pages.
 const rank=d=>Number(Boolean(p.material&&d.lead.material===p.material))+Number(Boolean(p.stone&&d.lead.stone===p.stone));
 const start=related.filter(d=>designs.indexOf(d)<designs.indexOf(design)).length;
 related.push(...related.splice(0,start));
 related.sort((a,b)=>rank(b)-rank(a)).splice(4);
 const requested='/pieza/'+slug;
 const title=slug===design.slug?designName(design):p.name;
 const details=[p.dimensions&&'Medida: '+p.dimensions, p.material&&'Material: '+p.material, p.stone&&'Piedra: '+p.stone];
 const summary=p.description||((p.color?'Tono '+p.color+'. ':'')+'Joya artesanal de CamiCat en Requínoa, Chile.');
 const colors=design.colored&&slug===design.slug?[...new Set(family.map(v=>v.color))]:[];
 const tones=colors.length>1&&colors.length<=4?'Colores: '+colors.join(', '):'';
 const snippet=[title,...details.filter(Boolean),tones,summary].filter(Boolean).map(part=>part.trim().replace(/[.]+$/,'')).join('. ');
 const description=snippet.length>159?snippet.slice(0,159).replace(/\s+\S*$/,'').replace(/[.,;:]+$/,'')+'…':snippet+(/[.!?]$/.test(snippet)?'':'.');
 const entries=[[categories[p.category][0],collection(p.category)],[title,requested]];
 const more=related.length?'<section><h2>Más '+categories[p.category][0].toLowerCase()+'</h2><ul>'+related.map(d=>'<li><a href="'+designUrl(d)+'">'+escape(designName(d))+'</a></li>').join('')+'</ul></section>':'';
 const variants=design.colored?'<h2>Colores publicados</h2><ul class="tones">'+family.map(v=>'<li><a href="'+piece(v)+'"'+(v===selected?' aria-current="page"':'')+'>'+escape(v.color)+'</a></li>').join('')+'</ul>':'';
 const confirmedQuote=p.price===0&&p.tag==='Consultar disponibilidad'&&validMoney(p.referencePrice);
 const pricing=validMoney(p.price)?money(p.price):validMoney(p.referencePrice)?money(p.referencePrice)+(confirmedQuote?'':' referencial'):'Precio por confirmar';
 const stockLabel=confirmedQuote?'Disponibilidad por confirmar':!p.available||p.stock===0?'Pieza no disponible por ahora.':!Number.isSafeInteger(p.stock)||p.stock<0?'Consulta disponibilidad en el taller.':p.stock===1?'Última unidad disponible':p.stock+' unidades disponibles';
 const retired=!selected&&!modelRE.test(slug);
 const colorNotice=retired?'<p>El color anterior de este enlace ya no está publicado. Revisa los colores actuales del diseño.</p>':'';
 const canChoose=p.available&&p.stock!==0;
 const needsQuote=!validMoney(p.price);
 const action=confirmedQuote||!canChoose?'Ver detalles en la tienda':needsQuote?(design.colored?'Elegir color y cotizar':'Elegir y cotizar'):'Ver esta pieza en la tienda';
 const delivery=p.delivery?escape(p.delivery):'Retiro gratis en Requínoa · Rancagua y Machalí $4.000 · otras comunas por confirmar.';
 const quoteNote=confirmedQuote?'<p class="quote-note">Confirma con el taller si esta pieza está disponible antes de hacer tu pedido.</p>':canChoose&&needsQuote?'<p class="quote-note">Camicat te confirma el total antes de pagar. Cotizar no genera un cobro.</p>':'';
 const whatsapp=new URL('https://wa.me/56979647238');
 if(confirmedQuote)whatsapp.searchParams.set('text','Hola, Camicat. Me interesa '+p.name+(p.color&&!p.name.includes(p.color)?' · '+p.color:'')+' ('+money(p.referencePrice)+'). ¿Me confirman la disponibilidad?');
 else whatsapp.searchParams.set('text','Hola, Camicat. Quisiera cotizar '+p.name+' (referencia '+p.id+'). ¿Me confirman el total y la entrega?');
 const directQuote=confirmedQuote||(canChoose&&needsQuote)?'<a class="quote-direct" href="'+escape(whatsapp.href)+'" target="_blank" rel="noopener noreferrer">'+(confirmedQuote?'Consultar disponibilidad por WhatsApp':'Consultar por WhatsApp')+'</a>':'';
 return output(200,document({title,description,canonical:designUrl(design),socialPath:requested,image:p.image,measurement:{path:requested,category:categories[p.category][0],sku:p.id},
  body:breadcrumb([[categories[p.category][0],collection(p.category)],[title]])+'<article class="detail"><img src="'+escape(p.image)+'" alt="'+escape(p.name)+'" width="360" height="480" fetchpriority="high" decoding="async"><div><h1>'+escape(title)+'</h1><p class="price">'+escape(pricing)+'</p>'+colorNotice+(p.description?'<p>'+escape(p.description)+'</p>':'')+facts(p)+variants+'<p>'+escape(stockLabel)+'</p><p class="detail-delivery"><strong>Entrega:</strong> '+delivery+'</p>'+quoteNote+'<div class="listing-actions"><a class="cta" href="'+escape(storefront(p.category,p.id))+'">'+escape(action)+'</a>'+directQuote+'</div></div></article>'+categoryHelp(p.category)+more+nav(slugs,p.category),
  schema:[breadcrumbSchema(entries),designSchema(design)]}));
}
