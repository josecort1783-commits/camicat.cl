const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const key = 'camicat-prototype-v1-seasonal-theme';
function setup(saved) {
  const dom = new JSDOM(readFileSync('public/index.html','utf8'), {url:'https://www.camicat.cl/',runScripts:'outside-only'});
  const w=dom.window;
  if(saved!==undefined) w.localStorage.setItem(key,JSON.stringify(saved));
  w.eval(readFileSync('public/theme-init.js','utf8'));
  return dom;
}
function loadControls(w) {
  w.KEY = 'camicat-prototype-v1';
  w.$ = selector => w.document.querySelector(selector);
  w.$$ = selector => Array.from(w.document.querySelectorAll(selector));
  w.ambientMotionQuery = {matches:false, addEventListener(){}};
  w.read = (suffix, fallback) => {
    try { return JSON.parse(w.localStorage.getItem(w.KEY+suffix)) ?? fallback; }
    catch { return fallback; }
  };
  w.eval(readFileSync('public/jewel-world.js','utf8'));
}
test('green initializes before paint and replaces a saved Christmas theme at runtime',()=>{
  for(const saved of [undefined,'christmas','unknown']) {
    const d=setup(saved);const w=d.window;
    try {
      assert.equal(w.document.documentElement.dataset.jewelScene,'forest');
      assert.equal(w.document.querySelector('meta[name="theme-color"]').content,'#adbea2');
      loadControls(w);
      assert.equal(w.document.documentElement.dataset.jewelScene,'forest');
      assert.equal(JSON.parse(w.localStorage.getItem(key)),'forest');
      assert.equal(w.document.querySelector('[data-jewel-light="forest"]').getAttribute('aria-pressed'),'true');
    } finally { w.close(); }
  }
});
test('cream remains selectable and keyboard navigation returns to green',()=>{
  const d=setup('light');const w=d.window;
  try {
    loadControls(w);assert.equal(w.document.documentElement.dataset.jewelScene,'light');
    const cream=w.document.querySelector('[data-jewel-light="light"]');
    cream.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Home',bubbles:true,cancelable:true}));
    assert.equal(w.document.documentElement.dataset.jewelScene,'forest');
    cream.click();assert.equal(w.document.documentElement.dataset.jewelScene,'light');
  } finally {w.close();}
});
test('the storefront has no Christmas option, banner, snow or snow script',()=>{
  const d=setup();try {
    assert.equal(d.window.document.querySelector('[data-jewel-light="christmas"],.christmas-banner,#christmasSnow,script[src="/christmas.js"]'),null);
    assert.equal(d.window.document.querySelector('#heroMotionToggle').textContent,'Pausar fondo');
  }finally{d.window.close();}
});
