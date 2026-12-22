/* global document, window, devicePixelRatio, ResizeObserver, Image, URL */
import * as T from 'three';
import {COURT,geometry} from './geometry.mjs';
import {cameraPreset,cameraState,moveCamera,renderPose} from './camera.mjs';
import {createSoftwareRenderer} from './software-renderer.mjs';
import {attachMovementKeys} from './controls.mjs';
import {sandTexturePixels,skyTexturePixels,beachPlanes} from './visual-style.mjs';
import {SAND_FILES,sandUV} from './sand-material.mjs';
import {SKY_FILE} from './sky-material.mjs';
let canvas=document.querySelector('canvas');
const status=document.querySelector('#status');
let renderer=null,software=null;
const probe=canvas.getContext('webgl2',{antialias:true,alpha:false});
if(probe){
 try{renderer=new T.WebGLRenderer({canvas,context:probe,antialias:true,alpha:false});}
 catch {renderer=null;}
}
if(renderer){
 renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio,1.25),2));
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
 document.querySelector('#rendererMode').textContent='WebGL 3D';
}else{
 // A failed WebGL initialization may have claimed this canvas; use a clean one.
 const replacement=canvas.cloneNode(false);canvas.replaceWith(replacement);canvas=replacement;
 software=createSoftwareRenderer(canvas,COURT);
 document.querySelector('#rendererMode').textContent='3D · программный рендер';
}
const scene=new T.Scene();
scene.background=new T.Color('#b9dbe9');
scene.fog=new T.FogExp2('#c4dce4',.011);
let skyDome=null;
const skyAsset=new URL('./court/textures/'+SKY_FILE,document.baseURI).href;
if(renderer){
 // Built-in sphere material avoids custom shader compatibility issues.
 const skyTex=new T.DataTexture(skyTexturePixels(),512,256,T.RGBAFormat);
 skyTex.colorSpace=T.SRGBColorSpace;skyTex.wrapS=T.RepeatWrapping;skyTex.magFilter=skyTex.minFilter=T.LinearFilter;skyTex.needsUpdate=true;
 skyDome=new T.Mesh(new T.SphereGeometry(280,48,32),new T.MeshBasicMaterial({map:skyTex,side:T.BackSide,depthWrite:false,fog:false,toneMapped:false}));
 skyDome.renderOrder=-10;skyDome.frustumCulled=false;scene.add(skyDome);
 new T.TextureLoader().load(skyAsset,tex=>{
  tex.colorSpace=T.SRGBColorSpace;tex.wrapS=T.RepeatWrapping;tex.wrapT=T.ClampToEdgeWrapping;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.needsUpdate=true;
  const previous=skyDome.material;
  skyDome.material=new T.ShaderMaterial({uniforms:{panorama:{value:tex}},side:T.BackSide,depthWrite:false,fog:false,toneMapped:false,
   vertexShader:`varying vec3 worldDirection;
    void main(){worldDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
   fragmentShader:`uniform sampler2D panorama;varying vec3 worldDirection;
    void main(){vec3 d=normalize(worldDirection);float u=fract(atan(d.z,d.x)/6.28318530718+0.5);float v=asin(clamp(d.y,-1.0,1.0))/3.14159265359+0.5;gl_FragColor=texture2D(panorama,vec2(u,v));
    #include <colorspace_fragment>
    }`});
  previous.dispose();skyTex.dispose();canvas.dataset.skyMaterial='photo-webgl';
 },undefined,()=>{canvas.dataset.skyMaterial='gradient-fallback';});
}
scene.add(new T.HemisphereLight('#e5f4ff','#ad977a',1.7));
const sun=new T.DirectionalLight('#fff5de',2.25);sun.position.set(-10,20,-12);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00015;sun.shadow.normalBias=.018;Object.assign(sun.shadow.camera,{left:-16,right:16,top:18,bottom:-18,near:1,far:55});scene.add(sun);
const camera=new T.PerspectiveCamera(66,1,.05,350);
const mat=(color,roughness=.85)=>new T.MeshStandardMaterial({color,roughness});
const lineMat=mat('#145582'), postMat=mat('#33445a',.52), paddingMat=mat('#175879',.68), tapeMat=mat('#123b70'), meshMat=mat('#343e48'), ropeMat=mat('#e7e7e4'), redMat=mat('#f04a3d'), whiteMat=mat('#f6f3e8');
function sandMat(w,l,color){
 const tex=new T.DataTexture(sandTexturePixels(),256,256,T.RGBAFormat);
 tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.repeat.set(w/2,l/2);tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;
 tex.anisotropy=renderer?Math.min(8,renderer.capabilities.getMaxAnisotropy()):1;tex.needsUpdate=true;
 return new T.MeshStandardMaterial({color,map:tex,bumpMap:tex,bumpScale:.017,roughness:.98});
}
let groundMaterials=null;
const sandAsset=name=>new URL('./court/textures/'+name,document.baseURI).href;
function loadPhotographicSand(materials,descriptors){
 const loader=new T.TextureLoader();
 Promise.all(Object.values(SAND_FILES).map(name=>loader.loadAsync(sandAsset(name)))).then(([diffuse,normal,rough])=>{
  diffuse.colorSpace=T.SRGBColorSpace;
  for(let i=0;i<materials.length;i++){
   const m=materials[i],uv=sandUV(...descriptors[i]);
   const configure=(source)=>{const tex=source.clone();tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(...uv.repeat);tex.offset.set(...uv.offset);tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());tex.needsUpdate=true;return tex;};
   const old=m.map;
   m.map=configure(diffuse);m.normalMap=configure(normal);m.roughnessMap=configure(rough);
   m.color.set('#ffffff');m.bumpMap=null;m.normalScale.set(.85,.85);m.roughness=1;m.needsUpdate=true;
   old?.dispose();
  }
  document.querySelector('canvas').dataset.sandMaterial='pbr';
 }).catch(()=>{document.querySelector('canvas').dataset.sandMaterial='procedural-fallback';});
}
function loadSoftwareSand(){
 const img=new Image();img.onload=()=>{try{software.setSandImage(img);canvas.dataset.sandMaterial='photo-cpu';drawSoftware();}catch{canvas.dataset.sandMaterial='procedural-fallback';}};
 img.onerror=()=>{canvas.dataset.sandMaterial='procedural-fallback';};img.src=sandAsset(SAND_FILES.diffuse);
}

function ground(g,w,l,y,m,x=0,z=0){const o=new T.Mesh(new T.PlaneGeometry(w,l),m);o.rotation.x=-Math.PI/2;o.position.set(x,y,-z);o.receiveShadow=true;g.add(o);return o;}
let courtGroup;
function box(g,w,h,l,x,y,z,m,shadow=true){const o=new T.Mesh(new T.BoxGeometry(w,h,l),m);o.position.set(x,y,z);o.castShadow=shadow;o.receiveShadow=true;g.add(o);return o;}
function cylinder(g,r,h,x,y,z,m,axis='y'){const o=new T.Mesh(new T.CylinderGeometry(r,r,h,12),m);if(axis==='x')o.rotation.z=Math.PI/2;o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;g.add(o);return o;}
function rebuild(category){
 if(courtGroup){scene.remove(courtGroup);courtGroup.traverse(o=>o.geometry?.dispose());}
 courtGroup=new T.Group();scene.add(courtGroup);
 const d=geometry(category), c=COURT,n=d.net;
 if(software){software.setGeometry(d);document.querySelector('#netValue').textContent=n.top.toFixed(2)+' м';drawSoftware();return;}
 // The surrounding terrain is visual only, the metric free zone is unchanged.
 if(!groundMaterials){
  groundMaterials=[sandMat(137,240,'#e7e2d7'),sandMat(d.ground.width,d.ground.length,'#ffffff')];
  loadPhotographicSand(groundMaterials,[[137,240,-51.5,0],[d.ground.width,d.ground.length,0,0]]);
  const environment=new T.Group();scene.add(environment);
  ground(environment,137,240,-.009,groundMaterials[0],-51.5);
  for(const b of beachPlanes())ground(environment,b.w,b.l,b.y,new T.MeshBasicMaterial({color:b.color,toneMapped:false}),b.x,b.z);
 }
 ground(courtGroup,d.ground.width,d.ground.length,0,groundMaterials[1]);
 for(const a of d.lines)box(courtGroup,a.width,.004,a.length,a.x,.002,a.z,lineMat,false);
 for(const p of d.posts){
  cylinder(courtGroup,.045,p.height,p.x,p.height/2,0,postMat);
  cylinder(courtGroup,.12,1.75,p.x,.875,0,paddingMat);
  for(const y of [n.top,n.bottom])cylinder(courtGroup,.006,Math.abs(p.x)-c.netLength/2,(p.x+Math.sign(p.x)*c.netLength/2)/2,y,0,ropeMat,'x');
 }
 // Transparent mesh made from actual 10-cm members, not a flat opaque texture.
 const grid=new T.Group();courtGroup.add(grid);
 const vs=new T.InstancedMesh(new T.BoxGeometry(.004,c.netDepth,.004),meshMat,Math.round(c.netLength/c.mesh)+1);
 const hs=new T.InstancedMesh(new T.BoxGeometry(c.netLength,.004,.004),meshMat,Math.round(c.netDepth/c.mesh)+1);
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
 renderer.shadowMap.needsUpdate=true;
}
let state=cameraPreset();
function setCamera(next){
 state=cameraState(state,next);
 // The court model uses +Z forward; the renderer uses -Z forward.
 const pose=renderPose(state);
 camera.position.set(...pose.position);
 if(skyDome)skyDome.position.copy(camera.position);
 camera.lookAt(...pose.lookAt);
 status.textContent='Камера: X '+state.x.toFixed(1)+' · Y '+state.y.toFixed(1)+' · Z '+state.z.toFixed(1)+' м';
 drawSoftware();
}
function reset(pos='center'){setCamera(cameraPreset(pos));}
function move(side,forward){setCamera(moveCamera(state,side,forward));}
for(const b of document.querySelectorAll('[data-camera]'))b.addEventListener('click',()=>reset(b.dataset.camera));
const stepButtons=Array.from(document.querySelectorAll('[data-step]'));for(const b of stepButtons)b.addEventListener('click',()=>{const [a,bv]=b.dataset.step.split(',').map(Number);move(a,bv);});
attachMovementKeys(document,window,stepButtons);
document.querySelector('#category').addEventListener('change',e=>rebuild(e.target.value));
document.querySelector('#fov').addEventListener('input',e=>{camera.fov=+e.target.value;camera.updateProjectionMatrix();document.querySelector('#fovVal').textContent=e.target.value+'°';drawSoftware();});
let last=null;
canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);last=[e.clientX,e.clientY];canvas.focus();});
canvas.addEventListener('pointermove',e=>{if(!last)return;setCamera({yaw:state.yaw-(e.clientX-last[0])*.005,pitch:state.pitch-(e.clientY-last[1])*.004});last=[e.clientX,e.clientY];});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,()=>last=null);
function drawSoftware(){if(software)software.draw(state,canvas.clientWidth,canvas.clientHeight,camera.fov,Math.min(devicePixelRatio,2));}
function resize(){const {clientWidth:w,clientHeight:h}=canvas;if(w&&h){if(renderer)renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();drawSoftware();}}
new ResizeObserver(resize).observe(canvas);
rebuild('men');reset('overview');resize();
if(software){
 loadSoftwareSand();
 const photo=new Image();photo.onload=()=>{try{software.setSkyImage(photo);canvas.dataset.skyMaterial='photo-cpu';drawSoftware();}catch{canvas.dataset.skyMaterial='gradient-fallback';}};
 photo.onerror=()=>{canvas.dataset.skyMaterial='gradient-fallback';};photo.src=skyAsset;
}
if(renderer)renderer.setAnimationLoop(()=>renderer.render(scene,camera));
