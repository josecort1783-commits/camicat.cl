const {test}=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'),fs=require('node:fs');
test('Back from product details restores the recorded catalog scroll after the modal closes',()=>{
 const events=new Map(),frames=new Map(),dialogEvents=new Map(), scrollCalls=[];
 let raf=0,shown,invalidations=0;
 const previous={camicatProduct:'taller-abanico-claro',camicatY:882}, parent={camicatY:882};
 const history={state:previous,scrollRestoration:'auto',replaceState(s){this.state=s},back(){}};
 const section={dataset:{camicatPage:'inicio'},hidden:false};
 const dialog={open:true,addEventListener(name,fn){dialogEvents.set(name,fn)},close(){this.open=false;dialogEvents.get('close')?.();}};
 const controls={'#siteMenu':{},'#pageWayfinding':{},'#pageCurrentLabel':{setAttribute(){}},'#productDialog':dialog};
 const window={scrollY:882,addEventListener(name,fn){events.set(name,fn)},scrollTo({top,behavior}){this.scrollY=top;scrollCalls.push([top,behavior]);}};
 const getContext=()=>({
   document:{querySelectorAll(){return [section]},querySelector(s){return controls[s]},documentElement:{dataset:{}},title:'Camicat',addEventListener(){},getElementById(){}},
   history, location:{hash:'#coleccion',search:''}, window, URLSearchParams, uiIcon:()=>'',
   requestAnimationFrame(fn){const id=++raf;frames.set(id,fn);return id},cancelAnimationFrame(id){frames.delete(id)},
   invalidateScrollGeometry(){invalidations++},showProduct(id){shown=id;dialog.open=true},
 });
 vm.runInNewContext(fs.readFileSync('public/camicat-pages.js','utf8'),getContext());
 frames.clear(); // skip the normal first hash scroll
 history.state=parent;
 // Restore the actual history sequence: a card click pushes a new entry.
 history.pushState=function(s){this.state=s};
 events.get('camicat:product-open')({detail:{id:previous.camicatProduct}});
 history.state=parent;
 events.get('popstate')({state:parent});
 assert.equal(dialog.open,false);
 window.scrollY=325; // browser restores focus to the original document control
 assert.equal(frames.size,1);
 [...frames.values()][0]();
 assert.deepEqual(scrollCalls,[[882,'instant']]);
 assert.equal(window.scrollY,882);
 assert.equal(invalidations,1);
 events.get('popstate')({state:previous});
 assert.equal(shown,previous.camicatProduct);
});
