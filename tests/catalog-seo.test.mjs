import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import handler from '../api/catalog-seo.mjs';
import { renderSeo } from '../server/catalog-seo.mjs';

const base={id:'aro-azul',name:'Aros de flor azul',category:'Aros',visible:true,available:true,stock:null,price:0,referencePrice:12000,image:'assets/taller/pieza-31.webp',groupName:'Aros de flor',colorName:'Azul',description:'Hechos a mano en Requínoa.'};
const rows=[base,{...base,id:'aro-verde',name:'Aros de flor verde',colorName:'Verde'},{...base,id:'anillo-rayado',name:'Anillo rayado',category:'Otros',productType:'Anillos',groupName:'',colorName:'',referencePrice:15000},{...base,id:'collar-oculto',category:'Collares',visible:false}];
const render=path=>renderSeo(path,()=>rows);
const route=html=>html.match(/rel="canonical" href="https:\/\/www\.camicat\.cl(\/pieza\/modelo-[a-f0-9]{24})"/)[1];
const schema=html=>JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1])['@graph'];

test('SSR category contains real anchors, one family, a breadcrumb, canonical and active navigation without JavaScript',async()=>{
 const {status,body}=await render('/categoria/aros');
 assert.equal(status,200);
 assert.match(body,/<h1>Aros hechos a mano<\/h1>/);
 assert.match(body,/<a href="\/pieza\/modelo-[a-f0-9]{24}">/);
 assert.doesNotMatch(body,/aro-verde|\/categoria\/pulseras|\/categoria\/collares/);
 assert.match(body,/rel="canonical" href="https:\/\/www\.camicat\.cl\/categoria\/aros"/);
 assert.match(body,/href="\/\?categoria=Aros#coleccion"/);
 assert.match(body,/href="\/categoria\/aros" aria-current="page"/);
 assert.equal(schema(body)[0]['@type'],'BreadcrumbList');
 assert.equal(schema(body)[1].mainEntity.itemListElement.length,1);
 assert.match((await render('/categoria/anillos')).body,/Anillo rayado/);
});

test('exact colour route has native product CTA, canonical group and no structured Offer for estimates',async()=>{
 const {status,body}=await render('/pieza/aro-verde');
 assert.equal(status,200);
 assert.match(body,/<h1>Aros de flor verde<\/h1>/);
 assert.match(body,/referencial/);
 assert.match(body,/href="\/\?categoria=Aros&amp;pieza=aro-verde#coleccion"/);
 const master=route(body);
 assert.match(body,/href="\/pieza\/aro-verde" aria-current="page">Verde/);
 assert.match(body,/property="og:url" content="https:\/\/www\.camicat\.cl\/pieza\/aro-verde"/);
 assert.match(body,/property="og:image" content="https:\/\/www\.camicat\.cl\/assets\/taller\/pieza-31\.webp"/);
 assert.doesNotMatch(body,/<dt>Medida<\/dt>/);
 const measured=await renderSeo('/pieza/aro-azul',()=>[{...base,dimensions:'3 cm'}]);
 assert.match(measured.body,/<dt>Medida<\/dt><dd>3 cm<\/dd>/);
 assert.match(measured.body,/name="description" content="[^"]*Medida: 3 cm/);
 const group=schema(body)[1];
 assert.equal(group['@type'],'ProductGroup');
 assert.equal(group.productGroupID,'aros%7Caros%20de%20flor');
 assert.equal(group.url,'https://www.camicat.cl'+master);
 assert.deepEqual(group.variesBy,['https://schema.org/color']);
 assert.equal(group.hasVariant.length,2);
 assert.equal(group.hasVariant[1].color,'Verde');
 assert.equal(group.hasVariant[1].isVariantOf['@id'],group['@id']);
 assert.ok(group.hasVariant.every(v=>v.offers===undefined));
 const masterPage=await render(master);
 assert.equal(masterPage.status,200);
 assert.equal(route(masterPage.body),master);
 const otherGroup=schema(masterPage.body)[1];
 assert.deepEqual(group,otherGroup);
 assert.equal(schema((await renderSeo('/pieza/aro-azul',()=>[{...base,price:12000,stock:2}])).body)[1].hasVariant[0].offers.price,12000);
});

test('sitemap canonical-only, private and empty categories genuinely 404; outage returns retryable 503',async()=>{
 const {status,headers,body}=await render('/sitemap-catalogo.xml');
 assert.equal(status,200);
 assert.match(headers['Content-Type'],/^application\/xml/);
 assert.match(body,/pieza\/modelo-[a-f0-9]{24}/);
 assert.match(body,/categoria\/anillos/);
 assert.doesNotMatch(body,/aro-verde|pulseras|collar-oculto|admin|pedidos|pagar/);
 for(const path of ['/categoria/pulseras','/pieza/collar-oculto','/categoria/inventada','/pieza/desconocida']){
  const result=await render(path);
  assert.equal(result.status,404);
  assert.equal(result.headers['X-Robots-Tag'],'noindex, follow');
 }
 const busy=await renderSeo('/sitemap-catalogo.xml',()=>{throw Error()});
 assert.equal(busy.status,503);
 assert.equal(busy.headers['Retry-After'],'120');
 assert.equal(busy.headers['Cache-Control'],'no-store');
});
test('renderer escapes display and JSON-LD fields and does not fetch off-site product images',async()=>{
 const attacked={...base,name:'Aros <b>nuevos</b>',description:'Texto </script> y & marca'};
 const result=await renderSeo('/pieza/aro-azul',()=>[attacked]);
 assert.equal(result.status,200);
 assert.match(result.body,/&lt;b&gt;nuevos&lt;\/b&gt;/);
 assert.match(result.body,/Texto &lt;\/script&gt; y &amp; marca/);
 assert.equal(schema(result.body)[1].hasVariant[0].description,'Texto </script> y & marca');
 assert.equal((await renderSeo('/pieza/aro-azul',()=>[{...base,image:'https://example.com/p.jpg'}])).status,503);
});
test('HTTP adapter serves mapped routes/HEAD with correct content type and rejects unsupported methods',async t=>{
 const remoteFetch=globalThis.fetch;
 globalThis.fetch=(url,opts)=>{
  if(String(url).startsWith('https://wbqpcunyzvdvhaiduyem.supabase.co/')) {
   assert.ok(opts.headers.apikey.startsWith('sb_publishable_'));
   return Promise.resolve(Response.json([{revision:11,products:rows}]));
  }
  return remoteFetch(url,opts);
 };
 const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
 const robots=await readFile(new URL('../public/robots.txt',import.meta.url),'utf8');
 assert.match(robots,/Sitemap: https:\/\/www\.camicat\.cl\/sitemap-catalogo\.xml/);
 const srv=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const redir=config.redirects.find(rule=>rule.source===url.pathname);
  if(redir){res.writeHead(redir.permanent?308:307,{Location:redir.destination+url.search});return res.end();}
  for(const rule of config.rewrites){
   const route=rule.source.replace(/:slug/,'([^/]+)').replace(/\.xml$/,'\\.xml');
   const match=new RegExp('^'+route+'$').exec(url.pathname);
   if(match&&rule.destination.startsWith('/api/catalog-seo')){
    const routed=rule.destination.replace(':slug',match[1]||'');
    const response=await handler.fetch(new Request(new URL(routed,'http://localhost'),{method:req.method}));
    res.writeHead(response.status,Object.fromEntries(response.headers)).end(await response.text());
    return;
   }
  }
  res.writeHead(404).end();
 }).listen(0,'127.0.0.1');
 t.after(()=>{globalThis.fetch=remoteFetch;srv.close();});
 await once(srv,'listening');
 const home='http://127.0.0.1:'+srv.address().port;
 for(const path of ['/categoria/anillos','/pieza/aro-verde','/sitemap-catalogo.xml']){
  const page=await fetch(home+path);
  assert.equal(page.status,200);
  assert.ok((await page.text()).length>100);
  assert.equal(page.headers.get('x-robots-tag'),null);
  const head=await fetch(home+path,{method:'HEAD'});
  assert.equal(head.status,200);
  assert.equal(await head.text(),'');
 }
 assert.equal((await fetch(home+'/categoria/pulseras')).status,404);
 assert.equal((await fetch(home+'/pieza/aro-verde',{method:'POST'})).status,405);
 const alias=await fetch(home+'/index.html?pieza=aro-verde',{redirect:'manual'});
 assert.equal(alias.status,308);
 assert.equal(alias.headers.get('location'),'/?pieza=aro-verde');
});

test('published canonical survives earlier SKU, sold-out or retired main colour; retired variant redirects only while its design lives',async()=>{
 const blue={...base,id:'taller-anillo-azul',name:'Anillo enrejado azul',productType:'Anillos',groupName:'Anillos enrejados',colorName:'Azul'};
 const pink={...blue,id:'taller-anillo-rosado',name:'Anillo enrejado rosado',colorName:'Rosado'};
 const earlier={...blue,id:'anillo-almendra',name:'Anillo enrejado almendra',colorName:'Almendra'};
 const greenPath='/pieza/taller-anillo-verde', canonical='/pieza/taller-anillo-azul';
 for(const state of [[blue,pink],[earlier,pink,blue],[{...blue,stock:0,available:false},pink],[pink],[earlier,pink,{...blue,visible:false}]]){
  const load=()=>state;
  const group=await renderSeo(canonical,load);
  assert.equal(group.status,200);
  assert.equal(schema(group.body)[1].url,'https://www.camicat.cl'+canonical);
  const exact=await renderSeo('/pieza/taller-anillo-rosado',load);
  assert.match(exact.body,/rel="canonical" href="https:\/\/www\.camicat\.cl\/pieza\/taller-anillo-azul"/);
  const category=await renderSeo('/categoria/anillos',load);
  assert.match(category.body,/href="\/pieza\/taller-anillo-azul"/);
  const sitemap=await renderSeo('/sitemap-catalogo.xml',load);
  assert.match(sitemap.body,/pieza\/taller-anillo-azul<\/loc>/);
  assert.doesNotMatch(sitemap.body,/pieza\/(?:anillo-almendra|taller-anillo-rosado)<\/loc>/);
  assert.equal((await renderSeo(greenPath,load)).headers.Location,canonical);
  assert.equal((await renderSeo(greenPath,load)).status,308);
  if(!state.some(p=>p.id===blue.id&&p.visible)){
   assert.match(group.body,/El color anterior de este enlace ya no está publicado/);
   assert.ok(!schema(group.body)[1].hasVariant.some(v=>v.sku===blue.id));
  }
 }
 const empty=await renderSeo(greenPath,()=>[]);
 assert.equal(empty.status,404);
 assert.equal(empty.headers.Location,undefined);
 const restored=await renderSeo(greenPath,()=>[blue,{...blue,id:'taller-anillo-verde',colorName:'Verde'}]);
 assert.equal(restored.status,200);
 const renamed=await renderSeo(canonical,()=>[{...pink,groupName:'Nuevos anillos enrejados'}]);
 assert.equal(schema(renamed.body)[1].productGroupID,'anillos%7Canillos%20enrejados');
 assert.equal(renamed.status,200);
});

test('new design routes do not depend on SKU order or availability; unknown removed colours are 404',async()=>{
 const original=await render('/pieza/aro-azul');
 const design=route(original.body);
 for(const load of [()=>[rows[1]],()=>[rows[1],{...base,id:'aro-amarillo'}],()=>[{...rows[1],available:false,stock:0}]]){
  const group=await renderSeo(design,load);
  assert.equal(group.status,200);
  assert.equal(route(group.body),design);
  assert.equal(route((await renderSeo('/pieza/aro-verde',load)).body),design);
 }
 assert.equal((await renderSeo('/pieza/aro-azul',()=>[rows[1]])).status,404);
 const none=await renderSeo(design,()=>[]);
 assert.equal(none.status,404);
});

test('public product detail reports the configured stock even when the price stays referential',async()=>{
 const {body}=await renderSeo('/pieza/aro-azul',()=>[{...base,stock:2}]);
 assert.match(body,/2 unidades disponibles/);
 assert.match(body,/referencial/);
 assert.doesNotMatch(body,/"offers"/);
 const sold=await renderSeo('/pieza/aro-azul',()=>[{...base,stock:0}]);
 assert.match(sold.body,/Pieza no disponible por ahora/);
});

test('shared listing shows delivery and makes quote distinct from a priced product',async()=>{
 const missingPrice=await render('/pieza/aro-verde');
 assert.match(missingPrice.body,/Elegir color y cotizar/);
 assert.match(missingPrice.body,/Cotizar no genera un cobro/);
 assert.match(missingPrice.body,/Retiro gratis en Requínoa · Rancagua y Machalí \$4\.000 · otras comunas por confirmar/);
 assert.doesNotMatch(missingPrice.body,/"offers"/);
 const fixedPrice=await renderSeo('/pieza/aro-azul',()=>[{...base,stock:5,price:12000,delivery:'Retiro <especial>'}]);
 assert.match(fixedPrice.body,/Retiro &lt;especial&gt;/);
 assert.match(fixedPrice.body,/Ver esta pieza en la tienda/);
 assert.doesNotMatch(fixedPrice.body,/cotizar|Cotizar no genera/);
});

test('the homepage fallback links directly to the exact piece and direct contact does not require JavaScript',async()=>{
 const text=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
 const seed=JSON.parse(text.match(/id="catalogSeed">(.*?)<\/script>/s)[1]);
 const initial=text.slice(text.indexOf('id="products"'),text.indexOf('id="empty"'));
 const keys=[...initial.matchAll(/href="\/pieza\/([a-z][a-z0-9-]{1,98})" class="quick-add"/g)].map(m=>m[1]);
 assert.equal(new Set(keys).size,16);
 for(const key of keys){
  const page=await renderSeo('/pieza/'+key,()=>seed);
  assert.equal(page.status,200,key);
  const href=page.body.match(/class="quote-direct" href="([^"]+)"/)?.[1];
  assert.ok(href,key);
  const url=new URL(href.replace(/&amp;/g,'&'));
  assert.equal(url.hostname,'wa.me');
  assert.ok(url.searchParams.get('text').includes('referencia '+key),key);
  assert.match(page.body,/Cotizar no genera un cobro/);
 }
 const paid=await renderSeo('/pieza/aro-azul',()=>[{...base,stock:5,price:12000}]);
 assert.doesNotMatch(paid.body,/quote-direct/);
});

test('image sitemap groups distinct hosted variant photos under the canonical design',async()=>{
 const {body}=await render('/sitemap-catalogo.xml');
 assert.match(body,/xmlns:image="http:\/\/www.google.com\/schemas\/sitemap-image\/1.1"/);
 assert.match(body,/<loc>https:\/\/www.camicat.cl\/pieza\/modelo-[a-f0-9]{24}<\/loc><image:image><image:loc>https:\/\/www.camicat.cl\/assets\/taller\/pieza-31.webp<\/image:loc><\/image:image>/);
 assert.equal((body.match(/<image:loc>/g)||[]).length,2);
 const extra=await renderSeo('/sitemap-catalogo.xml',()=>[base,{...base,id:'aro-verde',name:'Aros de flor verde',colorName:'Verde',image:'assets/taller/pieza-32.webp'},{...base,id:'oculto',image:'assets/taller/pieza-99.webp',visible:false}]);
 assert.match(extra.body,/pieza-31\.webp.*pieza-32\.webp/);
 assert.doesNotMatch(extra.body,/\/pieza\/aro-verde|pieza-99/);
 const hosted=await renderSeo('/sitemap-catalogo.xml',()=>[{...base,image:'https://wbqpcunyzvdvhaiduyem.supabase.co/storage/v1/object/public/camicat-products/aro.webp'}]);
 assert.equal(hosted.status,200);
 assert.doesNotMatch(hosted.body,/supabase|<image:loc>/);
});

test('category gives relevant reading and metadata only uses catalog facts',async()=>{
 const category=await render('/categoria/aros');
 assert.match(category.body,/<a href="\/aros-de-alambre.html">Cómo elegir aros de alambre<\/a>/);
 const piece=await renderSeo('/pieza/aro-azul',()=>[{...base,material:'Cobre',dimensions:'3 cm',description:''}]);
 assert.match(piece.body,/name="description" content="Aros de flor azul. Medida: 3 cm. Material: Cobre. Tono Azul\./);
 assert.doesNotMatch(piece.body,/"offers"/);
});

test('confirmed consultation-only variants show the real price without advertising a purchasable offer',async()=>{
 const consult={...base,tag:'Consultar disponibilidad',price:0,referencePrice:14000,available:false,stock:0};
 const result=await renderSeo('/pieza/aro-azul',()=>[consult]);
 assert.match(result.body,/<p class="price">\$14\.000<\/p>/);
 assert.match(result.body,/Disponibilidad por confirmar/);
 assert.match(result.body,/Consultar disponibilidad por WhatsApp/);
 assert.doesNotMatch(result.body,/referencial|Pieza no disponible por ahora|Elegir color y cotizar/);
 assert.equal(schema(result.body)[1].hasVariant[0].offers,undefined);
 const message=new URL(result.body.match(/class="quote-direct" href="([^"]+)"/)[1]).searchParams.get('text');
 assert.match(message,/Aros de flor azul/);
 assert.match(message,/\$14\.000/);
 assert.match(message,/disponibilidad/);
});
