import assert from 'node:assert/strict';
import test from 'node:test';
import {createServe, GRAVITY, BALL_RADIUS} from '../images/training/serve-physics.mjs';
import {createCourtView, launchVector} from '../images/training/court-view.mjs';

const start={x:0,y:2.35,z:-8.5,};
const target=[[1,5],[3,5],[3,7],[1,7]], aim={x:2,z:6};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`expected ${a} ≈ ${b}`);
const shot=(p=1,goal=target)=>createServe({...start,...launchVector(start,aim,p),target:goal});

test('ballistic motion is in SI units, with gravity independent of render frames',()=>{
 const v=launchVector(start,aim,1), s=shot(), t=.25;
 const a=s.at(t); close(a.x,start.x+v.vx*t); close(a.y,start.y+v.vy*t-GRAVITY*t*t/2); close(a.z,start.z+v.vz*t);
 close(s.at(s.event.time).y,BALL_RADIUS);
});
test('nominal aim clears net and lands in intended zone',()=>{
 const s=shot(); assert.equal(s.event.kind,'hit'); assert.ok(s.crossing.clearance>0);close(s.event.point.x,aim.x);close(s.event.point.z,aim.z);
});
test('short and overpowered serves are faults, not forced hits',()=>{
 assert.ok(['net','out'].includes(shot(.6).event.kind));assert.equal(shot(1.4).event.kind,'out');
});
test('target affects classification only, not flight or landing',()=>{
 const a=shot(), b=shot(1,[[-3,1],[-2,1],[-2,2],[-3,2]]);
 assert.equal(b.event.kind,'in_court');assert.deepEqual(a.event.point,b.event.point);close(a.event.time,b.event.time);
});
test('direct net and outside antenna collisions end flight',()=>{
 assert.equal(createServe({...start,vx:0,vy:3.8,vz:10}).event.kind,'net');
 assert.equal(createServe({...start,vx:8,vy:8,vz:10}).event.reason,'outside_antennas');
});
test('ground projection round trips for all three positions',()=>{
 for(const pos of ['left','center','right']){const v=createCourtView(pos);for(const point of [{x:0,z:0},{x:-3,z:7},{x:3,z:6}]){const p=v.project(point),q=v.unproject(p.u,p.v);close(q.x,point.x);close(q.z,point.z);}}
});
test('perspective shrinks ball with depth, position changes launch origin, invalid input rejected',()=>{
 for(const pos of ['left','center','right']){const v=createCourtView(pos);assert.ok(v.project({x:0,z:0}).scale>v.project({x:0,z:8}).scale);}
 assert.equal(createCourtView('left').launchX,-2.8);assert.equal(createCourtView('right').launchX,2.8);
 assert.throws(()=>createServe({...start,vx:0,vy:0,vz:0}),RangeError);
});
