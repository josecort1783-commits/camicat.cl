import { workshopPhotos } from './workshop-photos.mjs';

const grid = document.querySelector('#workshopPhotoGrid');
const dialog = document.querySelector('#workshopPhotoDialog');
if (grid && dialog) {
  const selections = new Map();
  let active = null, returnFocus = null;
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const selected = group => group.photos[selections.get(group.id) || 0];
  function contact(group, photo) {
    const source = document.querySelector('#camicatContactWhatsApp');
    if (!source) return '#personaliza';
    const url = new URL(source.href);
    url.searchParams.set('text', `Hola, Juany y Gabriel. Me interesa esta pieza del taller: ${group.title}, ${photo.label.toLowerCase()}. Referencia de la foto: ${new URL(photo.src, location.origin).href}\n¿Me confirman precio, materiales, medidas y disponibilidad? Muchas gracias.`);
    return url.href;
  }
  function paintImage(image, photo, title) {
    image.src = photo.src;
    image.alt = `${title} · ${photo.label}. Fotografía de Camicat.`;
    image.style.setProperty('--photo-zoom', photo.zoom);
    image.style.setProperty('--photo-x', `${photo.x}%`);
    image.style.setProperty('--photo-y', `${photo.y}%`);
  }
  function showPhoto(group, trigger) {
    active = group;
    if (trigger) returnFocus = trigger;
    const photo = selected(group), index = selections.get(group.id) || 0;
    document.querySelector('#workshopPhotoTitle').textContent = group.title;
    const image = document.querySelector('#workshopFullImage');
    image.src = photo.src;
    image.alt = `${group.title}, ${photo.label}. Fotografía completa.`;
    document.querySelector('#workshopPhotoCaption').textContent = photo.label;
    document.querySelector('#workshopPhotoPosition').textContent = `${index + 1} / ${group.photos.length}`;
    for (const id of ['workshopPhotoPrev', 'workshopPhotoNext']) document.getElementById(id).disabled = group.photos.length === 1;
    document.querySelector('#workshopPhotoContact').href = contact(group, photo);
    if (!dialog.open) { dialog.showModal(); document.body.classList.add('modal-open'); }
  }
  function change(group, index) {
    selections.set(group.id, (index + group.photos.length) % group.photos.length);
    const card = document.getElementById(`workshop-${group.id}`), photo = selected(group);
    paintImage(card.querySelector('.workshop-frame img'), photo, group.title);
    card.querySelector('.workshop-colour').textContent = photo.label;
    card.querySelector('.workshop-consult').href = contact(group, photo);
    card.querySelectorAll('.workshop-thumbs button').forEach((button, n) => button.setAttribute('aria-pressed', String(n === selections.get(group.id))));
    if (dialog.open && active === group) showPhoto(group);
  }
  for (const [i, group] of workshopPhotos.entries()) {
    const card = el('article', 'workshop-card');
    card.id = `workshop-${group.id}`;
    if (i >= 4) card.hidden = true;
    const frame = el('button', 'workshop-frame');
    frame.type = 'button';
    frame.setAttribute('aria-label', `Ampliar fotografía de ${group.title}`);
    const image = el('img'); image.loading = 'lazy'; image.decoding = 'async'; image.width = 810; image.height = 1440;
    paintImage(image, group.photos[0], group.title);
    frame.append(image, el('span', 'workshop-enlarge', 'Ver de cerca ↗'));
    frame.addEventListener('click', () => showPhoto(group, frame));
    const copy = el('div', 'workshop-card-copy');
    copy.append(el('span', 'workshop-category', `${group.category} · Hecho a mano`), el('h3', '', group.title));
    const colour = el('p', 'workshop-colour', group.photos[0].label); colour.setAttribute('aria-live', 'polite'); copy.append(colour);
    const thumbs = el('div', 'workshop-thumbs'); thumbs.setAttribute('role', 'group'); thumbs.setAttribute('aria-label', `Fotografías de ${group.title}`);
    group.photos.forEach((photo, n) => {
      const button = el('button'); button.type = 'button'; button.setAttribute('aria-label', `Ver ${photo.label}`); button.setAttribute('aria-pressed', String(n === 0));
      const thumb = el('img'); thumb.loading = 'lazy'; thumb.alt = ''; thumb.width = 44; thumb.height = 44; paintImage(thumb, photo, ''); thumb.alt = '';
      button.append(thumb); button.addEventListener('click', () => change(group, n)); thumbs.append(button);
    });
    copy.append(thumbs);
    const quote = el('a', 'workshop-consult', 'Consultar esta pieza ↗'); quote.href = contact(group, group.photos[0]); quote.target = '_blank'; quote.rel = 'noopener';
    copy.append(quote); card.append(frame, copy); grid.append(card);
  }
  document.querySelector('#workshopShowMore').addEventListener('click', event => {
    const button = event.currentTarget, expanded = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', String(expanded));
    [...grid.children].forEach((card, i) => card.hidden = i >= 4 && !expanded);
    button.textContent = expanded ? 'Ver menos diseños −' : 'Ver todos los diseños del taller +';
    if (!expanded) document.querySelector('#workshopPhotosTitle').scrollIntoView({block: 'start', behavior: 'instant'});
  });
  document.querySelector('#workshopPhotoClose').onclick = () => dialog.close();
  document.querySelector('#workshopPhotoPrev').onclick = () => active && change(active, (selections.get(active.id) || 0) - 1);
  document.querySelector('#workshopPhotoNext').onclick = () => active && change(active, (selections.get(active.id) || 0) + 1);
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); if (active) change(active, (selections.get(active.id) || 0) + (event.key === 'ArrowRight' ? 1 : -1)); }
  });
  dialog.addEventListener('click', event => { if (event.target === dialog) { const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close(); } });
  dialog.addEventListener('close', () => { if (!document.querySelector('dialog[open]')) document.body.classList.remove('modal-open'); returnFocus?.focus({preventScroll: true}); });
}
