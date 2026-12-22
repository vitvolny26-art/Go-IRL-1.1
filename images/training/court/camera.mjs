const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function cameraPreset(pos='center'){
 if(pos==='overview'){const x=-8.5,y=14,z=-12.5;return{x,y,z,yaw:Math.atan2(-x,-z),pitch:Math.atan2(-y,Math.hypot(x,z))};}
 if(!Object.hasOwn({left:0,center:0,right:0},pos))throw new RangeError('Unknown camera preset');
 return{x:{left:-2.8,center:0,right:2.8}[pos],y:1.7,z:-9,yaw:0,pitch:-.035};
}
export function cameraState(current,next){
 const s={...current,...next};
 if(![s.x,s.y,s.z,s.yaw,s.pitch].every(Number.isFinite))throw new RangeError('Invalid camera state');
 return {...s,x:clamp(s.x,-9,9),y:clamp(s.y,1.2,22),z:clamp(s.z,-13,13),pitch:clamp(s.pitch,-1.55,1.45)};
}
export function moveCamera(s,side,forward){
 return cameraState(s,{x:s.x+Math.cos(s.yaw)*side+Math.sin(s.yaw)*forward,z:s.z-Math.sin(s.yaw)*side+Math.cos(s.yaw)*forward});
}
export function renderPose(s){
 return {position:[s.x,s.y,-s.z],lookAt:[s.x+Math.sin(s.yaw)*Math.cos(s.pitch),s.y+Math.sin(s.pitch),-(s.z+Math.cos(s.yaw)*Math.cos(s.pitch))]};
}
