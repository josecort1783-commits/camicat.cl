const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const settings=JSON.parse(fs.readFileSync('vercel.json'));
const headers=(source)=>Object.fromEntries(settings.headers.find(row=>row.source===source).headers.map(h=>[h.key.toLowerCase(),h.value]));
test('public store enforces same-origin scripts, expected application connections and anti-framing',()=>{
 const store=headers('/'),policy=store['content-security-policy'];
 assert.deepEqual(headers('/index.html'),store);
 assert.match(policy,/(?:^|; )script-src 'self'(?:;|$)/);
 assert.match(policy,/(?:^|; )connect-src 'self' https:\/\/wbqpcunyzvdvhaiduyem\.supabase\.co(?:;|$)/);
 assert.match(policy,/(?:^|; )frame-ancestors 'none'(?:;|$)/);
 assert.equal(store['content-security-policy-report-only'],undefined);
 assert.match(store['permissions-policy'],/camera=\(\)/);
});
test('admin, payment and tracking documents do not share their referrer or cache private views',()=>{
 for(const pattern of ['/admin/:path*','/pagar.html','/pedidos.html']){
  const actual=headers(pattern);
  assert.equal(actual['referrer-policy'],'no-referrer');
  assert.match(actual['cache-control'],/no-store/);
  assert.match(actual['x-robots-tag'],/noindex/);
  assert.match(actual['content-security-policy'],/frame-ancestors 'none'/);
 }
});
