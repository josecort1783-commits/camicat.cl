import { STORE_URL as origin, SUPABASE_URL as dataOrigin, SUPABASE_KEY as apiKey } from '../admin-src/src/config.js';
const dataPath='/rest/v1/camicat_public_catalog?id=eq.main&select=revision,products';
const slugRE=/^[a-z][a-z0-9-]{1,98}$/;
const categories={
 aros:['Aros','Aros hechos a mano','Explora los aros artesanales de CamiCat en Requínoa. Elige una pieza y consulta sus colores y disponibilidad.'],
 anillos:['Anillos','Anillos artesanales','Descubre los anillos de CamiCat, hechos a mano en Requínoa. Revisa los tonos publicados de cada diseño.'],
 collares:['Collares','Collares artesanales','Encuentra los collares hechos a mano por CamiCat en Requínoa y consulta los detalles de tu favorito.'],
 pulseras:['Pulseras','Pulseras artesanales','Explora las pulseras de CamiCat y consulta al taller en Requínoa por sus colores y disponibilidad.'],
 otros:['Otros','Otros accesorios artesanales','Explora más accesorios hechos a mano en el taller CamiCat en Requínoa.'],
};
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
  if(typeof id!=='string'||!slugRE.test(id)||!name||!category||!image||products.has(id))throw Error('Invalid public product');
  const group=clean(p.groupName,85),color=clean(p.colorName,85);
  const family=group&&color?category+'|'+normalize(group):id;
  const entry={id,name,category,image,color,group,family,description:clean(p.description),material:clean(p.material,180),dimensions:clean(p.dimensions,120),stone:clean(p.stoneName,85),stock:p.stock,available:p.available===true,price:p.price,referencePrice:p.referencePrice};
  products.set(id,entry);
  if(!groups.has(family))groups.set(family,[]);
  groups.get(family).push(entry);
 }
 for(const variants of groups.values())variants.sort((a,b)=>a.id<b.id?-1:1);
 return {products,groups};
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
 return {'@type':'Product','@id':origin+piece(p)+'#producto',url:origin+piece(p),name:p.name,image:[imgAbs(p.image)],...(p.description?{description:p.description}:{}),sku:p.id,brand:{'@type':'Brand',name:'CamiCat'},...(p.color?{color:p.color}:{}),...(groupId?{isVariantOf:{'@id':groupId}}:{}),...offer};
}
function designSchema(family){
 if(family.length===1)return productSchema(family[0]);
 const leader=family[0],productGroupID=encodeURIComponent(leader.family);
 const groupId=origin+collection(leader.category)+'#modelo-'+productGroupID;
 return {'@type':'ProductGroup','@id':groupId,productGroupID,variesBy:['https://schema.org/color'],name:leader.group,url:origin+piece(leader),image:[imgAbs(leader.image)],brand:{'@type':'Brand',name:'CamiCat'},hasVariant:family.map(p=>productSchema(p,groupId))};
}
function document({title,description,canonical,socialPath=canonical,image,body,noindex=false,schema=[]}){
 const fullTitle=title+' | CamiCat';
 const schemaText=schema.length?'<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':schema}).replace(/[<>&]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))+'</script>':'';
 return '<!doctype html><html lang="es-CL"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(fullTitle)+'</title><meta name="description" content="'+escape(description)+'"><meta name="robots" content="'+(noindex?'noindex,follow':'index,follow,max-image-preview:large')+'">'+(canonical?'<link rel="canonical" href="'+origin+canonical+'"><meta property="og:url" content="'+origin+socialPath+'">':'')+'<meta property="og:type" content="website"><meta property="og:title" content="'+escape(fullTitle)+'"><meta property="og:description" content="'+escape(description)+'"><meta property="og:locale" content="es_CL">'+(image?'<meta property="og:image" content="'+escape(imgAbs(image))+'">':'')+'<link rel="stylesheet" href="/catalog-seo.css">'+schemaText+'</head><body><header><a href="/" class="brand"><img src="/assets/camicat-wordmark.webp" width="125" height="42" alt="CamiCat Accesorios"></a><a href="/#coleccion">Tienda</a></header><main>'+body+'</main><footer><p>Joyas hechas a mano en Requínoa, Chile.</p><a href="/joyas-de-alambre-requinoa.html">Conoce el taller</a><a href="/joyas-personalizadas.html">Joyas personalizadas</a></footer></body></html>';
}
function output(status,body,xml=false){
 return {status,body,headers:{
  'Content-Type':xml?'application/xml; charset=utf-8':'text/html; charset=utf-8',
  'Cache-Control':status===200?'public, max-age=0, must-revalidate':'no-store',
  ...(status===200?{'Vercel-CDN-Cache-Control':'public, s-maxage=90'}:{'X-Robots-Tag':'noindex, follow'}),
  'Content-Security-Policy':"default-src 'none'; style-src 'self'; img-src 'self' "+dataOrigin+"; base-uri 'none'; frame-ancestors 'none'",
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
 let groups,products;
 try{({groups,products}=buildCatalog(await load()));}catch{return error(503,isSitemap);}
 const leaders=[...groups.values()].map(v=>v[0]);
 const slugs=Object.keys(categories).filter(k=>leaders.some(p=>p.category===k));
 if(isSitemap){
  const paths=[...slugs.map(collection),...leaders.map(piece)].sort();
  return output(200,'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+paths.map(p=>'  <url><loc>'+origin+p+'</loc></url>').join('\n')+'\n</urlset>\n',true);
 }
 const [,type,slug]=match;
 if(type==='categoria'){
  if(!slugs.includes(slug))return error(404);
  const [,title,description]=categories[slug],entries=[[title,collection(slug)]];
  const items=leaders.filter(p=>p.category===slug);
  const cards=items.map((p,i)=>{
   const family=groups.get(p.family),name=family.length>1?p.group:p.name;
   return '<li><a href="'+piece(p)+'"><img src="'+escape(p.image)+'" alt="'+escape(name)+'" width="240" height="280" decoding="async" '+(i?'loading="lazy"':'fetchpriority="high"')+'><span>'+escape(name)+'</span></a>'+(family.length>1?'<small>'+family.length+' variantes publicadas</small>':'')+'</li>';
  }).join('');
  return output(200,document({title,description,canonical:collection(slug),image:items[0].image,
   body:breadcrumb([[title]])+'<h1>'+title+'</h1><p>'+description+'</p>'+nav(slugs,slug)+'<ul class="grid">'+cards+'</ul><p><a class="cta" href="'+storefront(slug)+'">Explorar en la tienda</a></p>',
   schema:[breadcrumbSchema(entries),{'@type':'CollectionPage',name:title,url:origin+collection(slug),mainEntity:{'@type':'ItemList',itemListElement:items.map((p,i)=>({'@type':'ListItem',position:i+1,url:origin+piece(p)}))}}]}));
 }
 const p=products.get(slug);
 if(!p)return error(404);
 const family=groups.get(p.family),leader=family[0],related=leaders.filter(v=>v.category===p.category&&v.family!==p.family).slice(0,4);
 const title=p===leader&&family.length>1?p.group:p.name;
 const description=(title+'. '+(p.dimensions?'Medida: '+p.dimensions+'. ':'')+(p.description||'Joya artesanal de CamiCat hecha en Requínoa, Chile. Consulta sus detalles y disponibilidad en el taller.')).slice(0,159);
 const entries=[[categories[p.category][0],collection(p.category)],[title,piece(p)]];
 const more=related.length?'<section><h2>Más '+categories[p.category][0].toLowerCase()+'</h2><ul>'+related.map(v=>'<li><a href="'+piece(v)+'">'+escape(groups.get(v.family).length>1?v.group:v.name)+'</a></li>').join('')+'</ul></section>':'';
 const variants=family.length>1?'<h2>Colores publicados</h2><ul class="tones">'+family.map(v=>'<li><a href="'+piece(v)+'"'+(v===p?' aria-current="page"':'')+'>'+escape(v.color)+'</a></li>').join('')+'</ul>':'';
 const pricing=validMoney(p.price)?money(p.price):validMoney(p.referencePrice)?money(p.referencePrice)+' referencial':'Precio por confirmar';
 return output(200,document({title,description,canonical:piece(leader),socialPath:piece(p),image:p.image,
  body:breadcrumb([[categories[p.category][0],collection(p.category)],[title]])+'<article class="detail"><img src="'+escape(p.image)+'" alt="'+escape(p.name)+'" width="360" height="480" fetchpriority="high" decoding="async"><div><h1>'+escape(title)+'</h1><p class="price">'+escape(pricing)+'</p>'+(p.description?'<p>'+escape(p.description)+'</p>':'')+facts(p)+variants+'<p>'+(!p.available||p.stock===0?'Pieza no disponible por ahora.':'Consulta disponibilidad en el taller.')+'</p><p><a class="cta" href="'+escape(storefront(p.category,p.id))+'">Ver esta pieza en la tienda</a></p></div></article>'+more+nav(slugs,p.category),
  schema:[breadcrumbSchema(entries),designSchema(family)]}));
}
