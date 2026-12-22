import { build } from 'vite';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, URL } from 'node:url';
const root=new URL('../',import.meta.url);
const license=await readFile(new URL('node_modules/three/LICENSE',root),'utf8');
// Separate entry only: no 3D dependency is added to the main GO IRL bundle.
await build({
  configFile:false,root:fileURLToPath(root),publicDir:false,
  build:{
    outDir:fileURLToPath(new URL('dist/training/court/',root)),emptyOutDir:false,
    target:'es2020',lib:{entry:fileURLToPath(new URL('images/training/court/scene.mjs',root)),name:'Court001',formats:['iife'],fileName:()=> 'scene.bundle.js'},
    rollupOptions:{output:{banner:'/*! Three.js MIT license:\n'+license.replaceAll('*/','* /')+'\n*/'}}
  }
});
