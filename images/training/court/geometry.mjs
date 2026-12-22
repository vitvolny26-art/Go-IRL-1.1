/** FIVB Beach Volleyball Rules 2025–2028, §§1–3. World units: metres. */
export const COURT=Object.freeze({width:8,length:16,line:0.05,free:5,netLength:8.5,netDepth:1,mesh:0.10,tape:0.08,postOffset:1,postHeight:2.55,antennaLength:1.8,antennaAbove:0.8,antennaDiameter:0.01});
export const netHeight = category => category==='women'?2.24:2.43;
export const inCourt = (x,z) => Math.abs(x)<=COURT.width/2 && Math.abs(z)<=COURT.length/2;
export function geometry(category='men'){
 if (!['men','women'].includes(category)) throw new RangeError('Unsupported net category');
 const c=COURT, h=netHeight(category), w=c.width/2,l=c.length/2,t=c.line;
 return {
  court:{minX:-w,maxX:w,minZ:-l,maxZ:l,y:0},
  ground:{width:c.width+2*c.free,length:c.length+2*c.free,y:0},
  lines:[{x:-w+t/2,z:0,width:t,length:c.length},{x:w-t/2,z:0,width:t,length:c.length},{x:0,z:-l+t/2,width:c.width-2*t,length:t},{x:0,z:l-t/2,width:c.width-2*t,length:t}],
  net:{z:0,top:h,bottom:h-c.netDepth,minX:-c.netLength/2,maxX:c.netLength/2},
  posts:[-(w+c.postOffset),w+c.postOffset].map(x=>({x,z:0,height:c.postHeight})),
  antennas:[-w,w].map(x=>({x,z:0,bottom:h-(c.antennaLength-c.antennaAbove),top:h+c.antennaAbove})),
  ballRadius:.105
 };
}
