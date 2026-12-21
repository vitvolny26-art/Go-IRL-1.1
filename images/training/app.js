/* global document, URL, setTimeout */
const scene=document.querySelector('#scene'),status=document.querySelector('#status'),serveButton=document.querySelector('#serve');
const backgrounds=Object.fromEntries(['left','center','right'].map(position=>[position,new URL(`./assets/serve-${position}.webp`,import.meta.url).href]));
const targetZones={left:{x:.24,y:.35,name:'дальний левый угол'},center:{x:.50,y:.32,name:'центр площадки'},right:{x:.76,y:.35,name:'дальний правый угол'}};
const serveOffsets=[0,.16,-.12,.28,-.22,.08,-.32,.19,-.06,.11];
let selected='center',serving=false,attempts=0,hits=0,serveIndex=0,seriesComplete=false;
const target=document.createElement('div');target.className='target-zone';scene.append(target);
const ball=document.createElement('div');ball.className='training-ball';scene.append(ball);
const landing=document.createElement('div');landing.className='landing-marker';scene.append(landing);
const counter=document.createElement('div');counter.className='counter';scene.append(counter);
function updateTarget(){const zone=targetZones[selected];target.style.left=`${zone.x*100}%`;target.style.top=`${zone.y*100}%`;target.textContent='◎';if(!seriesComplete)status.textContent=`Подача из ${selected==='left'?'левой':selected==='right'?'правой':'центральной'} позиции → ${zone.name}`}
function selectPosition(position){if(serving||seriesComplete)return;selected=position;scene.style.backgroundImage=`url("${backgrounds[position]}")`;document.querySelectorAll('.position').forEach(button=>button.classList.toggle('active',button.dataset.position===position));updateTarget()}
function classifyServe(landingX){const error=Math.abs(landingX-targetZones[selected].x);if(error<=.09)return{type:'hit',text:`ПОПАДАНИЕ: ${targetZones[selected].name}`};if(landingX<.08||landingX>.92)return{type:'out',text:'АУТ: мяч за боковой линией'};return{type:'wrong',text:'ДРУГАЯ ЗОНА: цель не поражена'}}
function startNewSeries(){attempts=0;hits=0;serveIndex=0;seriesComplete=false;serveButton.textContent='🏐';counter.textContent='Попадания: 0 / Попытки: 0';landing.className='landing-marker';updateTarget()}
function serve(){if(serving)return;if(seriesComplete){startNewSeries();return}serving=true;attempts++;const zone=targetZones[selected],landingX=Math.max(.03,Math.min(.97,zone.x+serveOffsets[serveIndex%serveOffsets.length]));serveIndex++;ball.style.left='50%';ball.style.top='87%';ball.classList.remove('flying');void ball.offsetWidth;ball.classList.add('flying');ball.style.setProperty('--target-x',`${landingX*100}%`);ball.style.setProperty('--target-y','35%');status.textContent=`Подача ${attempts}/10: мяч летит к цели…`;setTimeout(()=>{serving=false;const result=classifyServe(landingX);landing.style.left=`${landingX*100}%`;landing.style.top='35%';landing.className=`landing-marker ${result.type}`;if(result.type==='hit')hits++;counter.textContent=`Попадания: ${hits} / Попытки: ${attempts}`;if(attempts>=10){seriesComplete=true;serveButton.textContent='↻';status.textContent=`Серия завершена: ${hits}/10 (${Math.round(hits/10*100)}%)`}else status.textContent=result.text},900)}
document.querySelectorAll('.position').forEach(button=>button.onclick=()=>selectPosition(button.dataset.position));
serveButton.onclick=serve;
selectPosition(selected);
