// Offline fitting only. No source frames or body tracker are required at runtime.
import {readFileSync} from 'node:fs';
let tracks;
const deg=180/Math.PI, atlas=3.82;
const {sin,cos,atan2,hypot}=Math;

// Seconds in actual playback time. The key poses include the lead of the
// shoulders on the keyboard take and both dips / recoveries on idle.
function beats(id,F){
 return {
  idle:[.34,.98,1.34,1.77,2.24,2.65,2.98,3.48,3.84,4.24,4.68,5.03,5.44,5.71,6.12,6.56,6.98,7.38,7.59,8.02,8.34,8.73,9.14,9.54,9.89],
  thinking:[.16,.66,.85,.97,1.08,1.17,1.43,1.68,2.5,4.57,5.38,5.78,5.94,6.05,6.16,F+.074,F+.166,F+.222,F+.30,F+.36,F+.43],
  working:[.12,.22,.38,.46,.53,.61,.69,1.06,1.42,1.82,2.13,2.54,2.8,3.21,3.48,3.85,4.19,F+.056,F+.123,F+.17,F+.25,F+.36,F+.424],
  'waiting-permission':[.105,.163,.226,.289,.37,.437,.5,.569,.69,.77,1.14,1.46,1.7,1.91,2.25,2.44,2.71,2.95,3.24,3.49,3.72,3.93,4.043,4.226,F+.06,F+.10,F+.157,F+.227,F+.28,F+.338,F+.419,F+.46],
  notification:[.12,.22,.38,.604,.88,1.08,1.27,1.52,1.66,1.91,2.08,2.22,2.42,2.56,2.65],
  done:[.12,.26,.4,.56,.75,1.16,1.48,1.64,1.81,1.99,2.17,2.32,2.42],
  error:[.158,.27,.49,.6,.764,.893,1.01,1.21,F+.114,F+.196,F+.269,F+.314,F+.41,F+.48],
  sleeping:[.12,.23,.39,.545,.99,1.36,1.58,1.76,2.08,2.45,2.85,3.18,3.53,3.96,4.29,F+.08,F+.16,F+.234,F+.313],
 }[id];
}

// All three landmarks use the same temporal filter. Fit the length and
// angle of the neck from motion relative to the shirt, never a free offset
// of the skull. Sensor space is x right, y down, clockwise roll in radians.
function observe(rows,t,sigma){
 let total=0,values=Array(7).fill(0);
 for(const {t:time,q,hem,collar} of rows){
  const dt=(time-t)/sigma;
  if(Math.abs(dt)>3)continue;
  const w=Math.exp(-.5*dt*dt);
  const [x,y,r]=q,[px,py]=hem,[nx,ny]=collar;
  const rx=x*atlas-54*sin(r)-nx,ry=y*atlas+54*(cos(r)-1)-ny;
  [px,py,nx,ny,rx,ry,r].forEach((d,j)=>values[j]+=w*d);
  total+=w;
 }
 if(!total)throw Error('No observation near '+t);
 return values.map(x=>x/total);
}

function fit({id,enter:E,hold:H,total:T}){
 tracks??=JSON.parse(readFileSync(new URL('./source/body-tracks.json',import.meta.url)));
 const F=E+H,rows=tracks[id];
 const at=t=>observe(rows,t,id==='idle'?.075:t>F?.023:t<E?.034:.051);
 const poses=beats(id,F).map(t=>[t,...at(t)]);
 const neutral=Array(7).fill(0);
 poses.push([0,...neutral],[T,...neutral]);
 if(E){
  // The old thinking clip cuts between two slightly different rolls.
  // Give both boundaries the same midpoint and a zero tangent.
  const start=observe(rows,E,.021),end=observe(rows,F,.021);
  const seam=start.map((v,j)=>(v+end[j])*.5);
  for(const t of [E,F])poses.push([t-.008,...seam],[t,...seam],[t+.008,...seam]);
  if(id==='error'){
   const breathe=seam.slice();
   breathe[1]-=.76;breathe[3]-=.76;
   poses.push([E+H*.47,...breathe]);
  }
 }
 return poses.sort((a,b)=>a[0]-b[0]);
}

// Child inherits rotation but not scale. Precompensate for the parent's
// axial stretch before the editor/player normalizes the child basis.
const orient=(delta,scale)=>atan2(scale*sin(delta),cos(delta));
const angleOf=([px,py,nx,ny,rx,ry,r],id)=>.55*atan2(nx-px,115)+(id==='idle'?.18:id==='done'?.06:id==='waiting-permission'?.08:.02)*r;
function solve([px,py,nx,ny,rx,ry,r],id){
 const lean=angleOf([px,py,nx,ny,rx,ry,r],id);
 const wx=nx-px-68*sin(lean),wy=115+py-ny-68*cos(lean);
 const waist=atan2(-wx,wy),wlen=hypot(wx,wy)/47;
 const neck=atan2(-rx,45-ry),nlen=hypot(rx,45-ry)/45;
 // Preserve the projected knee angle while the pelvis travels up/down.
 // Both feet are constrained by the reverse foot rig at all times.
 const a=hypot(12,113),b=hypot(12,112),phi=atan2(12,113)+atan2(12,112);
 const leg=Math.sqrt((225-py)**2+px**2-(b*sin(phi))**2)/(a+b*cos(phi));
 return {px,py,waist:waist*deg,wlen,thorax:orient(-lean-waist,wlen)*deg,
         neck:(neck+lean)*deg,nlen,head:orient(-r-neck,nlen)*deg,leg};
}

function passive({id,enter:E,hold:H,total:T}){
 const F=E+H;
 const swing={
  idle:[[1.08,-.08],[2.1,.57],[3.12,1],[3.55,1],[4.34,.43],[5.36,-.075],[6.55,.61],[7.65,1],[8.03,.977],[8.93,.43],[9.85,0]],
  done:[[.2,.016],[.72,.54],[1.53,.54],[2,.34],[2.31,.012]],
  sleeping:[[E,.4],[1.56,.85],[3.15,.43],[4,.58],[F,.4]],
  thinking:[[E,-.06],[2.1,-.1],[4.7,-.085],[F,-.06]],
  'waiting-permission':[[.23,-.17],[.54,.12],[E,0],[1.42,-.11],[2.24,.035],[3.05,-.15],[4.1,.03],[F,0],[F+.24,-.17]],
  notification:[[.48,-.29],[1.15,-.22],[1.74,-.29],[2.47,-.1]],
  error:[[.37,-.11],[E,.65],[E+H*.47,.55],[F,.65],[F+.34,-.11]],
  working:[]
 }[id];
 const flow=(gain,lag=0)=>[[0,0],...swing.map(([t,v])=>[t+(t===E||t===F?0:lag),v*gain]),[T,0]];
 return {ca:flow(id==='sleeping'?-1.05:-.51),upper:flow(id==='sleeping'?-3.86:-4.32),
         fore:flow(-2.12,.027),wrist:flow(2.04,.052)};
}

// At the start of each idle dip the locks spread, then sweep back as
// the face rolls. Measurements at shoulder and elbow height are offsets
// relative to the neutral silhouette. Angles are local to the hair bones.
const idleHair=[
 [0,0,0],[.97,.02,.12],[1.77,.22,1.62],[2.38,.08,1.95],
 [2.85,-.62,1.02],[3.49,-1.27,-.33],[3.84,-1.31,-.48],
 [4.35,-.84,-.14],[4.91,-.08,.01],[5.42,.04,.12],
 [6.08,.28,1.45],[6.74,.05,1.99],[7.23,-.49,1.19],
 [7.78,-1.22,-.33],[8.25,-1.29,-.48],[8.85,-.68,-.12],
 [9.4,-.06,.02],[9.99,0,0],[10.125,0,0]
];

export function animatePosture(spec,a,{sides},{motion,smooth}){
 const {id,total:T,enter:E,hold:H}=spec,F=E+H;
 const poses=fit(spec);
 const joints=poses.map(([t,...v])=>[t,solve(v,id)]);
 const emit=(name,prop,get)=>motion(a,name,prop,joints.map(([t,p])=>[t,...[get(p)].flat()]));
 emit('hips','translate',p=>[p.px,-p.py]);
 emit('waist','rotate',p=>p.waist);
 emit('waist','scalex',p=>p.wlen);
 emit('chest','rotate',p=>p.thorax);
 emit('neck','rotate',p=>p.neck);
 emit('neck','scalex',p=>p.nlen);
 emit('head','rotate',p=>p.head);
 for(const [k,s] of sides){
  emit('thigh'+k,'scalex',p=>p.leg);
  // Delayed, diminishing responses to skull rotation and vertical motion.
  // Keep secondary motion inside its own playback phase at a loop seam.
  const lock=(name,lag,gain,flair)=>{
   const at=id==='idle'?idleHair.map(([t])=>[t,...smooth(poses,t)]):poses;
   const keys=at.map(([t,...v])=>{
    if(t===0||t===T)return [t,0];
    const begin=t<=E?0:t<=F?E:F,stop=t<=E?E:t<=F?F:T;
    const fade=Math.min(1,(t-begin)/.16,(stop-t)/.16);
    const prior=smooth(poses,Math.max(begin,t-lag));
    const follow=.5-.5*cos(Math.PI*fade);
    const swing=gain*deg*(v[6]+follow*(prior[6]-v[6]))+flair*s*follow*(v[3]+v[5]-prior[3]-prior[5]);
    if(id!=='idle'){
     // On the held lean the lower hair follows the change of angle.
     // With the old counter-rotation the tips appeared stuck to the room
     // while the jaw turned. A lagged root and a freer end restore the
     // measured drift. Bangs stay close to the eyes.
     const drag={
       thinking:[.586,.251],done:[.437,.253],notification:[.529,.241],
       'waiting-permission':[.104,.098]
     }[id];
     const bend=(name==='bang'||!drag)?0:drag[name==='hair'?0:1];
     const roll=v[6]+.85*follow*(prior[6]-v[6]);
     const spread=id==='working'&&name!=='bang'?s*(name==='hair'?.41:.23)*Math.min(1,Math.abs(v[3])/3):0;
     return [t,swing-bend*deg*roll+spread];
    }
    const [side,spread]=smooth(idleHair,t-(name==='hairTip'?.10:0));
    const drift=side+s*spread;
    return [t,swing+drift*(name==='hair'?.87:name==='hairTip'?.41:.19)];
   });
   motion(a,name+k,'rotate',keys);
  };
  lock('hair',.052,.39-.06*s,.11);
  lock('hairTip',.114,.46+.07*s,.19);
  lock('bang',.056,.22-.025*s,.052);
 }
 // Shoulder and contact targets are computed in the SAME parent frame
 // as the head. These functions only run during the offline rig build.
 function pose(t){
  const v=smooth(poses,t),[,,nx,ny,rx,ry,r]=v,lean=angleOf(v,id);
  const root=[166+nx-2*sin(lean),312+ny+2*cos(lean)];
  const head=[166+nx+rx+54*sin(r),213+ny+ry+54*(1-cos(r))];
  const shoulder=(s,ca)=>{
   const a=lean-s*ca/deg;
   return [root[0]+s*59*cos(a)-11*sin(a),root[1]+s*59*sin(a)+11*cos(a)];
  };
  return {lean,r,head,shoulder};
 }
 return {passive:()=>passive(spec),pose};
}
