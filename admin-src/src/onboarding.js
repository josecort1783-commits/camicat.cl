const lessons = [
 {
  title:'Productos', marker:'01', button:'Ir a Productos', href:'#catalogo',
  intro:'Cambia una foto, un precio o las unidades disponibles.',
  steps:[
   ['Encuentra la pieza','En “Productos”, busca por nombre o color y toca “Editar”. Para una pieza nueva, toca “Agregar producto”.'],
   ['Edita y guarda','Agrega la foto principal y otras vistas, revisa el precio y las unidades. Si hay varios colores, usa el mismo nombre de modelo y escribe el color de cada variante. Toca “Guardar producto”.'],
   ['Publica los cambios','Guardar deja un borrador. Toca “Revisar cambios” y luego “Actualizar tienda” para publicarlos. Usa “Ver tienda” para comprobar cómo quedaron.'],
  ],
  tip:'Para retirar temporalmente una pieza, ocúltala en vez de eliminarla. Puedes marcar hasta tres como destacadas.',
 },
 {
  title:'Pedidos y cotizaciones', marker:'02', button:'Ir a Pedidos', href:'#pedidos',
  intro:'Abre la solicitud, acuerda la entrega y verifica el pago.',
  steps:[
   ['Abre el pedido','En “Requieren respuesta”, toca el código de una solicitud. Revisa la pieza, la cantidad y los datos de entrega.'],
   ['Confirma lo acordado','Acuerda el total y el retiro o despacho. Si debes cobrar por Webpay, selecciona el estado “Confirmado” y toca “Confirmar y habilitar el pago”.'],
   ['Confirma el pago antes de preparar','Busca “Pagado con Webpay” en la línea “Pago”. Cuando avances, cambia el estado a “Preparando”, “Listo” o “Enviado”, según corresponda.'],
  ],
  tip:'“Pendiente de pago” y “Pago iniciado · pendiente de aprobación” no significan que el cliente haya pagado.',
 },
 {
  title:'Pagos', marker:'03', button:'Ir a Pagos', href:'#pagos',
  intro:'Distingue los pagos aprobados de los intentos de pago.',
  steps:[
   ['Actualiza la lista','En “Pagos”, toca “Actualizar” para ver los movimientos recientes de Webpay.'],
   ['Filtra por estado','Elige “Pagados” para ver los aprobados, o revisa los pendientes y los no aprobados por separado.'],
   ['Verifica el abono donde corresponde','El panel muestra el resultado del cobro. Para saber cuándo se depositó en tu cuenta, consulta Transbank.'],
  ],
  tip:'Que alguien abra Webpay no significa que haya concretado la compra.',
 },
 {
  title:'Ferias y puntos de venta', marker:'04', button:'Ir a la Agenda', href:'#agenda',
  intro:'Cuéntales a tus clientes dónde y cuándo encontrarte.',
  steps:[
   ['Escribe el nombre y el lugar','En “Ferias y puntos de venta”, agrega la feria, la dirección y el horario si lo tienes.'],
   ['Completa la fecha si corresponde','Si dura varios días, ingresa inicio y término. Para un día, basta con el inicio. Si es un punto de venta fijo, deja las fechas vacías.'],
   ['Publica y comprueba','Toca “Publicar en la agenda” y revisa “Vista previa de las cuatro tarjetas”. Para corregir una feria, usa “Editar” y luego “Guardar cambios”.'],
  ],
  tip:'La tienda muestra hasta cuatro lugares o próximas fechas. Revisa “Ver agenda en la tienda” para ver lo que verá el cliente.',
 },
 {
  title:'Tu acceso', marker:'05', button:'Cerrar la guía', href:'',
  intro:'Entra con tu cuenta y vuelve a abrir esta guía cuando la necesites.',
  steps:[
   ['Usa tu propia cuenta','Entra en camicat.cl/admin con tu cuenta de administradora. Si no recuerdas la clave, usa la opción para crear o recuperar tu contraseña.'],
   ['Vuelve al índice en el celular','Toca “Volver al índice” para cambiar de sección o abrir la guía de nuevo. En computador, la encuentras en el menú lateral: “Cómo usarlo”.'],
   ['Sal cuando termines','Si usas un equipo compartido, toca “Cerrar sesión” en el encabezado.'],
  ],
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
   const l=lessons[index], list=document.createElement('ol');
   content.append(node('p',l.intro));
   for(const [label,description] of l.steps){
    const item=document.createElement('li');
    item.append(node('strong',label),node('span',description));list.append(item);
   }
   const tip=node('p',l.tip);tip.className='guide-tip';
   content.append(list,tip);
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
   if(!id||seen(id)||!['','#indice','#'].includes(location.hash)||document.querySelector('dialog[open]'))return;
   if(open())firstAccount=id;
  },
 };
}
