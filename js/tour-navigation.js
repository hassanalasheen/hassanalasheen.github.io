// Keep the studio reachable even if graphics or module loading fails.
(() => {
  const ar = new URLSearchParams(location.search).get('lang')==='ar';
  const back = document.getElementById('loading-back');
  const loader = document.getElementById('preloader');
  const home = 'index.html'+location.search;
  back.href=home;
  const brand=document.querySelector('.brand-mark');
  brand.href=home;
  if(new URLSearchParams(location.search).has("tower")){
    brand.querySelector(".mono").textContent=ar?"العودة للبرج":"← BACK TO TOWER";
    brand.title=ar?"العودة للبرج":"Back to tower";
  }
  brand.ariaLabel=ar?'العودة للموقع':'Back to Design View';
  const quote=document.querySelector('.top-bar a.hud-btn');
  quote.href=home+'#pricing';
  if(ar){
    const names={reception:'المعيشة',kitchen:'المطبخ',terrace:'التراس',spa:'السبا',cinema:'السينما'};
    document.querySelectorAll('.room-tab').forEach(b=>b.textContent=names[b.dataset.scene]||b.textContent);
    quote.textContent='اعرف السعر ↗';
    back.textContent='العودة للموقع';
    loader.querySelector('.serif').textContent='جاري تحميل الجولة';
  }
  const timeout=setTimeout(()=>{
    loader.querySelector('.serif').textContent=ar?'الجولة محتاجة متصفح بيدعم WebGL 2 واتصال بالإنترنت':'Still loading? Check your connection and WebGL 2 support.';
    back.textContent=ar?'ارجع للصور والأسعار':'Return to previews and pricing';
  },15000);
  function ready(){
    if(!loader.classList.contains('done'))return;
    clearTimeout(timeout);
    observer.disconnect();
    back.remove();
    if(!location.hash.includes('room=')||location.hash.includes('room=exterior'))return;
    const hint=document.createElement('button');
    hint.id='walk-tip';
    hint.dir=ar?'rtl':'ltr';
    hint.textContent=ar?'اسحب للنظر حولك واستخدم الأسهم للحركة  ×':'Drag to look around · Use the arrow keys or walk pad to move  ×';
    hint.onclick=()=>hint.remove();
    document.body.append(hint);
    setTimeout(()=>hint.remove(),6500);
  }
  const observer=new MutationObserver(ready);
  observer.observe(loader,{attributes:true,attributeFilter:['class']});
  ready();
})();


