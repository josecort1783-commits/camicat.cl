const test=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{JSDOM}=require('jsdom');
test('Novedades places latest real batches first, keeps color groups, and preserves search and price',()=>{
 const dom=new JSDOM(readFileSync('public/index.html','utf8'),{url:'https://www.camicat.cl/',runScripts:'outside-only'});
 const w=dom.window,d=w.document;
 try{
  const seed=d.querySelector('#catalogSeed'),rows=JSON.parse(seed.textContent),fixtures={
   'taller-anillo-rosado':{source:'taller-20261201',name:'Anillo enrejado rosado',groupName:'Anillos enrejados',colorName:'Rosado',price:0,referencePrice:10000},
   'taller-anillo-azul':{source:'taller-20261205',name:'Anillo enrejado azul',groupName:'Anillos enrejados',colorName:'Azul',price:0,referencePrice:20000},
   'taller-anillo-verde':{source:'taller-20261201',name:'Anillo enrejado verde',groupName:'Anillos enrejados',colorName:'Verde',price:0,referencePrice:16000},
   'taller-flor-rosada':{source:'taller-20261203',name:'Flor rosada',price:0,referencePrice:9000},
   'taller-gota-azul':{source:'taller-20261203',name:'Gota azul',groupName:'',colorName:'',price:0,referencePrice:7500},
   'taller-flor-plateada':{source:'taller-20261399',name:'Flor plateada',price:0,referencePrice:8000},
  };
  const selected=rows.filter(p=>fixtures[p.id]).map(p=>({...p,...fixtures[p.id]}));
  seed.textContent=JSON.stringify(selected);
  w.structuredClone=structuredClone;
  w.eval(readFileSync('public/app.js','utf8'));
  const sort=d.querySelector('#sort'),ids=()=>[...d.querySelectorAll('#products h3 button')].map(b=>b.dataset.view);
  assert.equal(sort.value,'featured');
  assert.equal(sort.getAttribute('aria-label'),'Ordenar productos');
  assert.equal([...sort.options].find(o=>o.value==='newest').text,'Novedades');
  sort.value='newest';
  sort.dispatchEvent(new w.Event('change'));
  assert.deepEqual(ids(),['taller-anillo-azul','taller-gota-azul','taller-flor-rosada','taller-flor-plateada']);
  assert.equal(d.querySelectorAll('#products h3').length,4);
  assert.deepEqual([...d.querySelectorAll('#products [data-card-variant]')].map(b=>b.dataset.cardVariant),['taller-anillo-rosado','taller-anillo-azul','taller-anillo-verde']);
  const search=d.querySelector('#search'),budget=d.querySelector('#maxPrice');
  search.value='enrejado';search.dispatchEvent(new w.Event('input'));
  budget.value='15000';budget.dispatchEvent(new w.Event('input'));
  assert.equal(sort.value,'newest');
  assert.equal(search.value,'enrejado');
  assert.equal(budget.value,'15000');
  assert.deepEqual(ids(),['taller-anillo-rosado']);
  assert.equal(d.querySelector('#resultCount').textContent,'1 pieza');
 }finally{dom.window.close();}
});
