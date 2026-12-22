import {BEACH_COURT,GRAVITY,BALL_RADIUS} from './serve-physics.mjs';

// Camera framing for the same three 1536×864 source images used by the demo.
// Each row: left/right sideline at the net plane, then left/right far baseline.
const CAMERAS={
  left:{ground:[[545,431],[1204,432],[590,382],[992,382]],vertical:75,launchX:-2.8},
  center:{ground:[[372,445],[1135,445],[490,394],[1002,394]],vertical:88,launchX:0},
  right:{ground:[[516,477],[1038,476],[614,430],[927,430]],vertical:76,launchX:2.8},
};
const PLANE=[[-4,0],[4,0],[-4,8],[4,8]];
export const FRAME={width:1536,height:864};
const EPS=1e-9;

function solve(matrix){
  for(let col=0;col<matrix.length;col++){
    let pivot=col;
    for(let row=col+1;row<matrix.length;row++){
      if(Math.abs(matrix[row][col])>Math.abs(matrix[pivot][col]))pivot=row;
    }
    [matrix[col],matrix[pivot]]=[matrix[pivot],matrix[col]];
    const v=matrix[col][col];
    if(Math.abs(v)<EPS)throw new Error('Invalid court calibration');
    matrix[col]=matrix[col].map(x=>x/v);
    for(let row=0;row<matrix.length;row++){
      if(row!==col){
        const multiple=matrix[row][col];
        matrix[row]=matrix[row].map((x,i)=>x-multiple*matrix[col][i]);
      }
    }
  }
  return matrix.map(row=>row.at(-1));
}

export function createCourtView(position){
  const cfg=CAMERAS[position];
  if(!cfg)throw new RangeError('Unknown camera position');
  const m=PLANE.flatMap(([x,z],i)=>{
    const [u,v]=cfg.ground[i];
    return [[x,z,1,0,0,0,-u*x,-u*z,u],[0,0,0,x,z,1,-v*x,-v*z,v]];
  });
  const [a,b,c,d,e,f,g,h]=solve(m);
  return {
    launchX:cfg.launchX,
    project({x,y=0,z}){
      const depth=1+g*x+h*z;
      if(depth<=EPS)return null;
      return {u:(a*x+b*z+c)/depth,v:(d*x+e*z+f-cfg.vertical*y)/depth,scale:cfg.vertical/depth};
    },
    unproject(u,v){
      const A=a-u*g,B=b-u*h,C=u-c,D=d-v*g,E=e-v*h,F=v-f;
      const det=A*E-B*D;
      if(Math.abs(det)<EPS)return null;
      const x=(C*E-B*F)/det,z=(A*F-C*D)/det;
      return 1+g*x+h*z>EPS?{x,z}:null;
    },
  };
}

// Aim sets the nominal shot. The player's power scales the launch vector,
// not the target, verdict or render coordinates.
export function launchVector({x,y,z},aim,power=1){
  if(!Number.isFinite(power)||power<.6||power>1.4||z>=0||aim.z<=0)throw new RangeError('Invalid aim or power');
  const travel=aim.z-z;
  const atNet=-z/travel;
  const heightAlongChord=y+(BALL_RADIUS-y)*atNet;
  const requestedClearance=BEACH_COURT.netHeight+BALL_RADIUS+.55;
  const minArcTime=Math.sqrt(2*Math.max(0,requestedClearance-heightAlongChord)/(GRAVITY*atNet*(1-atNet)));
  const time=Math.max(travel/10.8,minArcTime);
  return {vx:(aim.x-x)/time*power,vy:(.5*GRAVITY*time*time-(y-BALL_RADIUS))/time*power,vz:travel/time*power};
}
