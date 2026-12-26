import { ParametricTowerEngine } from './tower3d.js';

const get=id=>document.getElementById(id);
const section=get('home'), stage=get('building'), host=get('webgl');
const arabic=document.documentElement.dir==='rtl';
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let floor=40, progress=40, frame, last=0, visible=true, engine;
const label=n=>String(n).padStart(2,'0');
let flight=null;
function enter(n){
  if(flight)return;
  const params=projectParams();
  params.set('tower','1');
  params.set('floor',n);
  const url='tour.html?'+params+'#/fl='+n+'&room=reception';
  if(reduced){location.assign(url);return}
  engine.autoOrbit=false;
  engine.selectedFloor=n;
  engine.targetLookY=engine.floorRecords[n-1].yCenter;
  engine.targetPolar=1.57;
  engine.targetRadius=9;
  flight=setTimeout(()=>location.assign(url),720);
  stage.classList.add('approaching');
}
window.addEventListener("pageshow",e=>{
  if(!e.persisted || !flight)return;
  flight=null;
  stage.classList.remove("approaching");
  reset();scrollTower();
});
function hover(n,x,y){
  const point=get('point');
  point.textContent=n?(arabic?'الدور ':'Floor ')+label(n)+' ↗':'';
  get('level').textContent=label(n||floor);
  if(n){
    point.style.left=Math.min(innerWidth-126,x+16)+'px';
    point.style.top=Math.max(8,y-48)+'px';
  }
}
function align(){
  const w=host.clientWidth,h=host.clientHeight;

  engine.camera.setViewOffset(w,h,0,0,w,h);
}
function reset(){
  engine.targetRadius=Math.min(105,Math.max(79,36*innerHeight/innerWidth));
  engine.targetPolar=1.57;
  engine.targetAzimuth=3.42;
  engine.autoOrbit=!reduced;
}
function scrollTower(){
  const span=section.offsetHeight-stage.offsetHeight;
  const beyond=Math.max(0,-section.getBoundingClientRect().top-span);
  const blend=reduced?1:Math.min(1,beyond/stage.offsetHeight);
  stage.style.transform=reduced?"none":"translateY("+Math.min(beyond,stage.offsetHeight)+"px)";
  stage.style.opacity=1-blend;
  stage.style.pointerEvents=beyond>60?"none":"";
  get("rooms").style.setProperty("--blend",blend);
  get("rooms").classList.toggle("ready",blend>.72);
  stage.style.setProperty("--chrome",Math.max(0,1-4*beyond/stage.offsetHeight));
  if(flight)return;
  const pct=Math.min(1,Math.max(0,-section.getBoundingClientRect().top/span));
  progress=40-39*pct;
  if(Math.abs(progress-Math.round(progress))<.05) progress=Math.round(progress);
  floor=Math.ceil(progress);
  engine.hoveredFloor=null;
  host.classList.remove('floor-hover');
  hover(null);
  engine.selectedFloor=floor;
  get('height').value=floor;
  get('height').setAttribute('aria-valuetext', (arabic?'الدور ':'Floor ')+floor);
  const full=engine.podiumH+engine.totalFloors*engine.floorH;
  const top=engine.podiumH+progress*engine.floorH;
  engine.targetLookY=top*.5+1;
  for(const rec of engine.floorRecords){
    const fraction=Math.min(1,Math.max(0,progress-rec.fl+1));
    rec.group.visible=fraction>0;
    rec.group.scale.y=Math.max(.001,fraction);
  }
  engine.crown.position.y=top;
  engine.crownGlow.position.y=top+1.5;
  engine.core.scale.y=top/full;
  engine.core.position.y=top/2;
  engine.shaft.scale.y=(top-1)/(full-1);
  engine.shaft.position.y=(top+1)/2;
  engine.elevatorFloor=Math.min(engine.elevatorFloor,progress);
}
function draw(now){
  if(!visible)return;
  if(engine.autoOrbit && !engine.hoveredFloor && !reduced){
    const travel=(40-progress)/39;
    engine.targetAzimuth=3.42+.15*Math.sin(now*.00012)-travel*.36;
    engine.targetPolar=1.57-travel*.38;
  }
  engine.update(Math.min(.05,(now-last)/1000),now/1000);
  last=now;
  frame=requestAnimationFrame(draw);
}
function fallback(){
  visible=false;
  cancelAnimationFrame(frame);
  window.removeEventListener('scroll',scrollTower);
  if(stage.querySelector('header'))get('rooms').prepend(stage.querySelector('header'));
  document.documentElement.classList.remove("loading-tower");
  stage.hidden=true;
  section.classList.remove('live');
}
try{
  stage.hidden=false;
  engine=new ParametricTowerEngine(host,{onFloorHover:hover,onFloorClick:enter});
  engine.orbitSpeed=0;
  engine.setTimeOfDay(.49);
  engine.scene.fog.density=.0026;
  engine.horizonRingMat.visible=engine.oceanRingMat.visible=false;
  engine.sunDir.set(.96,.145,.08).normalize();
  engine.skyMat.uniforms.uSunDir.value.copy(engine.sunDir);
  engine.oceanMat.uniforms.uSunDir.value.copy(engine.sunDir);
  engine.sunLight.position.copy(engine.sunDir).multiplyScalar(110);
  engine.hemiLight.intensity=1.25;
  engine.renderer.toneMappingExposure=.94;
  reset();
  engine.azimuth=engine.targetAzimuth;
  engine.polar=engine.targetPolar;
  engine.radius=reduced?engine.targetRadius:102;
  engine.lookY=reduced?19:26;
  engine.bloomPass.strength=.18;
  align();
  engine.update(.016,0);
  section.classList.add('live');
  document.documentElement.classList.remove('loading-tower');
  stage.prepend(document.querySelector('header'));
  get('webgl').setAttribute('aria-label',arabic?'برج تفاعلي من ٤٠ دور':'Interactive 40-storey tower');
  const requested=Number(new URLSearchParams(location.search).get('floor'));
  if(requested>=1 && requested<=40 && !location.hash){
    scrollTo({top:(40-requested)/39*(section.offsetHeight-stage.offsetHeight),behavior:'instant'});
  }else if(location.hash && get(location.hash.slice(1))){
    get(location.hash.slice(1)).scrollIntoView({behavior:'instant'});
  }
  scrollTower();
  window.addEventListener('scroll',scrollTower,{passive:true});
  window.addEventListener('resize',()=>{align();scrollTower()});
  get('height').oninput=e=>scrollTo({top:(40-e.target.value)/39*(section.offsetHeight-stage.offsetHeight),behavior:'instant'});
  get('visit').onclick=()=>enter(floor);
  get('closer').onclick=()=>engine.targetRadius=Math.max(18,engine.targetRadius*.8);
  get('farther').onclick=()=>engine.targetRadius=Math.min(105,engine.targetRadius*1.25);
  get('resetCamera').onclick=reset;
  host.querySelector('canvas').addEventListener('webglcontextlost',fallback);
  const observer=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    cancelAnimationFrame(frame);
    if(visible)frame=requestAnimationFrame(draw);
  });
  observer.observe(stage);
}catch(error){
  console.warn('Showing room previews',error);
  fallback();
}






