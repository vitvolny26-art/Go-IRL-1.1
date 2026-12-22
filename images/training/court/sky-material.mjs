// Real equirectangular image, CC0 Poly Haven Kloofendal 48d (Pure Sky).
export const SKY_FILE='kloofendal48d-sky.webp';
const TAU=2*Math.PI;
export function skyUV(x,y,z){
 // z is the Three.js renderer coordinate (canonical court Z is negated).
 const length=Math.hypot(x,y,z);if(!length)throw new RangeError('zero direction');
 const u=Math.atan2(z,x)/TAU+.5,v=.5-Math.asin(Math.max(-1,Math.min(1,y/length)))/Math.PI;
 return [u-Math.floor(u),v];
}
export function skyRay(s,screenX,screenY,w,h,fov){
 const f=h/(2*Math.tan(fov*Math.PI/360)),sx=(screenX-w/2)/f,sy=(h/2-screenY)/f;
 const sp=Math.sin(s.pitch),cp=Math.cos(s.pitch),sn=Math.sin(s.yaw),cs=Math.cos(s.yaw);
 const forward=cp-sy*sp;
 return [sx*cs+sn*forward,sy*cp+sp,sx*sn-cs*forward];
}
