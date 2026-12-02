const index = document.querySelector('.mobile-panel-index');
const main = document.getElementById('main');
const areas = Array.from(main.querySelectorAll('[data-panel-page]'));
const audit = document.getElementById('staffAuditNav');
const mobileAudit = document.getElementById('mobileAuditLink');

function displayPage(focus = false) {
  const key = location.hash.slice(1)==='webpayTests'?'pagos':location.hash.slice(1);
  mobileAudit.hidden = audit.hidden;
  const allowed = areas.some(area => area.dataset.panelPage === key)
    && (key !== 'auditoria' || !audit.hidden);
  const page = allowed ? key : 'indice';
  index.dataset.page = page;
  for (const area of areas) {
    area.classList.toggle('mobile-page-inactive', area.dataset.panelPage !== page);
  }
  if (focus && window.matchMedia('(max-width:740px)').matches) {
    const target = page === 'indice' ? index.querySelector('h1') : index.querySelector('.index-return');
    target.tabIndex = -1;
    target.focus({preventScroll:true});
    window.scrollTo(0, 0);
  }
}
displayPage();
new MutationObserver(() => displayPage()).observe(audit, {attributes:true, attributeFilter:['hidden']});
window.addEventListener('hashchange', () => displayPage(true));
