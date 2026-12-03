import { renderSeo } from '../server/catalog-seo.mjs';

const token=/^[a-z][a-z0-9-]{1,98}$/;
export default {
 async fetch(request){
  if(request.method!=='GET'&&request.method!=='HEAD'){
   return new Response(null,{status:405,headers:{Allow:'GET, HEAD','Cache-Control':'no-store'}});
  }
  const url=new URL(request.url), query=url.searchParams;
  const kind=query.get('kind'),slug=query.get('slug');
  const requested=!/^\/api\/catalog-seo\/?$/.test(url.pathname)?url.pathname:kind==='sitemap'?'/sitemap-catalogo.xml':
   (kind==='categoria'||kind==='pieza')&&slug&&token.test(slug)?'/'+kind+'/'+slug:url.pathname;
  const page=await renderSeo(requested);
  return new Response(request.method==='HEAD'?null:page.body,{status:page.status,headers:page.headers});
 },
};
