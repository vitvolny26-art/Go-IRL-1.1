/* global document, URL, setTimeout */
const scene=document.querySelector('#scene'),status=document.querySelector('#status'),serveButton=document.querySelector('#serve');
const backgrounds=Object.fromEntries(['left','center','right'].map(position=>[position,new URL(`./assets/serve-${position}.webp`,import.meta.url).href]));
const targetZones={
  left:{name:'дальний левый угол',points:[[.3208,.3463],[.4228,.34],[.43,.4009],[.31,.41]]},
  center:{name:'центр площадки',points:[[.4484,.3584],[.5516,.35],[.56,.4116],[.44,.42]]},
  right:{name:'дальний правый угол',points:[[.5772,.34],[.6792,.347],[.69,.41],[.57,.4009]]},
};
const percent=value=>`${value*100}%`;
function isInTarget(x,y,points){
  return points.every(([ax,ay],index)=>{
    const [bx,by]=points[(index+1)%points.length];
    return (bx-ax)*(y-ay)-(by-ay)*(x-ax)>=-1e-10;
  });
}
function targetCenter(points){
  return points.reduce(([x,y],[px,py])=>[x+px/points.length,y+py/points.length],[0,0]);
}
const serveOffsets=[0,.16,-.12,.28,-.22,.08,-.32,.19,-.06,.11];
let selected='center',serving=false,attempts=0,hits=0,serveIndex=0,seriesComplete=false;
const target=document.createElement('div');target.className='target-zone';target.setAttribute('aria-label','Цель на дальней половине площадки');scene.append(target);
const ball=document.createElement('div');ball.className='training-ball';scene.append(ball);
const landing=document.createElement('div');landing.className='landing-marker';scene.append(landing);
const counter=document.createElement('div');counter.className='counter';scene.append(counter);
function updateTarget(){
  const {name,points}=targetZones[selected];
  target.style.clipPath=`polygon(${points.map(([x,y])=>`${percent(x)} ${percent(y)}`).join(',')})`;
  if(!seriesComplete)status.textContent=`Подача из ${selected==='left'?'левой':selected==='right'?'правой':'центральной'} позиции → ${name}`;
}
function selectPosition(position){if(serving||seriesComplete)return;selected=position;scene.style.backgroundImage=`url("${backgrounds[position]}")`;document.querySelectorAll('.position').forEach(button=>button.classList.toggle('active',button.dataset.position===position));updateTarget()}
function classifyServe(landingX,landingY){
  const {name,points}=targetZones[selected];
  if(isInTarget(landingX,landingY,points))return{type:'hit',text:`ПОПАДАНИЕ: ${name}`};
  if(landingX<.08||landingX>.92)return{type:'out',text:'АУТ: мяч за боковой линией'};
  return{type:'wrong',text:'ДРУГАЯ ЗОНА: цель не поражена'};
}
function startNewSeries(){attempts=0;hits=0;serveIndex=0;seriesComplete=false;serveButton.textContent='🏐';counter.textContent='Попадания: 0 / Попытки: 0';landing.className='landing-marker';updateTarget()}
function serve(){if(serving)return;if(seriesComplete){startNewSeries();return}serving=true;attempts++;const [aimX,landingY]=targetCenter(targetZones[selected].points),landingX=Math.max(.03,Math.min(.97,aimX+serveOffsets[serveIndex%serveOffsets.length]));serveIndex++;ball.style.left='50%';ball.style.top='87%';ball.classList.remove('flying');void ball.offsetWidth;ball.classList.add('flying');ball.style.setProperty('--target-x',`${landingX*100}%`);ball.style.setProperty('--target-y',percent(landingY));status.textContent=`Подача ${attempts}/10: мяч летит к цели…`;setTimeout(()=>{serving=false;const result=classifyServe(landingX,landingY);landing.style.left=`${landingX*100}%`;landing.style.top=percent(landingY);landing.className=`landing-marker ${result.type}`;if(result.type==='hit')hits++;counter.textContent=`Попадания: ${hits} / Попытки: ${attempts}`;if(attempts>=10){seriesComplete=true;serveButton.textContent='↻';status.textContent=`Серия завершена: ${hits}/10 (${Math.round(hits/10*100)}%)`}else status.textContent=result.text},900)}
document.querySelectorAll('.position').forEach(button=>button.onclick=()=>selectPosition(button.dataset.position));
serveButton.onclick=serve;
selectPosition(selected);
