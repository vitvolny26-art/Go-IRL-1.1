/** Deterministic sand details shared by the GPU and CPU drawing paths. */
function random(seed){let state=seed>>>0;return()=>{state=(1664525*state+1013904223)>>>0;return state/4294967296;};}
export function sandTexturePixels(size=256){
 const rng=random(0xd551782),pixels=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=4*(y*size+x);
  const u=2*Math.PI*x/size,v=2*Math.PI*y/size;
  const wave=3.5*Math.sin(3*u+2*v)+2.7*Math.cos(5*u-3*v)+1.8*Math.sin(9*u+7*v);
  const shade=(rng()-.5)*29+wave;
  pixels[i]=Math.round(215+shade);pixels[i+1]=Math.round(192+shade);pixels[i+2]=Math.round(151+shade);pixels[i+3]=255;
 }
 return pixels;
}
export function sandGrains(count=2200){
 const rng=random(0x345edb91);
 return Array.from({length:count},()=>({x:(rng()-.5)*26,z:(rng()-.5)*36,diameter:.018+rng()*.042,light:rng()>.55}));
}

// The shoreline is scenery, anchored to the right sideline and outside the 5 m free zone.
export function beachPlanes(){
 return [
  {x:69,z:0,w:106,l:240,y:-.008,color:'#4d9fb2'},
  {x:31,z:0,w:30,l:240,y:-.007,color:'#76bdc0'},
  {x:19.5,z:0,w:7,l:240,y:-.006,color:'#99d0cc'},
  {x:16.3,z:0,w:3.4,l:240,y:-.005,color:'#c1bfa5'},
  {x:17.85,z:0,w:.48,l:240,y:-.003,color:'#e9f0de'},
  {x:19.3,z:0,w:.20,l:240,y:-.003,color:'#d0e7e1'},
  {x:22.4,z:0,w:.14,l:240,y:-.003,color:'#abd9d5'}
 ];
}
export function skyTexturePixels(w=512,h=256){
 const pixels=new Uint8Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=x/w*2*Math.PI,v=y/(h-1);
  const t=Math.max(0,(v-.48)/.52),k=t*t*(3-2*t);
  const base=[214*(1-k)+67*k,231*(1-k)+151*k,235*(1-k)+213*k];
  // Periodic, soft cloud masses stay fixed in the world as the camera rotates.
  const noise=.47*Math.sin(3*u+v*19)+.27*Math.sin(7*u-v*31)+.17*Math.cos(13*u+v*37)+.09*Math.sin(21*u-v*47);
  const bank=Math.max(0,1-Math.abs(v-.65)/.15);
  const cloud=Math.min(1,Math.max(0,(noise-.25)*1.8))*bank*.86;
  const i=4*(y*w+x);
  for(let n=0;n<3;n++)pixels[i+n]=Math.round(base[n]*(1-cloud)+[250,251,249][n]*cloud);
  pixels[i+3]=255;
 }
 return pixels;
}
