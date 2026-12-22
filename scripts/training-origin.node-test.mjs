import { URL } from "node:url";
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync,existsSync} from 'node:fs';
const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
test('training routes only proxy to fixed independent trainer origin; cookies not forwarded',()=>{
 const routes=config.routes;
 assert.equal(routes.length,3);
 for(const r of routes.slice(0,2)){
  assert.match(r.dest,/^https:\/\/volleyball-trainer-eta\.vercel\.app\/training\//);
  assert.deepEqual(r.methods,['GET','HEAD']);
  for(const key of ['cookie','authorization'])assert.ok(r.transforms.some(t=>t.type==='request.headers'&&t.op==='delete'&&t.target.key===key));
  assert.ok(r.transforms.some(t=>t.type==='response.headers'&&t.op==='delete'&&t.target.key==='set-cookie'));
 }
 assert.equal(routes[2].status,405);
 assert.ok(!config.rewrites.some(r=>r.source==='/training'));
 assert.ok(config.rewrites.some(r=>r.source==='/(.*)'&&r.destination==='/index.html'));
});
test('GO IRL no longer owns trainer files or Three.js dependency',()=>{
 assert.ok(!existsSync(new URL('../images/training',import.meta.url)));
 assert.ok(!existsSync(new URL('../images/training.html',import.meta.url)));
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
 assert.ok(!pkg.dependencies.three);assert.ok(!pkg.scripts['build:court']);
});
