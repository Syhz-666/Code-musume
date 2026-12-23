import {keyBeats} from './keyboard.mjs';
// Arm blocking in the local chest frame. Poses are [seconds, clavicle,
// upper arm, forearm, palm, projected humerus, projected forearm, near].
// The last three angles use down = 0, outward positive on either side.
// Perspective is along the shaft only. It must not squash the next joint.
import {readFileSync} from 'node:fs';
import {smooth} from './acting.mjs';
import {skeleton,rad} from './hand-model.mjs';
import {gesture} from './hands.mjs';
const {sin,cos,atan2,hypot,sqrt}=Math;
const A=atan2(18,80)/rad,B=atan2(27,69)/rad;
const humerus=hypot(18,80),radius=hypot(27,69);
const spread=8.87,relaxed=3.29;
const rest=t=>[t,0,A+spread,B+spread,10+spread+relaxed];
const shift=(keys,n)=>keys.map(([t,v])=>[t,v+n]);
function project(rows){
 const ca=[],upper=[],fore=[],wrist=[],length=[],reach=[],near=[];
 for(const [t,c,x,y,z,u=1,f=1,p=1] of rows){
   ca.push([t,c]);upper.push([t,x-A-c]);fore.push([t,+((y-x)-(B-A)).toFixed(9)]);wrist.push([t,z-y+B-10]);
   length.push([t,u]);reach.push([t,f]);near.push([t,p]);
 }
 return {ca,upper,fore,wrist,length,reach,near};
}
// Two point contact in the coordinate frame of the jaw. Use actual
// projected DIP and thumb endpoints, not a pose offset in world space.
// This solves the palm rotation and scale, the complete wrist position,
// then a constrained two-link elbow with a fixed projected forearm.
function support(spec,body,t,load){
 const {head:[hx,hy],r,lean,shoulder}=body.pose(t);
 const {chains}=skeleton(gesture(spec,'chin',-1,t));
 const [u,v]=chains[4].pts[3],[i,j]=chains[3].pts[3];
 const tx=133.14,ty=272.15,ix=174.47,iy=277.99;
 const scale=hypot(ix-tx,iy-ty)/hypot(i-u,j-v);
 const theta=atan2(i-u,j-v)-atan2(iy-ty,ix-tx)-r;
 const along=7+scale*(v-7);
 const wx=hx+cos(r)*(tx-166)-sin(r)*(ty-213)-cos(theta)*along-sin(theta)*scale*u;
 const wy=hy+sin(r)*(tx-166)+cos(r)*(ty-213)+sin(theta)*along-cos(theta)*scale*u;
 // The shoulder leads the lift and settles as the fingers take the load.
 // A small natural variation of elbow extension does not move the fingers.
 const ca=1.56-1.09*load;
 const [sx,sy]=shoulder(-1,ca);
 const ex=sx-wx,ey=wy-sy;
 const axis=(11.83-2.78*load)*rad+lean;
 const cross=ex*cos(axis)-ey*sin(axis);
 if(Math.abs(cross)>=radius)throw Error('Unreachable chin target '+t);
 const upper=ex*sin(axis)+ey*cos(axis)+sqrt(radius*radius-cross*cross);
 const lower=atan2(ex-upper*sin(axis),ey-upper*cos(axis));
 if(upper/humerus<.6||upper/humerus>1.02||scale<1.06||scale>1.24)throw Error('Out-of-plane support '+t);
 return [t,ca,(axis-lean)/rad,(lower-lean)/rad,(-Math.PI/2-theta-lean)/rad,upper/humerus,1,scale];
}
function thinking(spec,body){
 const {enter:E,hold:H,total:T}=spec,F=E+H;
 const plant=[[1.134,.15],[1.156,.34],[1.187,.55],[1.219,.69],[E,.73],[1.276,.77],
   [1.344,.87],[1.427,.95],[1.532,1],[1.69,1.02],[2.52,.99],[3.6,.946],[4.56,.984],
   [4.98,1.026],[5.38,1.01],[5.76,.99],[5.931,.97],[6.044,.93],[6.114,.84],
   [6.162,.80],[6.20,.766],[F,.73],[6.284,.65],[6.322,.45],[6.355,.13]];
 return [rest(0),rest(.663),[.764,-.29,22.4,30.4,22.46],
  [.832,.11,22.6,13.4,15.9,.998,.97],
  [.889,.79,22.1,-21.6,-7.7,.997,.943],
  [.936,1.43,20.6,-48.8,-28.7,.973,.91,1.016],
  [.981,1.99,17.8,-72,-53.3,.928,.949,1.057],
  [1.021,2.37,15.98,-94,-81.6,.878,.985,1.104],
  [1.065,2.62,14.32,-117,-105,.806,.998,1.142],
  [1.099,2.21,13.12,-136.54,-120.52,.732,1,1.208],
  ...plant.map(([t,load])=>support(spec,body,t,load)),
  [6.383,2.06,12.9,-133.19,-117.86,.742,1,1.214],
  [6.414,2.33,14.3,-109,-98,.846,.989,1.149],
  [6.45,2.09,16.71,-80,-64,.937,.947,1.096],
  [6.49,1.28,20.02,-46,-28.73,.978,.916,1.052],
  [6.537,.653,22.48,-13,-.39,1,.947,1.01],
  [6.584,.14,22.42,15.56,15.11,1,.977],
  [6.644,-.17,21.42,30.92,23.31],rest(6.709),rest(T)];
}
function waiting({enter:E,hold:H,total:T}){
 const F=E+H,at=t=>[t,1.15,12.41,-145.91,-187.6,.894,.705,1.156];
 return [rest(0),rest(.177),[.279,-.29,22.15,32.02,22.83],
   [.319,.16,23.6,26.7,24.3],[.383,.55,21.83,-10,-.4,1,.976],
   [.432,1.34,19.98,-42.11,-17.02,.996,.965,1.033],
   [.481,2.18,17.67,-68.16,-67.13,.984,.947,1.092],
   [.53,2.76,15.89,-88.4,-108.85,.966,.908,1.134],
   [.572,2.92,14.68,-104.1,-139,.956,.879,1.146],
   [.616,2.7,14.16,-122.36,-161.8,.941,.825,1.154],
   [.684,1.86,13.29,-141.22,-184.13,.905,.721,1.157],
   [.754,1.09,12.18,-146.9,-188.63,.892,.697,1.157],at(E),
   [1.27,1.21,12.21,-146.32,-187.81,.894,.701,1.155],
   [1.78,1.32,12.09,-146.22,-186.41,.895,.7,1.156],
   [2.18,.91,12.83,-145.08,-185.91,.902,.71,1.156],
   [2.55,1.15,12.53,-145.93,-187.89,.894,.7,1.155],
   [3.24,1.4,12.21,-146.13,-188.16,.888,.705,1.156],
   [3.92,1.06,12.64,-145.64,-187.69,.893,.706,1.156],at(F),
   [F+.046,1.12,12.32,-146.23,-187.91,.891,.698,1.157],
   [F+.094,1.9,13.62,-139.15,-181.61,.906,.739,1.158],
   [F+.139,2.83,14.58,-113.58,-151,.946,.857,1.147],
   [F+.182,2.77,15.74,-88.38,-108.5,.967,.91,1.131],
   [F+.226,1.99,18.18,-58,-48.93,.989,.954,1.067],
   [F+.279,.88,20.31,-21.35,-4.18,.999,.97,1.014],
   [F+.338,.11,23.32,22.55,22.27],[F+.395,-.22,22.03,32.2,23.2],rest(F+.468),rest(T)].map(row=>{
     const [t,c,x,y,z,u,f,p]=row;
     // Hold a slightly deeper elbow under the palm and allow the
     // forearm to finish extending before turning completely outward.
     const v=smooth([[0,0],[.43,0],[.54,.38],[.67,.91],[.74,1],[F+.044,1],[F+.12,.68],[F+.216,0],[T,0]],t)[0];
     if(v===0)return row;
     return [t,c,x+.53*v,y-4.45*v,z+3.61*v,u+.082*v,f+.068*v,p];
   });
}
function reminder({total:T}){
 // The peaks are not equally spaced. The first inward beat comes
 // before 0.8 s. The second outward sweep already leads into the exit.
 return [rest(0),[.088,-.09,21.97,32.63,23.14],
  [.165,.31,25.33,46.31,38.5,.998,.968],
  [.238,1.77,28.79,69.81,61.64,.978,.956],
  [.328,2.49,31.63,88.6,77.76,.946,.974,1.023],
  [.422,2.91,32.96,107.52,93.62,.968,.991,1.048],
  [.537,3.15,33.38,131.36,118.2,.975,1,1.085],
  [.662,3.83,34.81,151.36,158.17,.994,1,1.099],
  [.792,4.84,35.11,155.2,181.56,.998,1,1.101],
  [.873,4.68,35.27,155.11,182.71,.998,1,1.103],
  [1.005,3.98,34.44,149.49,158.97,.991,1,1.105],
  [1.205,3.81,32.72,135.92,124.93,.952,1,1.099],
  [1.283,3.74,33.06,137.7,128.8,.956,1,1.098],
  [1.457,4.43,34.76,153.27,164.77,.992,1,1.103],
  [1.586,4.86,35.18,155.04,180.49,.998,1,1.105],
  [1.714,4.21,34.6,150.41,163.93,.994,1,1.105],
  [1.844,3.57,33.36,134.78,125.17,.961,1,1.094],
  [1.964,2.94,32.73,112.08,99.59,.967,.991,1.065],
  [2.084,2.42,31.8,87.6,77.04,.951,.966,1.031],
  [2.189,1.64,28.31,64.33,54.02,.977,.96,1.009],
  [2.312,.12,23.56,36.91,30.17,.994,.986],
  [2.432,-.42,21.64,28.56,21.87],[2.54,-.13,21.45,29.74,21.26],rest(T)];
}
function worry({enter:E,hold:H,total:T}){
 const F=E+H;
 const take=[rest(0),rest(.315),[.391,-.24,21.86,29.49,22.12],
   [.476,.21,21.04,14.74,15.21],[.518,.62,21.44,-.62,4.01,.986,.985],
   [.583,1.62,21.03,-41.21,-25.04,.976,.956],
   [.673,1.97,20.36,-62.34,-56.78,.97,.973],
   [.751,1.85,18.62,-77.81,-76.3,.945,.995],
   [.84,1.65,16.06,-91.44,-87.15,.922,1,1.01],
   [.928,1.17,13.24,-104.33,-107.86,.892,1,1.039],
   [1.044,.89,10.76,-116.92,-123.44,.856,1,1.067],
   [1.17,.74,10.51,-117.69,-124.5,.858,1,1.073],
   [32/24,.71,10.95,-116.66,-123.83,.857,1,1.071]];
 return [...take,[E,...take.at(-1).slice(1)],[E+H*.47,.84,10.82,-116.92,-123.71,.857,1,1.071],
   ...take.toReversed().map(([t,...v],j)=>[F+[0,.049,.096,.153,.181,.219,.255,.308,.375,.407,.456,.512,.54][j],...v]),rest(T)];
}
let typing;
function keys({enter:E,hold:H,total:T},s,body){
 typing??=JSON.parse(readFileSync(new URL('./source/typing.json',import.meta.url)));
 const F=E+H;
 // The two cuffs foreshorten at different moments. Use medians over a
 // short interval; the outline of the sleeve is excluded from the fit.
 function sample(t){
  const j=s<0?1:5,lo=Math.max(E,t-.068),hi=Math.min(F,t+.068);
  const pts=typing.filter(q=>q[0]>=lo-.001&&q[0]<=hi+.001);
  const med=k=>pts.map(q=>q[k]).sort((a,b)=>a-b)[pts.length>>1];
  return [med(j),med(j+1),med(j===1?6:2)];
 }
 const contact=(t,f)=>{
   const phase=f*Math.PI*16+(s>0?Math.PI:0),beat=sin(phase);
   const [x,y,other]=sample(t===F?E:t);
   const p=body.pose(t),ca=2.34+sin(phase/4)*.33;
   const [sx,sy]=p.shoulder(s,ca);
   const upper=30.06+.79*sin(phase*.5+(s>0?Math.PI*.5:0));
   const axis=upper*rad-s*p.lean;
   const elbowX=sx+s*humerus*.969*sin(axis),elbowY=sy+humerus*.969*cos(axis);
   const wristX=x+s*19.6;
   const common=(y+other)/2;
   const diff=(y-other)*.5;
   const wristY=415.36+.89*(common-421.76)+.72*diff+
     beat*Math.max(1.04,1.96-.57*Math.min(0,diff*beat));
   const dx=s*(wristX-elbowX),dy=wristY-elbowY;
   const angle=atan2(dx,dy)/rad+s*p.lean;
   return [t,ca,upper,angle,-82.35+2.96*sin(phase+1.2)+1.66*beat,.969,hypot(dx,dy)/radius,1.064];
 };
 return [rest(0),rest(.232),[.33,-.47,21.79,31.03,23.07],
    [.373,.74,22.46,18.58,16.53,.993,.977],
    [.429,1.78,24.69,-12.09,-5.21,.985,.91,1.012],
    [.502,2.73,26.9,-37.61,-45.39,.984,.783,1.036],
    [.617,2.95,29.66,-53.52,-77.55,.968,.672,1.056],
    ...keyBeats({enter:E,hold:H}).map(([t,phase])=>contact(t,phase)),
    [F+.06,2.66,29.19,-56.11,-78.5,.969,.639,1.06],
    [F+.129,2.84,26.86,-39.79,-49.74,.972,.77,1.049],
    [F+.209,1.49,23.52,-3.12,.76,.99,.949,1.008],
    [F+.273,.46,22.3,24.53,19.29],[F+.339,-.31,21.64,31.1,23.82],rest(T)];
}
export function reaching(spec,body,s){
 const name=spec.id;
 if(s===-1&&name==='thinking')return {view:'chin',...project(thinking(spec,body))};
 if(s===1&&name==='waiting-permission')return {view:'open',...project(waiting(spec))};
 if(s===1&&name==='notification')return {view:'open',...project(reminder(spec))};
 if(s===-1&&name==='error')return {view:'heart',...project(worry(spec))};
 if(name==='working')return {view:'keys',...project(keys(spec,s,body))};
 const p=body.passive();
 return {...p,upper:shift(p.upper,spread),wrist:shift(p.wrist,relaxed)};
}
