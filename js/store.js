'use strict';
const $ = s => document.querySelector(s);
const all = s => [...document.querySelectorAll(s)];
const url = new URL(location.href);
if (/^#\/?(?:fl=|room=)/.test(url.hash)) location.replace('tour.html'+url.hash);
if(url.hash==='#commission') location.replace('#pricing');
const ar = url.searchParams.get('lang')==='ar';
const t = (en,arabic) => ar ? arabic : en;
const usd = n => '$'+n.toLocaleString('en-US');
const daysText = n => t('Approx. '+n+' days','حوالي '+n+(n>10?' يومًا':' أيام'));
if(ar){
  document.documentElement.lang='ar';
  document.documentElement.dir='rtl';
  document.title='ديزاين فيو | جولات معمارية ثلاثية الأبعاد';
  all('[data-ar]').forEach(el=>el.textContent=el.dataset.ar);
  for(const [selector,label] of Object.entries({'#menu':'القائمة','#prev':'المكان السابق','#next':'المكان التالي','#share':'مشاركة المنظر','#plans':'نوع المشروع','.close':'إغلاق','textarea':'رسالة الطلب'})) $(selector).ariaLabel=label;
}
function menu(open){
  $('#nav').classList.toggle('open',open);
  $('#menu').setAttribute('aria-expanded',open);
  $('#menu').textContent=open?'×':'☰';
}
$('#menu').onclick=()=>menu(!$('#nav').classList.contains('open'));
document.addEventListener('click',e=>{if(!e.target.closest('#menu')) menu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape') menu(false)});

const rooms = [
  
  ['reception',t('Living Room','غرفة المعيشة')],
  ['terrace',t('Sky Terrace','التراس')],
  ['kitchen',t('Oak Kitchen','المطبخ')],
  ['spa',t('Private Spa','السبا')],
  ['cinema',t('Home Cinema','السينما المنزلية')]
];
let current = Math.max(0,rooms.findIndex(([id])=>id===url.searchParams.get('view')));
const thumbs=rooms.map(([id,name],i)=>{
  const b=document.createElement('button');
  b.title=name;
  b.setAttribute('aria-label',name);
  b.innerHTML='<img alt="" src="assets/'+id+'.jpg">';
  b.onclick=()=>showRoom(i);
  $('#thumbs').append(b);
  return b;
});
function showRoom(index){
  current=(index+rooms.length)%rooms.length;
  const [id,name]=rooms[current];
  const scene=$('#scene');
  if(!scene.src.endsWith('/'+id+'.jpg')){
    scene.src='assets/'+id+'.jpg';
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      scene.animate([{opacity:.55,transform:'scale(1.04)'},{opacity:1,transform:'scale(1)'}],{duration:650,easing:'ease-out'});
  }
  scene.alt=name;
  $('#room').textContent=name;
  $('#enter').href='tour.html'+(ar?'?lang=ar':'')+'#/room='+id;
  $('#counter').textContent='0'+(current+1);
  $('.track i').style.width=(current+1)*20+'%';
  thumbs.forEach((b,i)=>b.setAttribute('aria-pressed',i===current));
}
showRoom(current);
$('#next').onclick=()=>showRoom(current+1);
$('#prev').onclick=()=>showRoom(current-1);
let touch;
$('.hero').addEventListener('touchstart',e=>touch=e.touches[0],{passive:true});
$('.hero').addEventListener('touchend',e=>{
  const end=e.changedTouches[0];
  if(!touch)return;
  const dx=end.clientX-touch.clientX;
  if(Math.abs(dx)>60 && Math.abs(dx)>Math.abs(end.clientY-touch.clientY)*2) showRoom(current-Math.sign(dx));
},{passive:true});
$('#share').onclick=async()=>{
  const link=new URL(location.pathname,location.href);
  link.hash='rooms';
  link.searchParams.set('view',rooms[current][0]);
  if(ar)link.searchParams.set('lang','ar');
  if(link.protocol==='file:'){
    $('#notice').textContent=t('Sharing needs a hosted link','المشاركة متاحة بعد نشر الموقع');
  }else{
    if(navigator.share){
      try{await navigator.share({title:'Design View · '+rooms[current][1],url:link.href});return}
      catch(e){if(e.name==='AbortError')return}
    }
    try{await navigator.clipboard.writeText(link.href);$('#notice').textContent=t('View link copied','تم نسخ الرابط')}
    catch{prompt(t('Copy this link','انسخ الرابط'),link.href)}
  }
  setTimeout(()=>$('#notice').textContent='',3200);
};

const plans=[
  [t('Apartment','شقة'),800,5,'reception',t('One residence with connected rooms and free movement.','وحدة سكنية بغرف متصلة وحرية حركة داخلها.')],
  [t('Villa or duplex','فيلا أو دوبلكس'),1400,8,'terrace',t('Multiple levels, interior spaces and outdoor areas.','أكتر من دور مع المساحات الداخلية والخارجية.')],
  [t('City & tower','برج ومحيطه'),2200,12,'tower-masterpiece',t('Explore the building and its surroundings, then enter a show unit.','استكشف المبنى والمنطقة المحيطة وادخل وحدة نموذجية.')]
];
const extras=[
  [t('Daylight and sunset control','التحكم في ضوء النهار والغروب'),150,1],
  [t('Interactive appliances, taps and cabinets','أجهزة وصنابير وخزائن تفاعلية'),180,2],
  [t('Material and drawing views','عرض الخامات والرسومات الهندسية'),120,1]
];
let selected=Number(url.searchParams.get('plan'))||0;
if(!Object.hasOwn(plans,selected))selected=0;
const options=extras.map(([name,fee,days],i)=>{
  const label=document.createElement('label');
  label.innerHTML='<input type="checkbox"><span>'+name+'<br><small>'+t('+'+days+(days===1?' day':' days'),days===1?'يوم إضافي':'يومان إضافيان')+'</small></span><b dir="ltr">+'+usd(fee)+'</b>';
  const input=label.querySelector('input');
  input.checked=url.searchParams.getAll('extra').includes(String(i));
  input.onchange=quote;
  $('#extras').append(label);
  return input;
});
const cards=plans.map(([name,price,days,img,desc],i)=>{
  const b=document.createElement('button');
  b.className='plan';
  b.innerHTML='<img loading="lazy" src="assets/'+img+'.jpg" alt=""><span class="info"><strong>'+name+'</strong><small>'+desc+'</small><span class="amount">'+t('From ','من ')+'<bdi>'+usd(price)+'</bdi></span>'+daysText(days)+'</span>';
  b.onclick=()=>{selected=i;quote()};
  $('#plans').append(b);
  return b;
});
function quote(){
  const [plan,price,days]=plans[selected];
  const chosen=extras.filter((_,i)=>options[i].checked);
  const cost=usd(chosen.reduce((sum,item)=>sum+item[1],price));
  const time=daysText(chosen.reduce((sum,item)=>sum+item[2],days));
  cards.forEach((b,i)=>b.setAttribute('aria-pressed',i===selected));
  $('#total').textContent=cost;
  $('#duration').textContent=plan+' · '+time;
  const items=chosen.map(x=>x[0]).join(t(', ','، '))||t('None','بدون');
  return t('Hi Design View! I’d like a walkable 3D tour.','أهلًا ديزاين فيو، محتاج جولة تفاعلية للمشروع ده.')+
    '\n'+plan+' · '+cost+' USD · '+time+'\n'+t('Extras: ','الإضافات: ')+items+'\n'+
    t('Can you confirm the quote and earliest start date?','ممكن تأكدوا السعر وأقرب موعد للبدء؟');
}
quote();
$('#lang').onclick=()=>{
  const link=new URL(location.href);
  link.search=projectParams().toString();
  link.searchParams.set('lang',ar?'en':'ar');
  location.assign(link.href);
};
let previousRequest;
$('#request').onclick=()=>{
  const text=quote();
  if(text!==previousRequest)$('textarea').value=text;
  previousRequest=text;
  $('#copy').textContent=t('Copy request','انسخ الطلب');
  $('#brief').showModal();
};
$('#copy').onclick=async()=>{
  try{
    await navigator.clipboard.writeText($('textarea').value);
    $('#copy').textContent=t('Copied ✓','تم النسخ ✓');
  }catch{
    $('textarea').select();
    $('#copy').textContent=t('Select Copy on your device','اختار نسخ من جهازك');
  }
};
$('textarea').oninput=()=>$('#copy').textContent=t('Copy request','انسخ الطلب');
const faq=[
  [t('How is this different from a 360° photo?','إيه الفرق بين الجولة وصورة ٣٦٠ درجة؟'),t('You choose where to walk and where to look. In the demo, drag to look around and use the on-screen pad or arrow keys to move. Try the kitchen controls to see optional interactions.','بتختار مكانك واتجاه نظرك بحرية. اسحب لتغيير زاوية الرؤية واستخدم أزرار الحركة أو الأسهم. جرّب أدوات المطبخ عشان تشوف مثال للإضافات.')],
  [t('Will buyers need an app?','هل العميل محتاج تطبيق؟'),t('The demo runs in a browser with WebGL 2. Performance depends on the device. If the scene struggles on a phone, try a recent desktop browser. The gallery shows still renders. Lighting and detail in live 3D can differ.','الجولة بتشتغل في متصفح يدعم WebGL 2. الأداء حسب الجهاز، ولو الحركة بطيئة على الموبايل جرّب الكمبيوتر. صور المعرض رندرات ثابتة والإضاءة والتفاصيل ممكن تختلف في الجولة.')],
  [t('What should I send for a quote?','أبعت إيه عشان أعرف السعر؟'),t('Start with a dimensioned floor plan, area, number of floors and target date. Add a 3D model or reference images if available. Send files directly in your conversation with the studio.','ابعت مخطط بالأبعاد والمساحة وعدد الأدوار والموعد المطلوب. لو متاح موديل أو صور مرجعية ابعتها مع الطلب في محادثة الاستوديو.')],
  [t('What can change the estimate?','إيه اللي ممكن يغيّر التقدير؟'),t('Area, model readiness, custom furniture and the number of spaces can change production time and cost. Confirm hosting, revisions, deliverables and payment terms with us before booking.','المساحة وجاهزية الموديل والأثاث المخصص وعدد الفراغات بتأثر على الوقت والتكلفة. بنتفق على الاستضافة والتعديلات والتسليم والدفع قبل الحجز.')]
];
for(const [q,a] of faq){
  const d=document.createElement('details');
  d.innerHTML='<summary>'+q+'</summary><p>'+a+'</p>';
  $('#answers').append(d);
}
function projectParams(){
  const params=new URLSearchParams();
  if(ar) params.set('lang','ar');
  params.set('view',rooms[current][0]);
  params.set('plan',selected);
  options.forEach((item,i)=>{if(item.checked)params.append('extra',i)});
  return params;
}
for(const link of all('a[href^="tour.html"]')){
  link.addEventListener('click',()=>{link.search=projectParams().toString()});
}


