const KEY_STEPS=Object.freeze({
 ArrowUp:'0,1',ArrowDown:'0,-1',ArrowLeft:'-1,0',ArrowRight:'1,0',
 w:'0,1',s:'0,-1',a:'-1,0',d:'1,0'
});
/** Keyboard and onscreen buttons share the same one-metre action. */
export function stepForKey(key){return KEY_STEPS[key]??KEY_STEPS[String(key).toLowerCase()]??null;}
export function acceptsMovementKey(event){
 if(event.ctrlKey||event.metaKey||event.altKey||event.isComposing)return false;
 const target=event.target;
 if(['INPUT','SELECT','TEXTAREA'].includes(target?.tagName)||target?.isContentEditable)return false;
 return stepForKey(event.key)!==null;
}
export function attachMovementKeys(doc,win,buttons){
 const byStep=new Map(buttons.map(b=>[b.dataset.step,b])),held=new Set();
 const clear=()=>{for(const b of held)b.classList.remove('key-active');held.clear();};
 doc.addEventListener('keydown',e=>{
  if(!acceptsMovementKey(e))return;
  const b=byStep.get(stepForKey(e.key));if(!b)return;
  e.preventDefault();
  b.classList.add('key-active');held.add(b);
  if(!e.repeat)b.click();
 });
 doc.addEventListener('keyup',e=>{
  const b=byStep.get(stepForKey(e.key));if(b){b.classList.remove('key-active');held.delete(b);}
 });
 win.addEventListener('blur',clear);
}
