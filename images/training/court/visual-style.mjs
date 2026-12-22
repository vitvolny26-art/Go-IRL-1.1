/** Deterministic sand details shared by the GPU and CPU drawing paths. */
function random(seed){let state=seed>>>0;return()=>{state=(1664525*state+1013904223)>>>0;return state/4294967296;};}
export function sandTexturePixels(size=256){
 const rng=random(0xd551782),pixels=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=4*(y*size+x);
  const wave=2.8*Math.sin(x*.082+y*.047)+2.4*Math.cos(x*.043-y*.097);
  const shade=(rng()-.5)*23+wave;
  pixels[i]=Math.round(215+shade);pixels[i+1]=Math.round(192+shade);pixels[i+2]=Math.round(151+shade);pixels[i+3]=255;
 }
 return pixels;
}
export function sandGrains(count=2200){
 const rng=random(0x345edb91);
 return Array.from({length:count},()=>({x:(rng()-.5)*26,z:(rng()-.5)*36,diameter:.018+rng()*.042,light:rng()>.55}));
}
