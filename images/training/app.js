/* global document, URL, requestAnimationFrame */
import {createServe} from './serve-physics.mjs';
import {createCourtView,FRAME,launchVector} from './court-view.mjs';


const scene=document.querySelector('#scene'),status=document.querySelector('#status');
const serveButton=document.querySelector('#serve'),powerInput=document.querySelector('#power');
const backgrounds=Object.fromEntries(['left','center','right'].map(position=>[position,new URL(`./assets/serve-${position}.webp`,import.meta.url).href]));
const targetPresets={
  leftFarRight:{name:'дальний правый угол',points:[[866/1536,393/864],[942/1536,393/864],[958/1536,414/864],[850/1536,414/864]]},
  centerFarRight:{name:'дальний правый угол',points:[[871/1536,405/864],[946/1536,405/864],[960/1536,425/864],[856/1536,425/864]]},
  rightFarLeft:{name:'дальний левый угол',points:[[634/1536,433/864],[709/1536,432/864],[725/1536,452/864],[614/1536,452/864]]},
};
const serveTargets={left:'leftFarRight',center:'centerFarRight',right:'rightFarLeft'};
const targetFor=position=>targetPresets[serveTargets[position]];

const views=Object.fromEntries(Object.keys(backgrounds).map(position=>[position,createCourtView(position)]));
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
let selected='center',aim={x:0,z:4.6},flight=null,frameStart=null;
let attempts=0,hits=0,seriesComplete=false;
function part(parent,className){
  const el=document.createElement('div');
  el.className=className;
  parent.append(el);
  return el;
}

const court=part(scene,'training-court');
const target=part(court,'target-zone');
target.setAttribute('aria-label','Цель на дальней половине площадки');
const shadow=part(court,'training-shadow');
const ball=part(court,'training-ball');
const landing=part(court,'landing-marker');
const crosshair=part(court,'training-aim');
const counter=part(scene,'counter');

const controls=Array.from(document.querySelectorAll('.position'));
function syncControls(){
  for(const b of controls)b.disabled=Boolean(flight)||seriesComplete;
  powerInput.disabled=Boolean(flight)||seriesComplete;
  serveButton.disabled=Boolean(flight);
}
function updateCounter(){counter.textContent='Попадания: '+hits+' / Попытки: '+attempts;}
function positionElement(el,p){
  el.hidden=!p;
  if(!p)return;
  el.style.left=(100*p.u/FRAME.width)+'%';
  el.style.top=(100*p.v/FRAME.height)+'%';
}
function launchPoint(){return {x:views[selected].launchX,y:2.35,z:-8.5};}
function updateAim(){
  positionElement(crosshair,views[selected].project(aim));
  scene.setAttribute('aria-label','Волейбольная площадка. Прицел: '+aim.x.toFixed(1)+' м поперёк, '+aim.z.toFixed(1)+' м за сеткой');
}
function updateTarget(){
  const {name,points}=targetFor(selected);
  target.style.clipPath='polygon('+points.map(([x,y])=>(100*x)+'% '+(100*y)+'%').join(',')+')';
  status.textContent='Цель: '+name;
  updateAim();
}
function selectPosition(position){
  if(flight||seriesComplete)return;
  selected=position;
  aim={x:0,z:4.6};
  landing.className='landing-marker';
  shadow.hidden=true;
  ball.hidden=true;
  scene.style.backgroundImage='url("'+backgrounds[position]+'")';
  for(const button of controls){
    const active=button.dataset.position===position;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  }
  updateTarget();
}
function placeAim(x,z){
  aim={x:clamp(x,-3.85,3.85),z:clamp(z,1.4,7.85)};
  updateAim();
}
scene.addEventListener('pointerdown',event=>{
  if(flight||seriesComplete||event.button!==0||event.target.closest('a,button,input,label,.bottom-ui,.topbar'))return;
  const rect=court.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  const view=views[selected];
  const p=view.unproject((event.clientX-rect.left)/rect.width*FRAME.width,(event.clientY-rect.top)/rect.height*FRAME.height);
  if(p&&p.z>=0&&p.z<=9&&Math.abs(p.x)<=5){
    placeAim(p.x,p.z);
    scene.focus({preventScroll:true});
  }
});
scene.addEventListener('keydown',event=>{
  if(flight||seriesComplete||event.target!==scene)return;
  const moves={ArrowLeft:[-.35,0],ArrowRight:[.35,0],ArrowUp:[0,.35],ArrowDown:[0,-.35]};
  if(Object.hasOwn(moves,event.key)){
    event.preventDefault();
    const [x,z]=moves[event.key];
    placeAim(aim.x+x,aim.z+z);
  }else if(event.key===' '||event.key==='Enter'){
    event.preventDefault();
    serve();
  }
});
powerInput.addEventListener('input',()=>{document.querySelector('#power-value').textContent=powerInput.value+'%';});

function renderFlight(p){
  const view=views[selected],visual=view.project(p),floor=view.project({x:p.x,z:p.z});
  positionElement(ball,visual);
  positionElement(shadow,floor);
  if(visual)ball.style.width=(100*.21*visual.scale/FRAME.width)+'%';
  if(floor){
    shadow.style.width=(100*.36*floor.scale/FRAME.width)+'%';
    shadow.style.opacity=(.46/(1+p.y*.48)).toFixed(2);
  }
}

const resultText={
  hit:'ПОПАДАНИЕ',
  in_court:'МИМО МИШЕНИ: в площадке',
  net:'СЕТКА',
  out:'АУТ',
};
function finish(event){
  if(event.reason==='first_contact'||event.reason==='outside_opponent_court'){
    positionElement(landing,views[selected].project(event.point));
    landing.className='landing-marker '+(event.kind==='in_court'?'wrong':event.kind);
  }
  if(event.kind==='hit')hits++;
  updateCounter();
  flight=null;
  status.textContent=resultText[event.kind];
  if(attempts===10){
    seriesComplete=true;
    status.textContent=resultText[event.kind]+' · Серия завершена: '+hits+'/10 ('+Math.round(hits*10)+'%)';
    serveButton.textContent='↻';
    serveButton.setAttribute('aria-label','Новая серия');
  }
  syncControls();
}
function frame(timestamp){
  frameStart??=timestamp;
  const elapsed=(timestamp-frameStart)/1000;
  renderFlight(flight.at(elapsed));
  if(elapsed>=flight.event.time)finish(flight.event);
  else requestAnimationFrame(frame);
}
function reset(){
  attempts=0;hits=0;seriesComplete=false;
  serveButton.textContent='🏐';
  serveButton.setAttribute('aria-label','Подать');
  selectPosition(selected);
  updateCounter();syncControls();
}
function serve(){
  if(flight)return;
  if(seriesComplete){reset();return;}
  const start=launchPoint(),view=views[selected];
  const polygon=targetFor(selected).points.map(([x,y])=>{
    const p=view.unproject(x*FRAME.width,y*FRAME.height);
    if(!p)throw new Error('Target outside camera geometry');
    return [p.x,p.z];
  });
  const power=Number(powerInput.value)/100;
  flight=createServe({...start,...launchVector(start,aim,power),target:polygon});
  attempts++;
  frameStart=null;
  landing.className='landing-marker';
  status.textContent='Подача '+attempts+'/10: мяч летит…';
  syncControls();
  requestAnimationFrame(frame);
}
for(const button of controls)button.onclick=()=>selectPosition(button.dataset.position);
serveButton.onclick=serve;
selectPosition(selected);
updateCounter();
