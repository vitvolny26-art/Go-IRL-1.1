/* global document */
import {sandGrains,beachPlanes} from './visual-style.mjs';
import {sandRayRow,sandPixelIndex} from './sand-material.mjs';
import {skyUV} from './sky-material.mjs';
/** Software perspective renderer for browsers without GPU WebGL support.
 * Uses the same world coordinates in metres, not a pre-rendered picture.
 */
export const NEAR=.08;
export function cameraPoint(p,s){
 const dx=p[0]-s.x,dy=p[1]-s.y,dz=p[2]-s.z;
 const sy=Math.sin(s.yaw),cy=Math.cos(s.yaw),sp=Math.sin(s.pitch),cp=Math.cos(s.pitch);
 return [dx*cy-dz*sy,-dx*sy*sp+dy*cp-dz*cy*sp,dx*sy*cp+dy*sp+dz*cy*cp];
}
export function clipNear(poly,near=NEAR){
 if(!poly.length)return [];
 const out=[];
 for(let i=0;i<poly.length;i++){
  const a=poly[(i+poly.length-1)%poly.length],b=poly[i],ai=a[2]>=near,bi=b[2]>=near;
  if(ai!==bi){const t=(near-a[2])/(b[2]-a[2]);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,near]);}
  if(bi)out.push(b);
 }
 return out;
}
export function projectView(p,width,height,fov){
 if(p[2]<NEAR-1e-10)return null;
 const f=height/(2*Math.tan(fov*Math.PI/360));
 return [width/2+p[0]*f/p[2],height/2-p[1]*f/p[2],f/p[2]];
}
const quad=(x,z,w,l,y=0)=>[[x-w/2,y,z-l/2],[x+w/2,y,z-l/2],[x+w/2,y,z+l/2],[x-w/2,y,z+l/2]];
function box(x,y,z,w,h,l,color){
 const v=[[x-w/2,y-h/2,z-l/2],[x+w/2,y-h/2,z-l/2],[x+w/2,y+h/2,z-l/2],[x-w/2,y+h/2,z-l/2],[x-w/2,y-h/2,z+l/2],[x+w/2,y-h/2,z+l/2],[x+w/2,y+h/2,z+l/2],[x-w/2,y+h/2,z+l/2]];
 return [[0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[0,3,7,4],[1,5,6,2]].map(f=>({vertices:f.map(i=>v[i]),color}));
}
export function courtPrimitives(d,c){
 const floor=[{vertices:quad(-51.5,0,137,240,-.009),color:'#c9b797'},{vertices:quad(0,0,d.ground.width,d.ground.length,0),color:'#dcc5a0'},...d.lines.map(a=>({vertices:quad(a.x,a.z,a.width,a.length,.002),color:'#175580'}))];
 const solids=[],wires=[],n=d.net;
 for(const p of d.posts){
  solids.push(...box(p.x,p.height/2,0,.09,p.height,.09,'#46546a'),...box(p.x,.875,0,.22,1.75,.22,'#1b577b'));
  for(const y of [n.top,n.bottom])wires.push({a:[Math.sign(p.x)*c.netLength/2,y,0],b:[p.x,y,0],color:'#edf0ed',size:.012});
 }
 for(const y of [n.top-c.tape/2,n.bottom+c.tape/2])solids.push(...box(0,y,0,c.netLength,c.tape,.012,'#1b4179'));
 for(const x of [-4+c.line/2,4-c.line/2])solids.push(...box(x,n.bottom+.5,0,c.line,c.netDepth,.015,'#f3efe3'));
 for(let i=0;i<=Math.round(c.netLength/c.mesh);i++){const x=n.minX+i*c.mesh;wires.push({a:[x,n.bottom,0],b:[x,n.top,0],color:'#62636a',size:.004});}
 for(let i=0;i<=Math.round(c.netDepth/c.mesh);i++){const y=n.bottom+i*c.mesh;wires.push({a:[n.minX,y,0],b:[n.maxX,y,0],color:'#62636a',size:.004});}
 for(const a of d.antennas){wires.push({a:[a.x,a.bottom,0],b:[a.x,n.top,0],color:'#f5f0e2',size:c.antennaDiameter});for(let i=0;i<8;i++)wires.push({a:[a.x,n.top+i*.1,0],b:[a.x,n.top+(i+1)*.1,0],color:i%2?'#f5f0e2':'#df332f',size:c.antennaDiameter});}
 const shadows=d.posts.map(p=>({vertices:[[p.x-.12,.001,0],[p.x+.12,.001,0],[p.x+.12+.48*p.height,.001,-.55*p.height],[p.x-.12+.48*p.height,.001,-.55*p.height]],color:'rgba(81,74,55,.16)'}));
 const sea=beachPlanes().map(b=>({vertices:quad(b.x,b.z,b.w,b.l,b.y),color:b.color}));
 return {floor,sea,solids,wires,shadows,grains:sandGrains()};
}
function clippedSegment(a,b){
 if(a[2]<NEAR&&b[2]<NEAR)return null;
 if(a[2]<NEAR){const t=(NEAR-a[2])/(b[2]-a[2]);a=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,NEAR];}
 if(b[2]<NEAR){const t=(NEAR-b[2])/(a[2]-b[2]);b=[b[0]+(a[0]-b[0])*t,b[1]+(a[1]-b[1])*t,NEAR];}
 return [a,b];
}
export function createSoftwareRenderer(canvas,c){
 const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('Canvas 2D unavailable');
 let model=null,photo=null,raster=null,skyPhoto=null,skyRaster=null,skyCacheKey=null;
 function drawSkyPhoto(s,w,h,fov){
  const scale=Math.min(1,960/w,720/h),rw=Math.max(1,Math.round(w*scale)),rh=Math.max(1,Math.round(h*scale));
  if(!skyRaster)skyRaster=document.createElement('canvas');
  const key=[rw,rh,s.yaw,s.pitch,fov].join(':');
  if(skyCacheKey!==key){
   if(skyRaster.width!==rw||skyRaster.height!==rh){skyRaster.width=rw;skyRaster.height=rh;}
   const rc=skyRaster.getContext('2d'),frame=rc.createImageData(rw,rh),out=frame.data;
   const f=rh/(2*Math.tan(fov*Math.PI/360)),sp=Math.sin(s.pitch),cp=Math.cos(s.pitch),sn=Math.sin(s.yaw),cs=Math.cos(s.yaw);
   const dx=cs/f,dz=sn/f,sx=(.5-rw/2)/f;
   for(let y=0;y<rh;y++){
    const sy=(rh/2-y-.5)/f,forward=cp-sy*sp,dy=sy*cp+sp;
    let vx=sx*cs+sn*forward,vz=sx*sn-cs*forward;
    for(let x=0;x<rw;x++,vx+=dx,vz+=dz){
     const [u,v]=skyUV(vx,dy,vz);
     const i=4*(Math.min(skyPhoto.h-1,Math.floor(v*skyPhoto.h))*skyPhoto.w+Math.floor(u*skyPhoto.w)),j=4*(y*rw+x);
     out[j]=skyPhoto.pixels[i];out[j+1]=skyPhoto.pixels[i+1];out[j+2]=skyPhoto.pixels[i+2];out[j+3]=255;
    }
   }
   rc.putImageData(frame,0,0);skyCacheKey=key;
  }
  ctx.drawImage(skyRaster,0,0,w,h);
 }

 function drawPhoto(s,w,h,fov){
  const scale=Math.min(1,960/w,720/h),rw=Math.max(1,Math.round(w*scale)),rh=Math.max(1,Math.round(h*scale));
  if(!raster)raster=document.createElement('canvas');
  if(raster.width!==rw||raster.height!==rh){raster.width=rw;raster.height=rh;}
  const rc=raster.getContext('2d'),frame=rc.createImageData(rw,rh),out=frame.data;
  for(let y=0;y<rh;y++){
   const row=sandRayRow(s,y+.5,rw,rh,fov);if(!row)continue;
   let x=row.x,z=row.z;const fade=Math.min(.92,Math.max(0,(row.t-16)/95));
   for(let col=0;col<rw;col++,x+=row.dx,z+=row.dz){
    if(x<-120||x>17||Math.abs(z)>120)continue;
    const i=sandPixelIndex(x,z,photo.size),j=4*(y*rw+col);
    for(let c=0;c<3;c++)out[j+c]=Math.min(255,Math.round((photo.pixels[i+c]*(1-fade)+photo.mean[c]*fade)*1.28));
    out[j+3]=255;
   }
  }
  rc.putImageData(frame,0,0);ctx.drawImage(raster,0,0,w,h);
 }
 return {setSkyImage(img){
  const c=document.createElement('canvas');c.width=2048;c.height=1024;
  const r=c.getContext('2d',{willReadFrequently:true});r.drawImage(img,0,0,c.width,c.height);
  skyPhoto={w:c.width,h:c.height,pixels:r.getImageData(0,0,c.width,c.height).data};skyCacheKey=null;
 },setSandImage(img){
  const c=document.createElement('canvas');c.width=c.height=512;
  const r=c.getContext('2d',{willReadFrequently:true});r.drawImage(img,0,0,512,512);
  const pixels=r.getImageData(0,0,512,512).data,mean=[0,0,0];
  for(let i=0;i<pixels.length;i+=4)for(let j=0;j<3;j++)mean[j]+=pixels[i+j];
  for(let j=0;j<3;j++)mean[j]/=512*512;
  photo={pixels,size:512,mean};
 },setGeometry(d){model=courtPrimitives(d,c);},draw(s,w,h,fov,dpr=1){
  if(!model||w<=0||h<=0)return;
  const bw=Math.round(w*dpr),bh=Math.round(h*dpr);if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const sky=ctx.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#5a9ed0');sky.addColorStop(.60,'#d7e8eb');sky.addColorStop(1,'#e5e9e3');ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
  if(skyPhoto)drawSkyPhoto(s,w,h,fov);
  const pr=p=>projectView(p,w,h,fov),view=p=>cameraPoint(p,s);
  const polygon=item=>{const points=clipNear(item.vertices.map(view));if(points.length<3)return null;return {points:points.map(pr),color:item.color,depth:points.reduce((a,p)=>a+p[2],0)/points.length};};
  const paint=p=>{ctx.beginPath();p.points.forEach((v,i)=>{if(i===0)ctx.moveTo(v[0],v[1]);else ctx.lineTo(v[0],v[1]);});ctx.closePath();ctx.fillStyle=p.color;ctx.fill();};
  const land=polygon(model.floor[0]);if(land)paint(land);
  if(photo)drawPhoto(s,w,h,fov);
  for(const item of [...model.sea,...(photo?[]:[model.floor[1]])]){const p=polygon(item);if(p)paint(p);}
  // World-anchored grains change size and location with camera perspective.
  for(const light of [false,true]){ctx.beginPath();
   for(const g of model.grains){if(g.light!==light)continue;const p=pr(view([g.x,.001,g.z]));if(!p||p[0]<0||p[0]>w||p[1]<0||p[1]>h)continue;const size=Math.min(3,g.diameter*p[2]);if(size<.35)continue;ctx.rect(p[0],p[1],size,size*.65);}
   ctx.fillStyle=light?'rgba(255,251,233,.28)':'rgba(94,71,44,.12)';ctx.fill();
  }
  for(const item of model.shadows){const p=polygon(item);if(p)paint(p);}
  for(const item of model.floor.slice(2)){const p=polygon(item);if(p)paint(p);}
  const queue=model.solids.map(polygon).filter(Boolean).map(p=>({...p,kind:'poly'}));
  for(const e of model.wires){const seg=clippedSegment(view(e.a),view(e.b));if(!seg)continue;const [a,b]=seg.map(pr);queue.push({kind:'wire',a,b,color:e.color,width:Math.max(.35,Math.min(5,e.size*(a[2]+b[2])/2)),depth:(seg[0][2]+seg[1][2])/2});}
  queue.sort((a,b)=>b.depth-a.depth);
  for(const p of queue){if(p.kind==='poly')paint(p);else{ctx.beginPath();ctx.moveTo(p.a[0],p.a[1]);ctx.lineTo(p.b[0],p.b[1]);ctx.strokeStyle=p.color;ctx.lineWidth=p.width;ctx.stroke();}}
 }};
}
