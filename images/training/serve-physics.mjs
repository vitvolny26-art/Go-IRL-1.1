// Local prototype: SI units. x across, y up, z toward the opponent.
// Ballistic flight (no air, spin, bounce). Net faults are terminal in this MVP.
export const BEACH_COURT=Object.freeze({halfWidth:4,halfLength:8,netHeight:2.43,netDepth:1});
export const GRAVITY=9.81, BALL_RADIUS=0.105;
const G=GRAVITY, R=BALL_RADIUS, EPS=1e-9;

function inPolygon(x,z,polygon){
  if(!polygon?.length)return false;
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [ax,az]=polygon[j], [bx,bz]=polygon[i];
    const cross=(bx-ax)*(z-az)-(bz-az)*(x-ax);
    if(Math.abs(cross)<=EPS&&x>=Math.min(ax,bx)-EPS&&x<=Math.max(ax,bx)+EPS&&z>=Math.min(az,bz)-EPS&&z<=Math.max(az,bz)+EPS)return true;
    if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
  }
  return inside;
}

export function createServe({x=0,y=2.35,z=-8.5,vx=0,vy,vz,target=[],court=BEACH_COURT}){
  if(![x,y,z,vx,vy,vz,court.halfWidth,court.halfLength,court.netHeight,court.netDepth].every(Number.isFinite)||y<R||z>=-R||vz<=0||court.halfWidth<=R||court.halfLength<=0||court.netDepth<=0||court.netHeight<=court.netDepth)throw new RangeError('Invalid serve state');
  const sample=t=>({x:x+vx*t,y:y+vy*t-G*t*t/2,z:z+vz*t});
  const groundTime=(vy+Math.sqrt(vy*vy+2*G*(y-R)))/G;
  const netEntry=(-R-z)/vz;
  const netExit=(R-z)/vz;
  let crossing=null, event=null;
  if(netEntry<groundTime){
    // Check both ends of the short radius-wide interval at the net plane.
    const entry=sample(netEntry),exit=sample(Math.min(groundTime,netExit)),center=sample(-z/vz);
    crossing={...center,clearance:Math.min(entry.y,exit.y)-R-court.netHeight};
    if(Math.max(Math.abs(entry.x),Math.abs(exit.x))+R>court.halfWidth) event={kind:'out',reason:'outside_antennas',time:netEntry,point:entry};
    else if(crossing.clearance<0){
      const reason=Math.max(entry.y,exit.y,center.y)+R<court.netHeight-court.netDepth?'under_net':'net_contact';
      event={kind:reason==='net_contact'?'net':'out',reason,time:netEntry,point:entry};
    }
  }
  if(!event){
    const point={...sample(groundTime),y:0};
    const inside=Math.abs(point.x)<=court.halfWidth+EPS&&point.z>=-EPS&&point.z<=court.halfLength+EPS;
    event={kind:inside?(inPolygon(point.x,point.z,target)?'hit':'in_court'):'out',reason:inside?'first_contact':'outside_opponent_court',time:groundTime,point};
  }
  return {crossing,event,at(t){if(!Number.isFinite(t)||t<0)throw new RangeError('Invalid time');return sample(Math.min(t,event.time));}};
}
