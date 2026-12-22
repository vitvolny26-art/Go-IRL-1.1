/* global document, devicePixelRatio, ResizeObserver */
import * as T from 'three';
import {COURT,geometry} from './geometry.mjs';
import {cameraPreset,cameraState,moveCamera,renderPose} from './camera.mjs';
import {createSoftwareRenderer} from './software-renderer.mjs';
let canvas=document.querySelector('canvas');
const status=document.querySelector('#status');
let renderer=null,software=null;
const probe=canvas.getContext('webgl2');
if(probe){
 try{renderer=new T.WebGLRenderer({canvas,context:probe,antialias:true,alpha:false});}
 catch {renderer=null;}
}
if(renderer){
 renderer.setPixelRatio(Math.min(devicePixelRatio,2));
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
 document.querySelector('#rendererMode').textContent='WebGL 3D';
}else{
 // A failed WebGL initialization may have claimed this canvas; use a clean one.
 const replacement=canvas.cloneNode(false);canvas.replaceWith(replacement);canvas=replacement;
 software=createSoftwareRenderer(canvas,COURT);
 document.querySelector('#rendererMode').textContent='3D · программный рендер';
}
const scene=new T.Scene();
scene.background=new T.Color('#bedce8');
scene.add(new T.HemisphereLight('#fff5df','#b6a18a',2.1));
const sun=new T.DirectionalLight('#fff8e9',2.3);sun.position.set(-10,20,-12);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-16,right:16,top:18,bottom:-18,near:1,far:55});scene.add(sun);
const camera=new T.PerspectiveCamera(66,1,.05,150);
const mat=(color,roughness=.85)=>new T.MeshStandardMaterial({color,roughness});
const sandMat=mat('#e1bf87'), lineMat=mat('#0b4e7d'), postMat=mat('#33445a'), paddingMat=mat('#175879'), tapeMat=mat('#123b70'), meshMat=mat('#44494c'), ropeMat=mat('#e7e7e4'), redMat=mat('#f04a3d'), whiteMat=mat('#f6f3e8');
let courtGroup;
function box(g,w,h,l,x,y,z,m,shadow=true){const o=new T.Mesh(new T.BoxGeometry(w,h,l),m);o.position.set(x,y,z);o.castShadow=shadow;o.receiveShadow=true;g.add(o);return o;}
function cylinder(g,r,h,x,y,z,m,axis='y'){const o=new T.Mesh(new T.CylinderGeometry(r,r,h,12),m);if(axis==='x')o.rotation.z=Math.PI/2;o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;g.add(o);return o;}
function rebuild(category){
 if(courtGroup){scene.remove(courtGroup);courtGroup.traverse(o=>o.geometry?.dispose());}
 courtGroup=new T.Group();scene.add(courtGroup);
 const d=geometry(category), c=COURT,n=d.net;
 if(software){software.setGeometry(d);document.querySelector('#netValue').textContent=n.top.toFixed(2)+' м';drawSoftware();return;}
 box(courtGroup,80,.2,80,0,-.15,0,sandMat,false);
 // Actual playing/free surface, 18 × 26 m. Outline is not a game line.
 box(courtGroup,d.ground.width,.04,d.ground.length,0,-.02,0,sandMat,false);
 for(const a of d.lines)box(courtGroup,a.width,.004,a.length,a.x,.002,a.z,lineMat,false);
 for(const p of d.posts){
  cylinder(courtGroup,.045,p.height,p.x,p.height/2,0,postMat);
  cylinder(courtGroup,.12,1.75,p.x,.875,0,paddingMat);
  for(const y of [n.top,n.bottom])cylinder(courtGroup,.006,Math.abs(p.x)-c.netLength/2,(p.x+Math.sign(p.x)*c.netLength/2)/2,y,0,ropeMat,'x');
 }
 // Transparent mesh made from actual 10-cm members, not a flat opaque texture.
 const grid=new T.Group();courtGroup.add(grid);
 const vs=new T.InstancedMesh(new T.BoxGeometry(.003,c.netDepth,.003),meshMat,Math.round(c.netLength/c.mesh)+1);
 const hs=new T.InstancedMesh(new T.BoxGeometry(c.netLength,.003,.003),meshMat,Math.round(c.netDepth/c.mesh)+1);
 const m=new T.Matrix4();
 for(let i=0;i<vs.count;i++)vs.setMatrixAt(i,m.makeTranslation(n.minX+i*c.mesh,n.bottom+c.netDepth/2,0));
 for(let i=0;i<hs.count;i++)hs.setMatrixAt(i,m.makeTranslation(0,n.bottom+i*c.mesh,0));
 vs.receiveShadow=hs.receiveShadow=true;grid.add(vs,hs);
 for(const y of [n.top-c.tape/2,n.bottom+c.tape/2])box(courtGroup,c.netLength,c.tape,.012,0,y,0,tapeMat);
 for(const x of [-4+c.line/2,4-c.line/2])box(courtGroup,c.line,c.netDepth,.014,x,n.bottom+.5,0,whiteMat);
 for(const a of d.antennas){
  cylinder(courtGroup,c.antennaDiameter/2,a.top-a.bottom,a.x,(a.top+a.bottom)/2,.012,whiteMat);
  for(let i=0;i<8;i++)cylinder(courtGroup,c.antennaDiameter/2+.0004,.1,a.x,n.top+.05+i*.1,.012,i%2===0?redMat:whiteMat);
 }
 document.querySelector('#netValue').textContent=n.top.toFixed(2)+' м';
}
let state=cameraPreset();
function setCamera(next){
 state=cameraState(state,next);
 // The court model uses +Z forward; the renderer uses -Z forward.
 const pose=renderPose(state);
 camera.position.set(...pose.position);
 camera.lookAt(...pose.lookAt);
 status.textContent='Камера: X '+state.x.toFixed(1)+' · Y '+state.y.toFixed(1)+' · Z '+state.z.toFixed(1)+' м';
 drawSoftware();
}
function reset(pos='center'){setCamera(cameraPreset(pos));}
function move(side,forward){setCamera(moveCamera(state,side,forward));}
for(const b of document.querySelectorAll('[data-camera]'))b.addEventListener('click',()=>reset(b.dataset.camera));
for(const b of document.querySelectorAll('[data-step]'))b.addEventListener('click',()=>{const [a,bv]=b.dataset.step.split(',').map(Number);move(a,bv);});
document.querySelector('#category').addEventListener('change',e=>rebuild(e.target.value));
document.querySelector('#fov').addEventListener('input',e=>{camera.fov=+e.target.value;camera.updateProjectionMatrix();document.querySelector('#fovVal').textContent=e.target.value+'°';drawSoftware();});
let last=null;
canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);last=[e.clientX,e.clientY];canvas.focus();});
canvas.addEventListener('pointermove',e=>{if(!last)return;setCamera({yaw:state.yaw-(e.clientX-last[0])*.005,pitch:state.pitch-(e.clientY-last[1])*.004});last=[e.clientX,e.clientY];});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,()=>last=null);
canvas.addEventListener('keydown',e=>{const map={w:[0,1],s:[0,-1],a:[-1,0],d:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1],ArrowLeft:[-1,0],ArrowRight:[1,0]};const m=map[e.key];if(m){e.preventDefault();move(...m);}});
function drawSoftware(){if(software)software.draw(state,canvas.clientWidth,canvas.clientHeight,camera.fov,Math.min(devicePixelRatio,2));}
function resize(){const {clientWidth:w,clientHeight:h}=canvas;if(w&&h){if(renderer)renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();drawSoftware();}}
new ResizeObserver(resize).observe(canvas);
rebuild('men');reset('overview');resize();
if(renderer)renderer.setAnimationLoop(()=>renderer.render(scene,camera));
