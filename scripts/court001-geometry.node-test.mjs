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
