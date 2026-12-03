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
const schema=html=>JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1])['@graph'];

test('SSR category contains real anchors, one family, a breadcrumb, canonical and active navigation without JavaScript',async()=>{
 const {status,body}=await render('/categoria/aros');
 assert.equal(status,200);
 assert.match(body,/<h1>Aros hechos a mano<\/h1>/);
 assert.match(body,/<a href="\/pieza\/aro-azul">/);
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
 assert.match(body,/rel="canonical" href="https:\/\/www\.camicat\.cl\/pieza\/aro-azul"/);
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
 assert.equal(group.url,'https://www.camicat.cl/pieza/aro-azul');
 assert.deepEqual(group.variesBy,['https://schema.org/color']);
 assert.equal(group.hasVariant.length,2);
 assert.equal(group.hasVariant[1].color,'Verde');
 assert.equal(group.hasVariant[1].isVariantOf['@id'],group['@id']);
 assert.ok(group.hasVariant.every(v=>v.offers===undefined));
 const otherGroup=schema((await render('/pieza/aro-azul')).body)[1];
 assert.deepEqual(group,otherGroup);
 assert.equal(schema((await renderSeo('/pieza/aro-azul',()=>[{...base,price:12000,stock:2}])).body)[1].offers.price,12000);
});

test('sitemap canonical-only, private and empty categories genuinely 404; outage returns retryable 503',async()=>{
 const {status,headers,body}=await render('/sitemap-catalogo.xml');
 assert.equal(status,200);
 assert.match(headers['Content-Type'],/^application\/xml/);
 assert.match(body,/pieza\/aro-azul/);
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
 assert.equal(schema(result.body)[1].description,'Texto </script> y & marca');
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
