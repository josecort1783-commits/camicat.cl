const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{JSDOM}=require('jsdom');
test('return to catalogue filters restores focus and keeps an expanded filter and sort selection',()=>{
 const dom=new JSDOM(readFileSync('public/index.html','utf8'),{url:'https://www.camicat.cl/',runScripts:'outside-only'});
 const w=dom.window,d=w.document;
 try{
  w.structuredClone=structuredClone;
  const scroll=[];
  w.HTMLElement.prototype.scrollIntoView=function(options){scroll.push({element:this,options});};
  for(const file of ['app.js','navigation.js'])new (require('node:vm').Script)(readFileSync('public/'+file,'utf8')).runInContext(dom.getInternalVMContext());
  const panel=d.querySelector('#filterPanel'),sort=d.querySelector('#sort'),available=d.querySelector('#availableOnly');
  panel.open=true;available.checked=true;available.dispatchEvent(new w.Event('change'));
  sort.value='newest';sort.dispatchEvent(new w.Event('change'));
  d.querySelector('#catalogReturnFilters').click();
  assert.equal(panel.open,true);
  assert.equal(available.checked,true);
  assert.equal(sort.value,'newest');
  assert.equal(d.activeElement,panel.querySelector('summary'));
  assert.equal(scroll.at(-1).element,d.querySelector('.shop-sidebar'));
  assert.equal(scroll.at(-1).options.behavior,'instant');
 }finally{dom.window.close();}
});
