/* global document, URL */
const scene=document.querySelector('#scene'),status=document.querySelector('#status');
const backgrounds = Object.fromEntries(
  ['left', 'center', 'right'].map(position => [
    position, new URL(`./assets/serve-${position}.webp`, import.meta.url).href,
  ]),
);
let selected='center';
function selectPosition(position){selected=position;scene.style.backgroundImage=`url("${backgrounds[position]}")`;document.querySelectorAll('.position').forEach(button=>button.classList.toggle('active',button.dataset.position===position));status.textContent=`Подача из ${position==='left'?'левой':position==='right'?'правой':'центральной'} позиции`}
document.querySelectorAll('.position').forEach(button=>button.onclick=()=>selectPosition(button.dataset.position));
document.querySelector('#serve').onclick=()=>{status.textContent=`Подача: ${selected==='left'?'левая':selected==='right'?'правая':'центральная'} позиция`;};
selectPosition(selected);
