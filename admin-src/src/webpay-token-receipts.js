'use strict';
(() => {
  const sandboxAction = 'https://webpay3gint.transbank.cl/webpayserver/initTransaction';
  const storageKey = 'camicat.webpay.validation-tokens';
  const section = document.getElementById('webpayTests');
  if (!section) return;
  let wasOpen = document.body.dataset.staffPanel === 'open';
  const details = document.createElement('details');
  details.id = 'webpayTokenReceipts';
  const summary = document.createElement('summary');
  summary.textContent = 'Copiar tokens para Transbank';
  const explanation = document.createElement('p');
  explanation.textContent = 'Últimas pruebas de esta pestaña. Comprueba el resultado de cada operación antes de usar su token en el validador.';
  const list = document.createElement('ol');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  details.append(summary, explanation, list, status);
  section.append(details);

  function readTokens() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || '[]');
      return Array.isArray(saved) ? saved.filter(item => /^[a-f0-9]{64}$/i.test(item.token) && /^CT[a-f0-9]{20}$/.test(item.order)) : [];
    } catch { return []; }
  }
  function render() {
    details.hidden = document.body.dataset.staffPanel !== 'open';
    const rows = readTokens().map(item => {
      const row = document.createElement('li');
      const label = document.createElement('p');
      label.textContent = item.order;
      const token = document.createElement('code');
      token.textContent = item.token;
      token.className = 'webpay-validation-token';
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'order-alt';
      copy.textContent = 'Copiar token';
      copy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(item.token);
          status.textContent = 'Token de prueba copiado.';
        } catch { status.textContent = 'Selecciona el token para copiarlo manualmente.'; }
      });
      row.append(label, token, copy);
      return row;
    });
    list.replaceChildren(...rows);
    if (!rows.length) status.textContent = 'Aquí aparecerán los tokens de las nuevas pruebas.';
  }
  function recordForm(form) {
    if (document.body.dataset.staffPanel !== 'open' || form.action !== sandboxAction || form.method !== 'post') return;
    const token = form.querySelector('input[name="token_ws"]')?.value;
    const order = document.getElementById('webpayLastOrder')?.textContent.match(/\bCT[a-f0-9]{20}\b/)?.[0];
    if (!/^[a-f0-9]{64}$/i.test(token || '') || !order) return;
    try {
      const tokens = readTokens().filter(item => item.token !== token);
      sessionStorage.setItem(storageKey, JSON.stringify([{token, order}, ...tokens].slice(0, 10)));
      render();
    } catch { status.textContent = 'Esta pestaña no permite guardar tokens. Conserva el enlace del resultado.'; }
  }
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes' && record.target === document.body) {
        const isOpen = document.body.dataset.staffPanel === 'open';
        if (wasOpen && !isOpen) {
          try { sessionStorage.removeItem(storageKey); } catch {}
        }
        wasOpen = isOpen;
        render();
      }
      for (const node of record.addedNodes) {
        if (node instanceof HTMLFormElement) recordForm(node);
      }
    }
  }).observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['data-staff-panel']});
  render();
})();
