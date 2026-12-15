const lessons = [
 {
  title:'Productos', button:'Ir a Productos', href:'#catalogo',
  intro:'Mantén la tienda al día: cambia el precio, las fotos o el stock; o publica una pieza nueva.',
  path:['Productos','Agregar producto o Editar','Actualizar tienda'],
  groups:[
   ['Agregar una pieza nueva',[
    ['Abre el formulario','En “Productos”, toca “Agregar producto”.'],
    ['Carga los datos','Toca “Agregar una foto”, elige la “Categoría” y completa “Nombre del producto”, “Precio en pesos” y “¿Cuántas unidades quedan?”. Puedes agregar otras vistas o ajustar el encuadre.'],
    ['Revisa y publica','Toca “Guardar producto”. Después toca “Revisar cambios” y “Actualizar tienda”.'],
   ]],
   ['Editar una pieza que ya existe',[
    ['Encuentra la pieza','Escribe el nombre o el color en el buscador y toca “Editar”.'],
    ['Cambia lo necesario','Corrige el precio, stock o fotografía. Si la vas a retirar por un tiempo, desmarca “Mostrar en la tienda”. Guarda, revisa y actualiza.'],
   ]],
  ],
  result:'Si la pieza está marcada para mostrarse, aparece con los datos nuevos en la tienda. Puedes comprobarlo en “Ver tienda”.',
  tip:'“Guardar producto” deja un borrador. La tienda cambia recién con “Actualizar tienda”. Para agrupar colores, completa “Modelo compartido” y “Color de esta variante”.',
 },
 {
  title:'Pedidos y cotizaciones', button:'Ir a Pedidos', href:'#pedidos',
  intro:'Aprende a responder una solicitud y a preparar el pedido solo después de comprobar el pago.',
  path:['Pedidos y cotizaciones','Código del pedido','Pago'],
  steps:[
   ['Abre el pedido','En “Requieren respuesta”, toca el código de una solicitud. Revisa la pieza, la cantidad y los datos de entrega.'],
   ['Confirma lo acordado','Acuerda el total y el retiro o despacho. Si vas a cobrar por Webpay, selecciona “Confirmado” y toca “Confirmar y habilitar el pago”.'],
   ['Revisa el pago y actualiza el pedido','Busca “Pagado con Webpay” en la línea “Pago”. Cuando avances, elige el estado que corresponda, como “Preparando”, “Listo” o “Enviado”, y toca “Guardar estado”.'],
  ],
  result:'El cliente puede pagar una vez confirmado el pedido y ve su avance cuando guardas el estado.',
  tip:'“Pendiente de pago” y “Pago iniciado · pendiente de aprobación” no significan que el cliente haya pagado.',
 },
 {
  title:'Pagos', button:'Ir a Pagos', href:'#pagos',
  intro:'Distingue una compra pagada de un intento que todavía no se aprueba.',
  path:['Pagos','Actualizar','Mostrar: Pagados'],
  steps:[
   ['Actualiza la lista','En “Pagos”, toca “Actualizar” para ver los movimientos recientes de Webpay.'],
   ['Filtra por estado','En “Mostrar”, elige “Pagados” para ver los aprobados. Los pendientes y no aprobados tienen sus propios filtros.'],
   ['Si buscas el depósito','Para saber cuándo se depositó en tu cuenta, consulta Transbank.'],
  ],
  result:'Sabes cuáles cobros aprobó Webpay, sin confundirlos con intentos abiertos.',
 },
 {
  title:'Ferias y puntos de venta', button:'Ir a la Agenda', href:'#agenda',
  intro:'Publica dónde y cuándo pueden encontrarte, o corrige una fecha si cambió.',
  path:['Ferias y puntos de venta','Nombre, lugar y fechas','Publicar en la agenda'],
  groups:[
   ['Agregar una feria nueva',[
    ['Completa el nombre y lugar','Escribe el nombre en “Feria o punto de venta” y la dirección en “Lugar o dirección”.'],
    ['Agrega fechas y horario','Para una feria de un día, llena “Fecha de inicio” y deja vacía “Fecha de término”. Si dura varios días, llena ambas. Agrega el “Horario” si lo sabes.'],
    ['Publícala','Toca “Publicar en la agenda”. Un punto de venta fijo puede quedar sin fechas.'],
   ]],
   ['Editar una feria ya publicada',[
    ['Encuéntrala en la lista','Baja hasta las ferias guardadas y toca “Editar” en la que quieres corregir.'],
    ['Corrige y confirma','Ajusta el lugar, las fechas o el horario y toca “Guardar cambios”. Si la feria se canceló, puedes tocar “Ocultar” en vez de borrarla.'],
   ]],
  ],
  result:'Confirma el cambio en “Vista previa de las cuatro tarjetas” y en “Ver agenda en la tienda”. La tienda muestra hasta cuatro lugares o próximas fechas.',
 },
 {
  title:'Tu acceso', button:'Cerrar la guía', href:'',
  intro:'Entra con tu cuenta y vuelve a abrir esta guía cuando la necesites.',
  path:['camicat.cl/admin','Iniciar sesión','Mi tienda'],
  steps:[
   ['Usa tu propia cuenta','Entra en camicat.cl/admin con tu cuenta de administradora. Si no recuerdas la clave, usa la opción para crear o recuperar tu contraseña.'],
   ['Vuelve al índice en el celular','Toca “Volver al índice” para cambiar de sección. Ahí encontrarás la guía debajo de las opciones de tu tienda.'],
   ['Sal cuando termines','Si usas un equipo compartido, toca “Cerrar sesión” en el encabezado.'],
  ],
  result:'Puedes volver a la guía sin cambiar nada de tu catálogo, ferias ni pedidos.',
  tip:'No compartas la contraseña ni los enlaces de recuperación.',
 },
];

export function createOnboarding({canOpen}) {
 const one=id=>document.getElementById(id);
 const dialog=one('helpDialog'), heading=one('helpTitle'), content=one('helpLesson');
 const watch=one('helpWatch'),video=one('helpVideo'),source=video.querySelector('source');
 const selector=one('helpChapters'), next=one('helpNext'), back=one('helpBack'), route=one('helpRoute');
 let current=-1, firstAccount=null, seenInSession=new Set();
 const storageKey=id=>'camicat-guia-v1:'+id;
 function remember(id) {
  seenInSession.add(id);
  try { localStorage.setItem(storageKey(id),'1'); } catch { /* Opening still works in private mode. */ }
 }
 function seen(id) {
  if(seenInSession.has(id))return true;
  try{return localStorage.getItem(storageKey(id))==='1';}catch{return false;}
 }
 function node(tag,txt) {
  const el=document.createElement(tag);
  el.textContent=txt;
  return el;
 }
 function render(index,focus=true) {
  current=index;
  watch.hidden=index>=0;
  if(watch.open)watch.open=false;
  stopVideo();
  for (const [i,button] of [...selector.children].entries()) {
   if(i===index)button.setAttribute('aria-current','step');
   else button.removeAttribute('aria-current');
  }
  content.replaceChildren();
  one('helpProgress').textContent=index<0?'GUÍA RÁPIDA DE TU TIENDA':'PASO '+(index+1)+' DE '+lessons.length;
  heading.textContent=index<0?'Tu panel, paso a paso':lessons[index].title;
  back.hidden=index<0;
  route.hidden=index<0||!lessons[index].href;
  next.textContent=index<0?'Empezar recorrido':index===lessons.length-1?'Terminar recorrido':'Siguiente';
  if(index<0){
   const intro=node('p','Aprende a cambiar productos, responder pedidos, revisar pagos y publicar tus ferias.');
   intro.className='guide-lead';
   const safe=node('p','Mirar la guía no cambia tu tienda. Puedes saltar a cualquier tema y volver cuando quieras.');
   safe.className='guide-tip';
   content.append(intro,safe);
  }else{
   const l=lessons[index], preview=document.createElement('div');
   preview.className='guide-preview';
   for(const [i,label] of l.path.entries()){
    if(i){const arrow=node('span','→');arrow.setAttribute('aria-hidden','true');preview.append(arrow);}
    preview.append(node('strong',label));
   }
   const list=steps=>{
    const el=document.createElement('ol');
    for(const [label,description] of steps){
     const item=document.createElement('li');
     item.append(node('strong',label),node('span',description));el.append(item);
    }
    return el;
   };
   content.append(node('p',l.intro),preview);
   if(l.groups)for(const [i,[name,instructions]] of l.groups.entries()){
    const details=document.createElement('details');
    details.open=i===0;
    details.append(node('summary',name),list(instructions));
    content.append(details);
   }
   else content.append(list(l.steps));
   const result=node('p','');
   result.className='guide-result';
   result.append(node('strong','Qué debería pasar: '),document.createTextNode(l.result));
   content.append(result);
   if(l.tip){const tip=node('p',l.tip);tip.className='guide-tip';content.append(tip);}
   if(l.href){route.textContent=l.button;route.setAttribute('href',l.href);}
  }
  if(focus){dialog.scrollTop=0;heading.focus({preventScroll:true});}
 }
 for(const [i,l] of lessons.entries()){
  const item=node('button',l.title);
  item.type='button';item.addEventListener('click',()=>render(i));
  selector.append(item);
 }
 function stopVideo(){if(!video.paused)video.pause();}
 watch.addEventListener('toggle',()=>{
  if(!watch.open){stopVideo();return;}
  if(!source.hasAttribute('src')){source.setAttribute('src',source.dataset.src);video.load();}
 });
 function open() {
  if(!canOpen()||dialog.open)return false;
  render(-1,false);
  dialog.showModal();
  heading.focus({preventScroll:true});
  return true;
 }
 for(const opener of document.querySelectorAll('[data-guide-open]'))opener.addEventListener('click',open);
 back.addEventListener('click',()=>render(current-1));
 next.addEventListener('click',()=>{if(current===lessons.length-1)dialog.close();else render(current+1);});
 route.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{
  stopVideo();
  if(firstAccount){remember(firstAccount);firstAccount=null;}
 });
 return {
  showFirstView(id){
   if(!id||seen(id)||!['','#indice','#'].includes(location.hash)||document.querySelector('dialog[open]'))return false;
   if(!open())return false;
   firstAccount=id;
   return true;
  },
 };
}
