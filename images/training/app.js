/* global document, URL, setTimeout */
const scene=document.querySelector('#scene'),status=document.querySelector('#status'),serveButton=document.querySelector('#serve');
const backgrounds=Object.fromEntries(['left','center','right'].map(position=>[position,new URL(`./assets/serve-${position}.webp`,import.meta.url).href]));
// Coordinates are measured on the original 1536 × 864 WebP frames, behind the net.
// Each preset is calibrated on the original frame for its camera position.
const targetPresets={
  leftFarRight:{name:'дальний правый угол',points:[[866/1536,393/864],[942/1536,393/864],[958/1536,414/864],[850/1536,414/864]]},
  centerFarRight:{name:'дальний правый угол',points:[[871/1536,405/864],[946/1536,405/864],[960/1536,425/864],[856/1536,425/864]]},
  rightFarLeft:{name:'дальний левый угол',points:[[634/1536,433/864],[709/1536,432/864],[725/1536,452/864],[614/1536,452/864]]},
};
const serveTargets={left:'leftFarRight',center:'centerFarRight',right:'rightFarLeft'};
const targetFor=position=>targetPresets[serveTargets[position]];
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
const serveOffsets=[0,.16,-.12,.48,-.22,.08,-.5,.19,-.06,.11];
let selected='center',serving=false,attempts=0,hits=0,serveIndex=0,seriesComplete=false;
const court=document.createElement('div');court.className='training-court';scene.append(court);
const target=document.createElement('div');target.className='target-zone';target.setAttribute('aria-label','Цель на дальней половине площадки');court.append(target);
const ball=document.createElement('div');ball.className='training-ball';court.append(ball);
const landing=document.createElement('div');landing.className='landing-marker';court.append(landing);
const counter=document.createElement('div');counter.className='counter';scene.append(counter);
function updateTarget(){
  const {name,points}=targetFor(selected);
  target.style.clipPath=`polygon(${points.map(([x,y])=>`${percent(x)} ${percent(y)}`).join(',')})`;
  if(!seriesComplete)status.textContent=`Подача из ${selected==='left'?'левой':selected==='right'?'правой':'центральной'} позиции → ${name}`;
}
function selectPosition(position){if(serving||seriesComplete)return;selected=position;scene.style.backgroundImage=`url("${backgrounds[position]}")`;document.querySelectorAll('.position').forEach(button=>button.classList.toggle('active',button.dataset.position===position));updateTarget()}
function classifyServe(landingX,landingY){
  const {name,points}=targetFor(selected);
  if(isInTarget(landingX,landingY,points))return{type:'hit',text:`ПОПАДАНИЕ: ${name}`};
  if(landingX<.08||landingX>.92)return{type:'out',text:'АУТ: мяч за боковой линией'};
  return{type:'wrong',text:'ДРУГАЯ ЗОНА: цель не поражена'};
}
function startNewSeries(){attempts=0;hits=0;serveIndex=0;seriesComplete=false;serveButton.textContent='🏐';counter.textContent='Попадания: 0 / Попытки: 0';landing.className='landing-marker';updateTarget()}
function serve(){if(serving)return;if(seriesComplete){startNewSeries();return}serving=true;attempts++;const [aimX,landingY]=targetCenter(targetFor(selected).points),landingX=Math.max(.03,Math.min(.97,aimX+serveOffsets[serveIndex%serveOffsets.length]));serveIndex++;ball.style.left='50%';ball.style.top='87%';ball.classList.remove('flying');void ball.offsetWidth;ball.classList.add('flying');ball.style.setProperty('--target-x',`${landingX*100}%`);ball.style.setProperty('--target-y',percent(landingY));status.textContent=`Подача ${attempts}/10: мяч летит к цели…`;setTimeout(()=>{serving=false;const result=classifyServe(landingX,landingY);landing.style.left=`${landingX*100}%`;landing.style.top=percent(landingY);landing.className=`landing-marker ${result.type}`;if(result.type==='hit')hits++;counter.textContent=`Попадания: ${hits} / Попытки: ${attempts}`;if(attempts>=10){seriesComplete=true;serveButton.textContent='↻';status.textContent=`Серия завершена: ${hits}/10 (${Math.round(hits/10*100)}%)`}else status.textContent=result.text},900)}
document.querySelectorAll('.position').forEach(button=>button.onclick=()=>selectPosition(button.dataset.position));
serveButton.onclick=serve;
selectPosition(selected);
