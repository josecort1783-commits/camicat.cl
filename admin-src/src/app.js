import {createOnboarding} from './onboarding.js';
import {showPasswordReset} from './reset-view.js';
import {recoveryRequest,recoveryMessage} from './recovery.js';
import {createStaffSecurity} from './security.js';
import {createOrders} from './orders.js';
import {createPayments} from './payments.js';
import { createAgenda } from './agenda.js';
import rawSeed from './seed.json';
import {validCatalog,validProduct,normalizeSeed,changeCount,sameProduct,productState,isFeatured,showsInFeatures,featureLimit,money,uniqueId,escapeHtml as esc} from './model.js';
import {client,checkAccess,loadCatalog,publishCatalog} from './cloud.js';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const agenda=createAgenda(client);
const orders=createOrders(client);
const webpayTests=createPayments(client);
const security=createStaffSecurity(client);
const staffOnly=document.body.hasAttribute('data-staff-panel');
const resetting=staffOnly&&showPasswordReset();
const onboarding=createOnboarding({canOpen:()=>!staffOnly||document.body.dataset.staffPanel==='open'});
const freshLogin=staffOnly&&new URLSearchParams(location.search).get('restablecida')==='1';
if(staffOnly){
 $('#staffLogin').disabled=false;
 const setStaffView=(recovery,focus=true)=>{
  $('#loginForm').hidden=recovery;
  $('#staffLoginHint').hidden=recovery;
  $('#staffRecoveryForm').hidden=!recovery;
  $('#connectionTitle').textContent=recovery?'Crea o recupera tu contraseña':'Iniciar sesión';
  if(focus)(recovery?$('#staffRecoveryEmail'):$('#loginEmail')).focus();
 };
 $('#staffLogin').onclick=()=>{setStaffView(false,false);open('#connectionDialog');$('#loginEmail').focus();};
 $('#staffReset').onclick=()=>{
  $('#staffRecoveryEmail').value=$('#loginEmail').value.trim();
  setStaffView(true);
 };
 $('#staffBackLogin').onclick=()=>{
  $('#loginEmail').value=$('#staffRecoveryEmail').value.trim();
  setStaffView(false);
 };
 $('#staffRecoveryForm').onsubmit=async e=>{
  e.preventDefault();
  const field=$('#staffRecoveryEmail'),button=$('#staffRequestLink'),status=$('#staffResetStatus');
  if(button.disabled||!field.reportValidity())return;
  button.disabled=true;
  status.textContent='Solicitando enlace…';
  status.dataset.kind='pending';
  try{
   const {error}=await recoveryRequest(field.value);
   if(error)throw error;
   status.textContent='Solicitud recibida. Si el correo tiene acceso, recibirás un enlace, no un código. Revisa también Spam y Promociones.';
   status.dataset.kind='success';
  }catch(error){
   status.dataset.kind='error';
   status.textContent=recoveryMessage(error);
  }finally{button.disabled=false;}
 };
 $('#staffPasswordForm').onsubmit=async e=>{
  e.preventDefault();
  const button=e.currentTarget.querySelector('button');
  const input=$('#staffPassword'),repeat=$('#staffPasswordConfirm'),status=$('#staffPasswordStatus');
  if(!e.currentTarget.reportValidity())return;
  if(input.value!==repeat.value){status.textContent='Las contraseñas no coinciden.';repeat.focus();return;}
  button.disabled=true;
  try{
   const {error}=await client.auth.updateUser({password:input.value});
   if(error)throw error;
   input.value='';repeat.value='';
   status.textContent='Contraseña actualizada. Ya puedes entrar con ella.';
  }catch{status.textContent='No pudimos cambiar tu contraseña. Comprueba que tu sesión siga abierta.';}
  finally{button.disabled=false;}
 };
}
const BASE=normalizeSeed(rawSeed),KEY='camicat-admin-v1';
function read(key,fallback){try{const data=JSON.parse(localStorage.getItem(KEY+key));return data??fallback;}catch{return fallback;}}
function write(key,data){try{localStorage.setItem(KEY+key,JSON.stringify(data));return true;}catch{toast('No pudimos guardar en este dispositivo. Descarga una copia desde Conexión.');return false;}}
let saved=read('-saved',BASE);if(!validCatalog(saved))saved=structuredClone(BASE);
let draft=read('-draft',saved);if(!validCatalog(draft))draft=structuredClone(saved);
let photoRequest=0, sessionGeneration=0, signingOut=false;
const logoutButtons=[$('#headerLogout'),$('#logout')];
let mode='demo',revision=null,user=null,search='',filter='all',editingId=null,formImage='',formGallery=[],photoBusy=false,busy=false,undoState=null,deleteId=null,toastTimer;
function toast(text){const host=$('dialog[open]')||document.body;host.append($('#toast'));$('#toast').textContent=text;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4500);}
function open(id){$(id).showModal();}
$$('[data-close]').forEach(button=>button.onclick=()=>button.closest('dialog').close());
$$('dialog').forEach(dialog=>dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}));
function dirty(){return changeCount(saved,draft);}
function persistDraft(items){return mode==='cloud'?write('-cloud-'+user.id,{revision,products:items}):write('-draft',items);}
function stage(next,message){if(!validCatalog(next)){toast('Revisa los datos de los productos.');return false;}if(!persistDraft(next))return false;undoState=structuredClone(draft);draft=next;$('#undoText').textContent=message;$('#undoBar').hidden=false;render();return true;}
function changed(id){return !sameProduct(saved.find(p=>p.id===id),draft.find(p=>p.id===id));}
const searchText=value=>String(value??'').toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const displayCategory=p=>p.category==='Otros'&&p.productType==='Anillos'?'Anillos':p.category;
function matchesSearch(p){
 const label=searchText([p.name,p.groupName,p.colorName,displayCategory(p),p.id].filter(Boolean).join(' '));
 return search.trim().split(/\s+/).every(word=>label.includes(word));
}
function render(){
 $('#headerLogout').hidden=mode!=='cloud';
 for(const button of logoutButtons){
  button.disabled=busy||signingOut;
  button.querySelector('span').textContent=signingOut?'Cerrando…':'Cerrar sesión';
 }
 const count=dirty();$('#cloudDraftNotice').hidden=mode!=='cloud'||!count;$('#exportCloudDraft').disabled=busy;$('#reloadCloud').disabled=busy;$('.save-bar').classList.toggle('is-pending',count>0);$('#statTotal').textContent=draft.length;$('#statLow').textContent=draft.filter(p=>p.stock!==null&&p.stock>0&&p.stock<=3).length;$('#statZero').textContent=draft.filter(p=>p.stock===0).length;$('#productCount').textContent=draft.length;
 const shown=draft.filter(p=>(filter==='all'||filter==='low'&&p.stock!==null&&p.stock>0&&p.stock<=3||filter==='zero'&&p.stock===0||filter==='hidden'&&!p.visible||filter==='featured'&&isFeatured(p))&&matchesSearch(p));
 $('#products').innerHTML=shown.map(p=>`<article class="product-row ${changed(p.id)?'changed':''}" data-id="${esc(p.id)}"><div class="product-main"><img src="${p.image}" alt="${esc(p.name)}" width="55" height="72" loading="lazy"><div><h3>${esc(p.name)}</h3><p>${esc(displayCategory(p))}${p.groupName&&p.colorName?' · '+esc(p.groupName)+' · '+esc(p.colorName):''}</p>${isFeatured(p)?'<span class="featured-label">Destacado</span>':''}${changed(p.id)?'<span class="changed-label">Cambio pendiente</span>':''}</div></div><b class="product-price">${p.price>0?money(p.price):'Precio pendiente'}</b><div class="row-stock">${p.stock===null?`<button class="unknown-stock" data-edit="${esc(p.id)}" aria-label="Definir stock de ${esc(p.name)}">Sin definir</button>`:`<div class="stock-control ${p.stock===0?'zero':p.stock<=3?'low':''}"><button data-stock="${esc(p.id)}" data-step="-1" ${p.stock===0?'disabled':''} aria-label="Restar una unidad de ${esc(p.name)}">−</button><b>${p.stock}</b><button data-stock="${esc(p.id)}" data-step="1" ${p.stock>=99999?'disabled':''} aria-label="Sumar una unidad de ${esc(p.name)}">+</button></div>`}</div><div class="row-status"><span class="status-pill ${!p.visible?'off':p.stock===0||!p.available?'sold':''}">${productState(p)}</span></div><div class="row-actions"><button class="edit-button" data-edit="${esc(p.id)}" aria-label="Editar ${esc(p.name)}">Editar</button><details class="row-more"><summary aria-label="Más opciones de ${esc(p.name)}">⋯</summary><div class="row-menu"><button data-visibility="${esc(p.id)}">${p.visible?'Ocultar de la tienda':'Mostrar en la tienda'}</button><button class="delete-action" data-delete="${esc(p.id)}">Eliminar producto</button></div></details></div></article>`).join('');
 const featured=draft.filter(isFeatured);
 $('#featuredSummary').innerHTML=featured.length?featured.map(p=>`<button type="button" class="featured-chip" data-highlight-edit="${esc(p.id)}" aria-label="Editar destacado: ${esc(p.name)}" ${busy?'disabled':''}><img src="${p.image}" alt="" width="38" height="46" loading="lazy"><span><b>${esc(p.name)}</b><small>${showsInFeatures(p)?'Disponible para mostrar':'No aparece: '+productState(p).toLowerCase()}</small></span></button>`).join(''):'<p>No tienes piezas destacadas.</p>';
 $('#featuredCount').textContent=`${featured.length} de ${featureLimit} seleccionadas · ${featured.filter(showsInFeatures).length} disponibles`;
 $('#empty').hidden=shown.length!==0;$('#publish').disabled=!count||busy;$('#publish').textContent=busy?'Actualizando…':'Revisar cambios';$('#saveTitle').textContent=count?`${count} ${count===1?'producto con cambios':'productos con cambios'}`:'Todo está al día';$('#saveText').textContent=count?mode==='cloud'?'Revisa los cambios antes de aplicarlos en la tienda.':'Revisa los cambios antes de guardarlos en la prueba.':'Tus cambios aparecerán aquí antes de actualizar.';$('#saveIndicator').classList.toggle('pending',count>0);
 $$('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));$('#trialNote').hidden=mode==='cloud';$('#modePill').textContent=mode==='cloud'?'Tienda conectada':'Modo de prueba';$('#modePill').classList.toggle('live',mode==='cloud');$('#connectionLabel').textContent=mode==='cloud'?'Tienda conectada':'Conexión de la tienda';$('#addProduct').disabled=busy;$('#undo').disabled=busy;$('#connectionOpen').disabled=busy;$('#trialConnect').disabled=busy;if(busy)$$('#products button').forEach(b=>b.disabled=true);
}
const productFactFields={material:'productMaterial',dimensions:'productDimensions',variants:'productVariants',groupName:'productGroupName',colorName:'productColorName',care:'productCare',delivery:'productDelivery'};
function syncProductFactStatus(){
 const missing=[!$('#productMaterial').value.trim()&&'materiales',!$('#productDimensions').value.trim()&&'medidas'].filter(Boolean);
 $('#productFactsStatus').textContent=missing.length?'Puedes agregar '+missing.join(' y ')+'. Si aún no los sabes, guarda la pieza y complétalos después.':'Materiales y medidas completados. Revisa que correspondan a la foto.';
}
for(const id of Object.values(productFactFields))$('#'+id).addEventListener('input',syncProductFactStatus);
function syncStock(){const unknown=$('#stockUnknown').checked;$('#productStock').disabled=unknown;$('#productStock').required=!unknown;}
function editProduct(id){photoRequest++;setPhotoBusy(false);const p=draft.find(p=>p.id===id);editingId=p?.id??null;formImage=p?.image??'';formGallery=Array.isArray(p?.gallery)?[...p.gallery]:[];$('#productForm').reset();$('#editorTitle').textContent=p?'Editar producto':'Agregar producto';$('#productName').value=p?.name??'';$('#productPrice').value=p?.price??'';$('#productCategory').value=p?.productType==='Anillos'&&p.category==='Otros'?'Anillos':p?.category??'';resetNameSuggestion();$('#productStock').value=p?.stock??0;$('#stockUnknown').checked=p?.stock===null;$('#productDescription').value=p?.description??'';for(const [key,id]of Object.entries(productFactFields))$('#'+id).value=p?.[key]??'';$('#productMoreFacts').open=!!(p?.care||p?.variants||p?.delivery);syncProductFactStatus();$('#productVisible').checked=p?.visible??true;$('#productAvailable').checked=p?.available??true;$('#productFeatured').checked=isFeatured(p);$('#photoPreview').hidden=!formImage;$('#photoHint').hidden=!!formImage;if(formImage)$('#photoPreview').src=formImage;$('#formError').hidden=true;$('#saveProduct').disabled=false;$('#photoZoom').value=p?.photoFrame?.zoom??1;$('#photoPosition').value=p?.photoFrame?.y??50;syncPhotoFrame();renderExtraPhotos();syncStock();open('#editor');}
const namePrefixes={Aros:'Aros',Collares:'Collar',Pulseras:'Pulsera',Anillos:'Anillo',Otros:'Accesorio'};
const nameIdeas=['Alba','Luna','Sol','Rosa','Clara','Luz','Mía','Lila','Brisa','Violeta','Oliva','Nube'];
const nameKey=value=>value.trim().toLocaleLowerCase('es-CL').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
let nameIndex=0,suggestion='';
function resetNameSuggestion(){
 nameIndex=0;suggestion='';$('#nameSuggestion').hidden=true;$('#suggestedName').textContent='';
 $('#nameHelp').textContent=$('#productCategory').value?'Puedes pedir una idea y editarla antes de guardar.':'Primero elige una categoría. Puedes escribir tu propio nombre o pedir una idea.';
}
function suggestProductName(){
 const prefix=namePrefixes[$('#productCategory').value];
 if(!prefix){$('#productCategory').focus();$('#productCategory').reportValidity();return;}
 const used=new Set([...draft.map(p=>nameKey(p.name)),nameKey($('#productName').value)]);
 do {
  const label=nameIdeas[nameIndex]??String(nameIndex-nameIdeas.length+1).padStart(2,'0');
  suggestion=prefix+' '+label;
  nameIndex++;
 }while(used.has(nameKey(suggestion)));
 $('#nameSuggestion').hidden=false;$('#suggestedName').textContent=suggestion;
}
$('#productCategory').addEventListener('change',resetNameSuggestion);
$('#suggestName').onclick=$('#nextName').onclick=suggestProductName;
$('#useName').onclick=()=>{
 if(!suggestion)return;
 $('#productName').value=suggestion;
 $('#productName').focus();
 $('#nameSuggestion').hidden=true;
};
$('#addProduct').onclick=()=>editProduct();$('#featuredSummary').onclick=e=>{const button=e.target.closest('[data-highlight-edit]');if(button&&!busy)editProduct(button.dataset.highlightEdit);};$('#stockUnknown').onchange=syncStock;$('#changePhoto').onclick=()=>$('#photoInput').click();
function syncPhotoFrame(){const image=$('#photoPreview');image.style.objectFit='cover';image.style.objectPosition='50% '+$('#photoPosition').value+'%';image.style.transform='scale('+$('#photoZoom').value+')';image.style.transformOrigin='50% '+$('#photoPosition').value+'%';}
$('#photoZoom').oninput=$('#photoPosition').oninput=syncPhotoFrame;
function setPhotoBusy(value){
 photoBusy=value;
 for(const id of ['#photoInput','#extraPhotoInput','#changePhoto','#saveProduct'])$(id).disabled=value;
 $('#saveProduct').firstChild.textContent=value?'Preparando fotos… ':'Guardar producto ';
}
function renderExtraPhotos(){
 const list=$('#extraProductPhotos');
 const control=(title,label,action)=>{const button=document.createElement('button');button.type='button';button.textContent=title;button.setAttribute('aria-label',label);button.onclick=action;return button;};
 list.replaceChildren(...formGallery.map((src,i)=>{
  const box=document.createElement('div'),image=document.createElement('img'),actions=document.createElement('div');box.dataset.photoIndex=i;
  image.src=src;image.alt='Fotografía adicional '+(i+1);actions.className='extra-photo-order';
  const move=(step)=>{
   const to=i+step;if(to<0||to>=formGallery.length)return;
   [formGallery[i],formGallery[to]]=[formGallery[to],formGallery[i]];
   renderExtraPhotos();
   const row=list.querySelector('[data-photo-index="'+to+'"]');
   (row.querySelector('[data-photo-step="'+step+'"]:not(:disabled)')||row.querySelector('[data-photo-step]:not(:disabled)'))?.focus();
  };
  for(const [step,title,label] of [[-1,'‹','Mover foto '+(i+1)+' antes'],[1,'›','Mover foto '+(i+1)+' después']]){
   const button=control(title,label,()=>move(step));button.title=label;button.dataset.photoStep=step;button.disabled=i+step<0||i+step>=formGallery.length;actions.append(button);
  }
  const remove=control('Quitar','Quitar foto '+(i+1),()=>{
   formGallery.splice(i,1);renderExtraPhotos();
   const next=list.querySelector('[data-photo-index="'+Math.min(i,formGallery.length-1)+'"] .extra-photo-remove')||$('#extraPhotoInput');
   next.focus();
  });
  remove.className='extra-photo-remove';
  box.append(image,actions,remove);return box;
 }));
}
$('#extraPhotoInput').onchange=async e=>{const files=[...e.target.files];e.target.value='';if(photoBusy||!files.length)return;if(formGallery.length+files.length>8){toast('Puedes agregar hasta 8 fotografías adicionales.');return;}const request=++photoRequest;setPhotoBusy(true);try{const images=[];for(const file of files){if(file.size>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Usa fotos JPG, PNG o WebP de hasta 10 MB.');const bitmap=await createImageBitmap(file),scale=Math.min(1,1100/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();images.push(canvas.toDataURL('image/webp',.84));}if(request===photoRequest){formGallery.push(...images);renderExtraPhotos();}}catch(error){if(request===photoRequest)toast(error.message);}finally{if(request===photoRequest)setPhotoBusy(false);}};
$('#photoInput').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file||photoBusy)return;const request=++photoRequest;setPhotoBusy(true);$('#formError').hidden=true;try{if(file.size>10*1024*1024)throw Error('La fotografía debe pesar menos de 10 MB.');if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Elige una imagen JPG, PNG o WebP.');const bitmap=await createImageBitmap(file);const scale=Math.min(1,900/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();if(request!==photoRequest)return;formImage=canvas.toDataURL('image/webp',.8);$('#photoZoom').value=1;$('#photoPosition').value=50;syncPhotoFrame();if(!formImage.startsWith('data:image/webp;'))throw Error('No pudimos preparar esa imagen. Prueba otra.');$('#photoPreview').src=formImage;$('#photoPreview').hidden=false;$('#photoHint').hidden=true;}catch(error){if(request===photoRequest){$('#formError').textContent=error.message;$('#formError').hidden=false;}}finally{if(request===photoRequest)setPhotoBusy(false);}};
$('#productForm').onsubmit=e=>{e.preventDefault();if(photoBusy)return;$('#formError').hidden=true;const original=draft.find(p=>p.id===editingId);const featured=$('#productFeatured').checked;if(featured&&!isFeatured(original)&&draft.filter(isFeatured).length>=featureLimit){$('#formError').textContent='Ya hay 3 piezas destacadas. Desmarca una antes de elegir otra.';$('#formError').hidden=false;$('#productFeatured').focus();return;}const selectedCategory=$('#productCategory').value;if(!selectedCategory){$('#productCategory').reportValidity();$('#productCategory').focus();return;}const product={...original,id:editingId||'pieza-'+uniqueId(),name:$('#productName').value.trim(),price:Number($('#productPrice').value),category:selectedCategory==='Anillos'?'Otros':selectedCategory,stock:$('#stockUnknown').checked?null:Number($('#productStock').value),description:$('#productDescription').value.trim(),image:formImage,visible:$('#productVisible').checked,available:$('#productAvailable').checked,tag:original?.tag??'Hecho a mano',...(featured!==isFeatured(original)||original?.featured!==undefined?{featured}:{})};if(formGallery.length||original?.gallery)product.gallery=[...formGallery];else delete product.gallery;const photoFrame={x:50,y:Number($('#photoPosition').value),zoom:Number($('#photoZoom').value)};if(original?.photoFrame||photoFrame.y!==50||photoFrame.zoom!==1)product.photoFrame=photoFrame;else delete product.photoFrame;for(const [key,id]of Object.entries(productFactFields)){const value=$('#'+id).value.trim();if(value)product[key]=value;else delete product[key];}if(Boolean(product.groupName)!==Boolean(product.colorName)){$('#formError').textContent='Escribe el modelo y el color para unir esta variante, o deja ambos campos vacíos.';$('#formError').hidden=false;$('#'+(!product.groupName?'productGroupName':'productColorName')).focus();return;}if(selectedCategory==='Anillos')product.productType='Anillos';else delete product.productType;if(!formImage){$('#formError').textContent='Agrega una fotografía antes de guardar.';$('#formError').hidden=false;return;}if(!validProduct(product)){toast('Revisa el nombre, precio y unidades.');return;}if(sameProduct(original,product)){$('#editor').close();toast('No había cambios por guardar.');return;}const next=structuredClone(draft),index=next.findIndex(p=>p.id===product.id);if(index>=0)next[index]=product;else next.push(product);if(stage(next,original?'Producto editado.':'Producto agregado.')){$('#editor').close();toast('Producto guardado en tu borrador. Revisa los cambios para actualizar.');}};
$('#products').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.edit)editProduct(b.dataset.edit);if(b.dataset.delete){deleteId=b.dataset.delete;$('#deleteName').textContent=draft.find(p=>p.id===deleteId).name;open('#deleteDialog');}if(b.dataset.visibility){const id=b.dataset.visibility;stage(draft.map(p=>p.id===id?{...p,visible:!p.visible}:p),'Visibilidad cambiada.');}if(b.dataset.stock){const id=b.dataset.stock;stage(draft.map(p=>p.id===id?{...p,stock:Math.max(0,Math.min(99999,p.stock+Number(b.dataset.step)))}:p),'Unidades ajustadas.');const row=$$('[data-id]').find(el=>el.dataset.id===id);row?.querySelector(`[data-step="${b.dataset.step}"]:not(:disabled)`)?.focus({preventScroll:true});}});
$('#confirmDelete').onclick=()=>{if(stage(draft.filter(p=>p.id!==deleteId),'Producto eliminado de la lista.'))$('#deleteDialog').close();};
$('#undo').onclick=()=>{if(!undoState)return;if(persistDraft(undoState)){draft=undoState;undoState=null;$('#undoBar').hidden=true;render();toast('Último cambio deshecho.');}};
$('#search').oninput=e=>{search=searchText(e.target.value);render();};$$('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;render();});$('#clearSearch').onclick=()=>{filter='all';search='';$('#search').value='';render();};
const reviewFields=[
 ['name','Nombre',v=>v],['price','Precio',money],['category','Categoría',v=>v],
 ['stock','Stock',v=>v===null?'Sin definir':v+' unidades'],
 ['visible','En la tienda',v=>v?'Visible':'Oculto'],
 ['available','Disponible para pedidos',v=>v?'Sí':'No'],
];
function describeChanges(before,after){
 if(!before)return ['Producto nuevo · '+money(after.price), 'Stock: '+reviewFields[3][2](after.stock)];
 if(!after)return ['Se eliminará del catálogo.'];
 const lines=reviewFields.filter(([key])=>before[key]!==after[key]).map(([key,label,format])=>label+': '+format(before[key])+' → '+format(after[key]));
 if(before.productType!==after.productType&&before.category===after.category)lines.push(after.productType==='Anillos'?'Tipo: Anillos':'Tipo: Otros accesorios');
 if(isFeatured(before)!==isFeatured(after))lines.push(isFeatured(after)?'Se agrega a destacados.':'Se quita de destacados.');
 for(const [key,label]of Object.entries({material:'Materiales',dimensions:'Medidas',variants:'Opciones del diseño',groupName:'Modelo compartido',colorName:'Color de la variante',care:'Cuidados',delivery:'Entrega'}))if(before[key]!==after[key])lines.push(label+': '+(after[key]||'Por confirmar'));
 if(before.description!==after.description)lines.push('Descripción actualizada.');
 if(before.image!==after.image)lines.push('Fotografía actualizada.');
 return lines.length?lines:['Se actualizaron los datos del producto.'];
}
$('#publish').onclick=()=>{
 if(busy||!dirty())return;
 const before=new Map(saved.map(p=>[p.id,p])),after=new Map(draft.map(p=>[p.id,p]));
 const rows=[];
 for(const id of new Set([...before.keys(),...after.keys()])){
  const a=before.get(id),b=after.get(id);
  if(!sameProduct(a,b))rows.push(`<li><b>${esc((b??a).name)}</b><ul>${describeChanges(a,b).map(line=>`<li>${esc(line)}</li>`).join('')}</ul></li>`);
 }
 $('#reviewList').innerHTML=rows.join('');
 $('#reviewMode').textContent=mode==='cloud'?'Al actualizar, estos cambios se aplicarán en la tienda pública.':'Estás en modo de prueba. Los cambios solo se guardarán en este dispositivo.';
 $('#confirmPublish').textContent=mode==='cloud'?'Actualizar tienda':'Actualizar prueba';
 open('#reviewChanges');
};
$('#confirmPublish').onclick=async()=>{if(busy||!dirty()||!$('#reviewChanges').open)return;$('#reviewChanges').close();busy=true;render();try{if(mode==='cloud'){const actor=user.id,generation=sessionGeneration;const result=await publishCatalog(structuredClone(draft),revision);if(generation!==sessionGeneration)return;saved=result.products;draft=structuredClone(saved);revision=result.revision;$('#lastUpdated').textContent='Actualizado '+new Date(result.updated_at).toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit'});write('-cloud-'+actor,null);}else{if(!write('-saved',draft))return;saved=structuredClone(draft);$('#lastUpdated').textContent='Prueba actualizada hoy';}if(mode==='demo')write('-draft',draft);undoState=null;$('#undoBar').hidden=true;toast(mode==='cloud'?'Listo. Tu tienda quedó actualizada.':'Prueba actualizada. La tienda pública no cambió.');}catch(error){toast(error.message);}finally{busy=false;render();}};
$('#mobileConnection').onclick=$('#connectionOpen').onclick=$('#trialConnect').onclick=()=>open('#connectionDialog');
async function enterCloud(access,loaded=null,discardDraft=false){if(!access)throw Error('Entra de nuevo para cargar tu tienda.');const generation=sessionGeneration;if(staffOnly&&!await security.requireVerified())throw Error('Verifica el código de tu aplicación para entrar.');const current=loaded??await loadCatalog();if(generation!==sessionGeneration)throw Error('Tu sesión terminó. Vuelve a entrar.');if(discardDraft&&!write('-cloud-'+access.id,null))return false;user=access;mode='cloud';if(staffOnly)document.body.dataset.staffPanel='open';agenda.connect(true);orders.connect(access);webpayTests.connect(access);security.connect(true);let checkpoint=read('-cloud-'+user.id,null);if(current.products.some(p=>p.source==='taller-20261201')&&checkpoint?.products&&!checkpoint.products.some(p=>p.source==='taller-20261201')){write('-legacy-catalog-'+user.id,checkpoint);checkpoint=null;}revision=checkpoint&&validCatalog(checkpoint.products)?checkpoint.revision:current.revision;saved=current.products;draft=checkpoint&&validCatalog(checkpoint.products)?checkpoint.products:structuredClone(saved);if(checkpoint&&checkpoint.revision!==current.revision)toast('Hay cambios de otro dispositivo. Conservamos tu copia: revisa Conexión antes de actualizar.');undoState=null;$('#undoBar').hidden=true;$('#lastUpdated').textContent='Actualizado '+new Date(current.updated_at).toLocaleDateString('es-CL');$('#loginForm').hidden=true;$('#staffRecoveryForm').hidden=true;$('#staffLoginHint').hidden=true;$('#connectedPanel').hidden=false;$('#connectedEmail').textContent=user.panelLabel||('Acceso de '+user.email);if(staffOnly)$('#staffPasswordForm').hidden=false;$('#connectionTitle').textContent='Conexión de la tienda';render();return true;}
$('#loginForm').onsubmit=async e=>{e.preventDefault();$('#loginButton').disabled=true;$('#loginError').hidden=true;try{const {error}=await client.auth.signInWithPassword({email:$('#loginEmail').value.trim(),password:$('#loginPassword').value});if(error)throw Error('No pudimos entrar. Revisa tu correo y contraseña, o solicita habilitar tu acceso.');const access=await checkAccess();if(!access)throw Error('No pudimos verificar tu acceso.');if(!staffOnly&&dirty()&&!confirm('Para entrar se cargará el catálogo en línea. ¿Dejar los cambios de prueba guardados en este dispositivo?')){await client.auth.signOut();return;}await enterCloud(access);$('#loginPassword').value='';$('#connectionDialog').close();if(!staffOnly||!onboarding.showFirstView(user?.id))toast('Ya estás en tu tienda en línea.');}catch(error){$('#loginError').textContent=error.message;$('#loginError').hidden=false;}finally{$('#loginButton').disabled=false;}};
$('#reloadCloud').onclick=async()=>{
 if(busy||mode!=='cloud')return;
 if(dirty()&&!confirm('Esto reemplazará tu borrador local con el catálogo publicado. Si quieres guardarlo, vuelve atrás y descárgalo primero. ¿Continuar?'))return;
 busy=true;render();
 try{const generation=sessionGeneration;const access=await checkAccess();if(!access)throw Error('Tu sesión terminó. Entra de nuevo.');const current=await loadCatalog();if(generation!==sessionGeneration)return;
 if(await enterCloud(access,current,true))toast('Catálogo actualizado desde la tienda.');
 }catch(error){toast(error.message);}finally{busy=false;render();}
};
function leaveCloud(){
 sessionGeneration++;
 if(mode!=='cloud')return;
 user=null;mode='demo';revision=null;undoState=null;
 if(staffOnly){
  document.body.dataset.staffPanel='locked';
  $$('dialog[open]').forEach(dialog=>dialog.close());
 }
 agenda.connect(false);orders.connect(null);webpayTests.connect(null);security.connect(false);
 saved=read('-saved',BASE);if(!validCatalog(saved))saved=structuredClone(BASE);
 draft=read('-draft',saved);if(!validCatalog(draft))draft=structuredClone(saved);
 $('#undoBar').hidden=true;
 $('#loginForm').hidden=false;
 $('#staffLoginHint').hidden=false;
 $('#loginError').hidden=true;
 $('#connectedPanel').hidden=true;
 $('#connectionTitle').textContent='Iniciar sesión';
 $('#connectedEmail').textContent='';
 $('#staffPasswordForm').reset();
 $('#staffPasswordForm').hidden=true;
 $('#staffPasswordStatus').textContent='';
 $('#loginPassword').value='';
 $('#lastUpdated').textContent='Catálogo de prueba';
 render();
 if(staffOnly)$('#staffLogin').focus();
}
async function closeSession(){
 if(mode!=='cloud'||busy||signingOut)return;
 if(dirty()&&!confirm('Tienes cambios sin publicar. Quedarán como borrador en este dispositivo. ¿Cerrar sesión?'))return;
 signingOut=true;render();
 try{
  const {error}=await client.auth.signOut({scope:'local'})??{};
  if(error)throw error;
  if(mode==='cloud')leaveCloud();
  toast('Sesión cerrada.');
 }catch{toast('No pudimos cerrar sesión. Vuelve a intentarlo.');}
 finally{signingOut=false;render();}
}
for(const button of logoutButtons)button.onclick=closeSession;
function downloadCatalogCopy(filename){const blob=new Blob([JSON.stringify({version:1,exported_at:new Date().toISOString(),products:draft},null,2)],{type:'application/json'});const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('#exportBackup').onclick=()=>downloadCatalogCopy('camicat-catalogo-respaldo.json');
$('#exportCloudDraft').onclick=()=>{if(mode==='cloud'&&dirty()&&!busy)downloadCatalogCopy('camicat-borrador-catalogo.json');};
$('#resetDemo').onclick=()=>{if(mode!=='demo'){toast('Esta opción es solo para la prueba.');return;}if(!confirm('¿Restaurar la prueba con las ocho piezas iniciales? La tienda pública no cambiará.'))return;saved=structuredClone(BASE);draft=structuredClone(BASE);write('-saved',saved);write('-draft',draft);undoState=null;$('#undoBar').hidden=true;render();toast('Prueba restaurada.');};
render();
// A stored session is checked by the server and membership policy, not trusted as authorization.
if(freshLogin){
 history.replaceState(null,'','/admin');
 $('#staffLogin').click();
}else if(!resetting)checkAccess().then(async access=>{if(access&&(staffOnly||!dirty())&&await enterCloud(access)&&staffOnly)onboarding.showFirstView(user?.id);}).catch(()=>{});

if(staffOnly&&typeof client.auth.onAuthStateChange==='function')client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'&&!resetting)leaveCloud();});
