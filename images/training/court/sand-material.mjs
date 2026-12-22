// Sand 03 by Charlotte Baglioni / Poly Haven, CC0. 1K WebP, two-metre repeat.
export const SAND_TILE_METERS=2;
export const SAND_FILES=Object.freeze({diffuse:'sand03-diffuse.webp',normal:'sand03-normal.webp',roughness:'sand03-roughness.webp'});
export function sandUV(w,l,x=0,z=0){
 return {repeat:[w/SAND_TILE_METERS,l/SAND_TILE_METERS],offset:[(x-w/2)/SAND_TILE_METERS,(z-l/2)/SAND_TILE_METERS]};
}
export function sandRayRow(s,screenY,w,h,fov){
 const f=h/(2*Math.tan(fov*Math.PI/360)),sy=(h/2-screenY)/f;
 const sp=Math.sin(s.pitch),cp=Math.cos(s.pitch),sn=Math.sin(s.yaw),cs=Math.cos(s.yaw);
 const dy=sy*cp+sp;if(dy>=-1e-5)return null;
 const t=-s.y/dy;if(t<=0||t>300)return null;
 const sx=(.5-w/2)/f,ax=sn*(cp-sy*sp),az=cs*(cp-sy*sp);
 return {x:s.x+t*(sx*cs+ax),z:s.z+t*(-sx*sn+az),dx:t*cs/f,dz:-t*sn/f,t};
}
export function sandPixelIndex(x,z,size){
 const u=x/SAND_TILE_METERS,v=-z/SAND_TILE_METERS;
 return 4*(Math.floor((v-Math.floor(v))*size)*size+Math.floor((u-Math.floor(u))*size));
}
