'use strict';
(()=>{
 const dialog=document.querySelector('#jewel3DDialog'),host=document.querySelector('#threeCanvas'),stage=document.querySelector('#threeStage'),status=document.querySelector('#threeStatus');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const desktopMotion=matchMedia('(min-width:761px) and (hover:hover) and (pointer:fine)');
 const descriptions={earrings:['Aros de alambre','Modelo ilustrativo de aros de alambre. Gíralo para observar sus curvas y el volumen de los pétalos.'],necklace:['Collar con colgante','Una cadena de eslabones y un colgante modelados para explorar su forma. Los materiales son ilustrativos.'],bracelet:['Pulsera de cuentas','Explora el recorrido de las cuentas y las uniones de alambre. Modelo ilustrativo, sin medidas comerciales.'],ring:['Anillo de alambre','Un tejido de alambre sobre cuentas de color, inspirado en las fotografías del taller. Es una aproximación de la forma, no un escaneo del producto.']};
 let api=null,loading=null,current='earrings',auto=false,frame=0,dragging=false,inlineVisible=false,contextLost=false;
 const inlineMount=document.querySelector('#studioCanvasMount'),inlineWindow=document.querySelector('#studioWindow'),inlineStatus=document.querySelector('#studioStatus'),inlineTurn=document.querySelector('#studioTurn'),dialogMount=host.parentNode;
 const canDraw=()=>!contextLost&&(dialog.open||(inlineVisible&&inlineMount?.contains(host)&&!document.querySelector('dialog[open]')));
 function syncInline(){if(!inlineTurn)return;inlineTurn.disabled=false;inlineTurn.setAttribute('aria-pressed',String(auto));inlineTurn.textContent=auto?'Pausar giro':api?'Girar pieza':'Explorar la forma';}
 function mountInline(){if(inlineMount&&!dialog.open&&host.parentNode!==inlineMount){inlineMount.append(host);resize();}}
 const pointers=new Map();let lastPinch=0,selectionTimer=0;
 function setAuto(value){auto=value;document.querySelector('#threeRotate').setAttribute('aria-pressed',String(auto));document.querySelector('#threeRotate').textContent=auto?'Pausar giro automático':'Activar giro automático';syncInline();if(auto)render();}
 let lastDraw=0;
 function render(){if(!api||!canDraw()||document.hidden)return;if(!frame)frame=requestAnimationFrame(draw);}
 function draw(now){frame=0;if(!api||!canDraw()||document.hidden)return;const elapsed=Math.min((now-lastDraw)/1000,.05);if(api.renderer.isFallback&&now-lastDraw<40){render();return;}lastDraw=now;if(auto&&!dragging)api.root.rotation.y+=elapsed*.42;api.renderer.render(api.scene,api.camera);if(auto&&!dragging)render();}
 function zoom(factor){if(!api)return;api.zoom=Math.max(.58,Math.min(1.8,api.zoom*factor));api.camera.position.z=api.fit*api.zoom;render();}
 let canvasWidth=0,canvasHeight=0;
 function resize(){if(!api)return;const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;if(w!==canvasWidth||h!==canvasHeight){canvasWidth=w;canvasHeight=h;api.renderer.setSize(w,h,false);}api.camera.aspect=w/h;api.fit=api.fitDistance(api.radius||2.4,api.camera.aspect);api.camera.position.z=api.fit*api.zoom;api.camera.updateProjectionMatrix();render();}
 function reset(){if(!api)return;api.root.rotation.set(.14,-.25,0);api.zoom=1;api.fit=api.fitDistance(api.radius||2.4,api.camera.aspect);api.camera.position.set(0,0,api.fit);api.camera.lookAt(0,0,0);render();}
 function disposeGroup(group){group.traverse(o=>{if(o.isMesh){o.geometry.dispose();}});}
 function choose(name){if(!descriptions[name])return;current=name;document.querySelectorAll('[data-three-piece]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.threePiece===name)));document.querySelector('#threePieceName').textContent=descriptions[name][0];document.querySelector('#threePieceDescription').textContent=descriptions[name][1];document.querySelectorAll('[data-three-preview]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.threePreview===name)));const inlineName=document.querySelector('#studioPieceName');if(inlineName)inlineName.textContent=descriptions[name][0];host.setAttribute('aria-label',`${descriptions[name][0]}, joya conceptual 3D. Arrastra o usa las flechas para girar; más y menos para acercar.`);if(api){api.root.children.forEach(disposeGroup);api.root.clear();const model=api.make(name);const bounds=new api.T.Box3().setFromObject(model),center=bounds.getCenter(new api.T.Vector3());model.position.sub(center);api.radius=bounds.getBoundingSphere(new api.T.Sphere()).radius;api.root.add(model);reset();if(!reduced.matches&&dialog.open){stage.classList.remove('is-selecting');clearTimeout(selectionTimer);requestAnimationFrame(()=>{stage.classList.add('is-selecting');selectionTimer=setTimeout(()=>stage.classList.remove('is-selecting'),420);});}} }
 async function init(){
  const [T,{RoomEnvironment},{jewelryFitDistance}]=await Promise.all([import('./vendor/three.module.js'),import('./vendor/RoomEnvironment.js'),import('./jewel-view-math.mjs')]);
  let renderer;try{renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});}catch{const {CanvasJewelRenderer}=await import('./vendor/CanvasJewelRenderer.js');renderer=new CanvasJewelRenderer(T);}renderer.setPixelRatio(Math.min(devicePixelRatio,desktopMotion.matches?2:1.5));renderer.setClearColor(0x000000,0);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.1,100),root=new T.Group();scene.add(root);
  if(!renderer.isFallback){const room=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer),env=pmrem.fromScene(room,.04);scene.environment=env.texture;room.dispose();pmrem.dispose();}
  scene.add(new T.HemisphereLight(0xfffbef,0x65775c,1.5));const key=new T.DirectionalLight(0xfff3da,3.3);key.position.set(-3,4,5);scene.add(key);const rim=new T.DirectionalLight(0xe7f4e8,2);rim.position.set(4,1,-3);scene.add(rim);
  const {createJewelryModels}=await import('./jewel-models.mjs?v=20261202');const {make,gold,jade,jadeLight,gem}=createJewelryModels(T);
  api={T,renderer,scene,camera,root,make,gold,jade,jadeLight,gem,fitDistance:jewelryFitDistance,radius:2.4,fit:8,zoom:1};host.append(renderer.domElement);host.dataset.renderMode=renderer.isFallback?'canvas':'webgl';renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;cancelAnimationFrame(frame);frame=0;status.hidden=false;status.textContent='La vista 3D está pausada. Recarga la página para volver a explorar.';if(inlineStatus)inlineStatus.textContent=status.textContent;});renderer.domElement.addEventListener('webglcontextrestored',()=>{contextLost=false;status.hidden=true;if(inlineStatus)inlineStatus.textContent='';resize();});new ResizeObserver(resize).observe(host);status.hidden=true;choose(current);resize();document.querySelectorAll('.three-controls button,.three-angles button,[data-three-metal],#threeRotate').forEach(b=>b.disabled=false);if(inlineWindow)inlineWindow.classList.add('has-model');if(inlineStatus)inlineStatus.textContent='';syncInline();
 }
 async function ensure(){
  if(!loading){if(inlineStatus)inlineStatus.textContent='Preparando la vista 3D…';
   loading=init().then(()=>true).catch(()=>{loading=null;status.hidden=false;status.textContent='La vista 3D no está disponible. Puedes seguir explorando las fotografías del catálogo.';if(inlineStatus)inlineStatus.textContent=status.textContent;return false;});}
  return loading;
 }
 document.querySelector('#openJewel3D').addEventListener('click',async()=>{dialogMount.prepend(host);dialog.showModal();document.body.classList.add('modal-open');setAuto(false);await ensure();resize();});
 if(inlineMount){
  inlineTurn.disabled=false;
  inlineTurn.onclick=async()=>{inlineVisible=true;mountInline();if(await ensure()){resize();setAuto(!auto);}};
  document.querySelectorAll('[data-three-preview]').forEach(b=>b.onclick=async()=>{setAuto(false);current=b.dataset.threePreview;inlineVisible=true;mountInline();choose(current);if(await ensure()){choose(current);resize();}});
  if(typeof IntersectionObserver==='function')new IntersectionObserver(([entry])=>{
   inlineVisible=entry.isIntersecting&&entry.intersectionRatio>=.12;
   if(!inlineVisible){cancelAnimationFrame(frame);frame=0;return;}
   mountInline();
   // Touch screens keep the lighter static illustration until the shopper asks for 3D.
   if(!api&&desktopMotion.matches&&!reduced.matches&&!navigator.connection?.saveData)
    void ensure().then(()=>{if(inlineVisible){mountInline();resize();}});
   else render();
  },{threshold:[0,.12]}).observe(inlineMount);
 }
 document.querySelectorAll('[data-three-piece]').forEach(b=>b.addEventListener('click',()=>choose(b.dataset.threePiece)));
 document.querySelectorAll('[data-three-angle]').forEach(b=>b.onclick=()=>{if(!api)return;setAuto(false);api.root.rotation.set(.08,b.dataset.threeAngle==='front'?0:Math.PI/2,0);render();});
 document.querySelectorAll('[data-three-metal]').forEach(b=>b.onclick=()=>{if(!api)return;const silver=b.dataset.threeMetal==='silver';api.gold.color.setHex(silver?0xc4d3d4:0xd9ab4c);document.querySelectorAll('[data-three-metal]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.threeMetal===b.dataset.threeMetal)));render();});
 document.querySelectorAll('[data-three-stone]').forEach(b=>b.onclick=()=>{if(!api)return;const colours={green:[0x267851,0x73a575],turquoise:[0x269c9d,0x82c5be],pink:[0xac3875,0xd983ac]},c=colours[b.dataset.threeStone];api.gem.color.setHex(c[0]);api.jade.color.setHex(c[0]);api.jadeLight.color.setHex(c[1]);document.querySelectorAll('[data-three-stone]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));render();});
 document.querySelector('#threeZoomIn').onclick=()=>zoom(.88);document.querySelector('#threeZoomOut').onclick=()=>zoom(1.14);document.querySelector('#threeReset').onclick=reset;document.querySelector('#threeRotate').onclick=()=>setAuto(!auto);
 host.addEventListener('pointerdown',e=>{
  if(!api)return;
  const inlineTouch=!dialog.open&&e.pointerType==='touch';
  if(inlineTouch&&pointers.size)return; // Preserve native pinch/zoom on the storefront.
  if(!inlineTouch){
   setAuto(false);host.focus({preventScroll:true});host.classList.add('is-interacting');
   host.setPointerCapture(e.pointerId);dragging=true;
  }
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,waiting:inlineTouch});lastPinch=0;
 });
 host.addEventListener('pointermove',e=>{
  const old=pointers.get(e.pointerId);if(!api||!old)return;
  const dx=e.clientX-old.x,dy=e.clientY-old.y;
  if(old.waiting){
   if(Math.abs(dx)<8||Math.abs(dx)<=Math.abs(dy)*1.2)return;
   setAuto(false);dragging=true;
  }
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===1){api.root.rotation.y+=dx*.011;api.root.rotation.x=Math.max(-Math.PI,Math.min(Math.PI,api.root.rotation.x+dy*.009));}
  else{const [a,b]=[...pointers.values()],dist=Math.hypot(a.x-b.x,a.y-b.y);if(lastPinch&&dist)zoom(lastPinch/dist);lastPinch=dist;}
  render();
 });
 function release(e){pointers.delete(e.pointerId);lastPinch=0;dragging=pointers.size>0;if(!dragging)host.classList.remove('is-interacting');render();}host.addEventListener('pointerup',release);host.addEventListener('pointercancel',release);host.addEventListener('lostpointercapture',release);
 host.addEventListener('wheel',e=>{if(!api||!dialog.open)return;e.preventDefault();zoom(Math.exp(Math.max(-100,Math.min(100,e.deltaY))*.002));},{passive:false});host.addEventListener('keydown',e=>{if(!api)return;const key=e.key;if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-','Home'].includes(key))return;e.preventDefault();if(key==='ArrowLeft')api.root.rotation.y-=.15;if(key==='ArrowRight')api.root.rotation.y+=.15;if(key==='ArrowUp')api.root.rotation.x-=.15;if(key==='ArrowDown')api.root.rotation.x+=.15;if(key==='+'||key==='=')zoom(.88);if(key==='-')zoom(1.14);if(key==='Home')reset();render();});
 dialog.addEventListener('close',()=>{setAuto(false);cancelAnimationFrame(frame);frame=0;pointers.clear();dragging=false;host.classList.remove('is-interacting');mountInline();render();});document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);frame=0;}else render();});reduced.addEventListener('change',()=>{if(reduced.matches)setAuto(false);});document.querySelector('#openJewel3D').disabled=false;document.addEventListener('close',()=>render(),true);
})();
