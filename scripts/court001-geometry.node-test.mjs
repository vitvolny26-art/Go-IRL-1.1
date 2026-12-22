import assert from 'node:assert/strict';import test from 'node:test';import {geometry,inCourt} from '../images/training/court/geometry.mjs';
const d=geometry();
test('court and free zone dimensions',()=>{assert.equal(d.court.maxX-d.court.minX,8);assert.equal(d.court.maxZ-d.court.minZ,16);assert.deepEqual(d.ground,{width:18,length:26,y:0});});
test('lines inside boundaries; no centre line',()=>{assert.equal(d.lines.length,4);for(const l of d.lines){assert.ok(Math.abs(l.x)+l.width/2<=4+1e-10);assert.ok(Math.abs(l.z)+l.length/2<=8+1e-10);assert.ok(l.width===.05||l.length===.05);}});
test('net dimensions and y offsets',()=>{assert.equal(d.net.z,0);assert.equal(d.net.top,2.43);assert.equal(d.net.maxX-d.net.minX,8.5);assert.equal(d.net.top-d.net.bottom,1);assert.equal(geometry('women').net.top,2.24);});
test('posts outside and antennae above net',()=>{assert.deepEqual(d.posts.map(p=>p.x),[-5,5]);assert.ok(d.posts.every(p=>p.height===2.55));for(const a of d.antennas){assert.ok(Math.abs(a.x)===4);assert.ok(Math.abs(a.top-a.bottom-1.8)<1e-10);assert.ok(Math.abs(a.top-d.net.top-.8)<1e-10);}});
test('legal boundary within court, points outside rejected',()=>{assert.ok(inCourt(4,8));assert.ok(!inCourt(4.01,0));assert.ok(!inCourt(0,-8.01));});
test('ball radius matches Ball001; invalid height profile rejected',()=>{assert.equal(d.ballRadius,.105);assert.throws(()=>geometry('unknown'));});

import {cameraPreset,cameraState,moveCamera,renderPose} from '../images/training/court/camera.mjs';
test('camera presets use three realistic court-relative positions',()=>{assert.equal(cameraPreset('left').x,-2.8);assert.equal(cameraPreset('center').x,0);assert.equal(cameraPreset('right').x,2.8);assert.equal(cameraPreset('center').z,-9);assert.ok(cameraPreset('overview').y>10);});
test('camera motion is a real one-metre translation',()=>{const p=cameraPreset();const a=moveCamera(p,0,1);assert.equal(a.z,p.z+1);assert.equal(moveCamera(p,1,0).x,p.x+1);const b=moveCamera({...p,yaw:Math.PI/2},0,1);assert.ok(Math.abs(b.x-1)<1e-10);});
test('renderer mapping preserves screen right and forward distance',()=>{const s=cameraPreset(),r=renderPose(s);assert.deepEqual(r.position,[0,1.7,9]);assert.ok(r.lookAt[2]<r.position[2]);assert.equal(renderPose(moveCamera(s,1,0)).position[0],1);});
test('camera navigation cannot mutate court geometry or exceed free zone',()=>{const d=geometry();const s=moveCamera(cameraPreset(),99,-99);assert.equal(s.x,9);assert.equal(s.z,-13);assert.deepEqual(geometry(),d);assert.throws(()=>cameraState(s,{x:NaN}));});

import {cameraPoint,clipNear,projectView,courtPrimitives,createSoftwareRenderer,NEAR} from '../images/training/court/software-renderer.mjs';
import {COURT} from '../images/training/court/geometry.mjs';
test('software projection maintains perspective and screen right',()=>{const p={x:0,y:1.7,z:-9,yaw:0,pitch:0},a=projectView(cameraPoint([0,1.7,0],p),800,600,66),b=projectView(cameraPoint([1,1.7,0],p),800,600,66);assert.equal(a[0],400);assert.equal(a[1],300);assert.ok(b[0]>a[0]);const c=projectView(cameraPoint([1,1.7,7],p),800,600,66);assert.ok(b[0]-400>c[0]-400);});
test('near clipping maintains finite vertices at camera crossing',()=>{const p=clipNear([[-1,-1,-1],[1,-1,1],[1,1,1],[-1,1,-1]]);assert.ok(p.length===4);assert.ok(p.every(v=>v[2]>=NEAR&&projectView(v,800,600,66).every(Number.isFinite)));assert.equal(clipNear([[0,0,-1],[1,0,-1],[1,1,-1]]).length,0);});
test('fallback uses same court and net dimensions',()=>{const d=geometry('women'),r=courtPrimitives(d,COURT);assert.equal(r.floor.length,6);assert.ok(r.wires.some(e=>e.a[1]===d.net.top&&e.b[1]===d.net.top));assert.ok(r.wires.some(e=>Math.abs(e.a[0])===4&&Math.abs(e.b[1]-3.04)<1e-10));});
test('software renderer draws as camera moves without WebGL',()=>{const calls=[];const ctx={setTransform(){},createLinearGradient(){return{addColorStop(){}}},rect(){},fillRect(){calls.push('fillRect')},beginPath(){},moveTo(x,y){assert.ok(Number.isFinite(x)&&Number.isFinite(y))},lineTo(x,y){assert.ok(Number.isFinite(x)&&Number.isFinite(y))},closePath(){},fill(){calls.push('fill')},stroke(){calls.push('stroke')}};const canvas={width:0,height:0,getContext(type){assert.equal(type,'2d');return ctx}};const r=createSoftwareRenderer(canvas,COURT);r.setGeometry(geometry());for(const pose of [cameraPreset('overview'),cameraPreset('center'),moveCamera(cameraPreset('center'),0,8),{...cameraPreset('center'),yaw:Math.PI}])r.draw(pose,800,600,66);assert.ok(calls.filter(x=>x==='fillRect').length===4&&calls.includes('stroke'));});

import {stepForKey,acceptsMovementKey,attachMovementKeys} from '../images/training/court/controls.mjs';
import {sandTexturePixels,sandGrains,skyTexturePixels,beachPlanes} from '../images/training/court/visual-style.mjs';
test('arrows and WASD target the same four controls without canvas focus',()=>{assert.equal(stepForKey('ArrowUp'),'0,1');assert.equal(stepForKey('W'),'0,1');assert.equal(stepForKey('ArrowLeft'),'-1,0');assert.equal(stepForKey('d'),'1,0');assert.equal(stepForKey('ArrowDown'),'0,-1');assert.ok(acceptsMovementKey({key:'ArrowRight',target:{tagName:'BUTTON'}}));assert.ok(!acceptsMovementKey({key:'ArrowRight',target:{tagName:'INPUT'}}));assert.ok(!acceptsMovementKey({key:'ArrowLeft',ctrlKey:true}));});
test('global keyboard invokes on-screen action exactly once and highlights the button',()=>{const events={},win={},pressed=new Set();let clicks=0,prevented=0;const b={dataset:{step:'0,1'},classList:{add(x){pressed.add(x)},remove(x){pressed.delete(x)}},click(){clicks++}};attachMovementKeys({addEventListener(k,f){events[k]=f}},{addEventListener(k,f){win[k]=f}},[b]);const e={key:'ArrowUp',target:{tagName:'BODY'},preventDefault(){prevented++}};events.keydown(e);events.keydown({...e,repeat:true});assert.equal(clicks,1);assert.equal(prevented,2);assert.ok(pressed.has('key-active'));events.keyup(e);assert.equal(pressed.size,0);events.keydown(e);win.blur();assert.equal(pressed.size,0);});
test('sand is deterministic, varied and anchored in court world coordinates',()=>{const a=sandTexturePixels(16),b=sandTexturePixels(16);assert.equal(a.length,1024);assert.deepEqual(a,b);assert.ok(new Set(a.filter((_,i)=>i%4===0)).size>10);const g=sandGrains(100);assert.deepEqual(g,sandGrains(100));assert.ok(g.every(x=>Math.abs(x.x)<=13&&Math.abs(x.z)<=18&&x.diameter>0));});

import {readFileSync} from 'node:fs';
import {URL} from 'node:url';
test('movement toolbar has four icon-only accessible arrow buttons',()=>{
 const html=readFileSync(new URL('../images/training/court.html',import.meta.url),'utf8');
 const buttons=[...html.matchAll(/<button([^>]*data-step="[^"]+"[^>]*)>(.*?)<\/button>/gs)];
 assert.equal(buttons.length,4);
 const expected=['0,1','-1,0','0,-1','1,0'];
 assert.deepEqual(buttons.map(b=>b[1].match(/data-step="([^"]+)"/)[1]),expected);
 for(const [,attrs,body] of buttons){
  assert.match(attrs,/aria-label="[^"]+"/);assert.match(attrs,/aria-keyshortcuts="Arrow[^"]+"/);
  assert.match(body,/^<svg[^>]*aria-hidden="true"[^>]*><path[^>]*\/><\/svg>$/);
 }
 assert.match(html,/class="movement-controls" role="group"/);
 assert.ok(html.includes('grid-template-areas:". up ." "left down right"'));
 for(const [step,area] of [['0,1','up'],['-1,0','left'],['0,-1','down'],['1,0','right']]){
  assert.ok(html.includes('.movement-controls [data-step="'+step+'"]{grid-area:'+area+'}'));
 }
});

test('bottom HUD keeps gameplay view clear and controls independent',()=>{
 const html=readFileSync(new URL('../images/training/court.html',import.meta.url),'utf8');
 assert.match(html,/\.hud\{[^}]*bottom:max\(/);
 assert.ok(html.includes('grid-template-areas:"info net movement"'));
 assert.ok(html.includes('grid-template-areas:"info movement" "net movement"'));
 assert.match(html,/\.movement-controls\{grid-area:movement;justify-self:end/);
 assert.match(html,/<footer class="hud"[^>]*>[\s\S]*<section class="info"[\s\S]*<div class="net-control">[\s\S]*<select id="category"/);
 assert.doesNotMatch(html,/<header|class="panel"/);
 assert.match(html,/height:100dvh/);
 for(const id of ['category','netValue','fov','fovVal','rendererMode','status','error'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
});

test('beach environment is world-fixed, east of free zone; sky is deterministic',()=>{
 const sea=beachPlanes();assert.ok(sea.length>=5);
 assert.ok(sea.every(b=>b.x-b.w/2>9&&b.y<0&&b.l>=200));
 assert.deepEqual(beachPlanes(),sea);
 const a=skyTexturePixels(64,32);assert.deepEqual(a,skyTexturePixels(64,32));
 assert.equal(a.length,64*32*4);assert.ok(new Set(a.filter((_,i)=>i%4===0)).size>30);
 assert.equal(courtPrimitives(geometry(),COURT).sea.length,sea.length);
});

import {SAND_FILES,sandUV,sandRayRow,sandPixelIndex} from '../images/training/court/sand-material.mjs';
test('photographic sand has three real 1K WebP maps and source license',()=>{
 for(const name of Object.values(SAND_FILES)){
  const b=readFileSync(new URL('../images/training/court/textures/'+name,import.meta.url));
  assert.equal(b.subarray(0,4).toString(),'RIFF');assert.equal(b.subarray(8,12).toString(),'WEBP');assert.ok(b.length>1000);
 }
 assert.match(readFileSync(new URL('../images/training/court/textures/SAND03-LICENSE.txt',import.meta.url),'utf8'),/CC0 1.0/);
});
test('photo material UVs agree across terrain/free zone at world coordinates',()=>{
 const a=sandUV(137,240,-51.5,0),b=sandUV(18,26,0,0);
 assert.equal(a.offset[0]+(0+120)/137*a.repeat[0],b.offset[0]+.5*b.repeat[0]);
 assert.equal(a.offset[1]+.5*a.repeat[1],b.offset[1]+.5*b.repeat[1]);
 assert.equal(sandPixelIndex(.7,-.8,512),sandPixelIndex(2.7,1.2,512));
 const s={x:0,y:1.7,z:-9,yaw:0,pitch:0};
 assert.equal(sandRayRow(s,100,800,600,66),null);
 const row=sandRayRow(s,500,800,600,66);assert.ok(row&&row.dx>0&&row.z>-9);
});

import {SKY_FILE,skyUV,skyRay} from '../images/training/court/sky-material.mjs';
test('sky is real 4K equirect WebP with CC0 provenance',()=>{
 const b=readFileSync(new URL('../images/training/court/textures/'+SKY_FILE,import.meta.url));
 assert.equal(b.subarray(0,4).toString(),'RIFF');assert.equal(b.subarray(8,12).toString(),'WEBP');assert.ok(b.length>100000);
 assert.match(readFileSync(new URL('../images/training/court/textures/SKY-LICENSE.txt',import.meta.url),'utf8'),/CC0 1.0/);
});
test('sky direction is independent of translation and tracks yaw, pitch and view',()=>{
 const s={x:0,y:1.7,z:-9,yaw:0,pitch:0},a=skyUV(...skyRay(s,400,300,800,600,66));
 assert.deepEqual(a,[.25,.5]);
 assert.deepEqual(skyUV(...skyRay({...s,x:9,z:5},400,300,800,600,66)),a);
 const right=skyUV(...skyRay({...s,yaw:Math.PI/2},400,300,800,600,66));
 assert.ok(Math.abs(right[0]-.5)<1e-10);
 assert.ok(skyUV(...skyRay({...s,pitch:.4},400,300,800,600,66))[1]<.5);
 assert.ok(skyUV(...skyRay(s,400,100,800,600,66))[1]<.5);
 assert.throws(()=>skyUV(0,0,0));
});
