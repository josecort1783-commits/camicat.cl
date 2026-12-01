'use strict';
(()=>{
 let theme='forest';
 try{
  const saved=JSON.parse(localStorage.getItem('camicat-prototype-v1-seasonal-theme'));
  if(['forest','light'].includes(saved))theme=saved;
 }catch{}
 document.documentElement.dataset.jewelScene=theme;
 document.querySelector('meta[name="theme-color"]').content={forest:'#adbea2',light:'#f5f1e8'}[theme];
})();
