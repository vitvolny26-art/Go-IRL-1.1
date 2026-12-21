/* global document, URL, setTimeout */
const scene=document.querySelector('#scene'),status=document.querySelector('#status');
const backgrounds=Object.fromEntries(['left','center','right'].map(position=>[position,new URL(`./assets/serve-${position}.webp`,import.meta.url).href]));
const targetZones={left:{x:'24%',y:'35%',name:'дальний левый угол'},center:{x:'50%',y:'32%',name:'центр площадки'},right:{x:'76%',y:'35%',name:'дальний правый угол'}};
let selected='center',serving=false,attempts=0,hits=0;
const target=document.createElement('div');target.className='target-zone';scene.append(target);
const ball=document.createElement('div');ball.className='training-ball';scene.append(ball);
const counter=document.createElement('div');counter.className='counter';scene.append(counter);
function updateTarget(){const zone=targetZones[selected];target.style.left=zone.x;target.style.top=zone.y;target.textContent='◎';status.textContent=`Подача из ${selected==='left'?'левой':selected==='right'?'правой':'центральной'} позиции → ${zone.name}`}
function selectPosition(position){if(serving)return;selected=position;scene.style.backgroundImage=`url("${backgrounds[position]}")`;document.querySelectorAll('.position').forEach(button=>button.classList.toggle('active',button.dataset.position===position));updateTarget()}
function serve(){if(serving)return;serving=true;attempts++;const zone=targetZones[selected];ball.style.left='50%';ball.style.top='87%';ball.classList.remove('flying');void ball.offsetWidth;ball.classList.add('flying');ball.style.setProperty('--target-x',zone.x);ball.style.setProperty('--target-y',zone.y);status.textContent='Мяч летит к цели…';setTimeout(()=>{serving=false;hits++;counter.textContent=`Попадания: ${hits} / Попытки: ${attempts}`;status.textContent=`Попадание: ${zone.name}`},900)}
document.querySelectorAll('.position').forEach(button=>button.onclick=()=>selectPosition(button.dataset.position));
document.querySelector('#serve').onclick=serve;
selectPosition(selected);
