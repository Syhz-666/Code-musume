// The original offsets were measured in head space, after undoing roll.
// All Y values here are positive DOWN. R is the character's right eye
// (image left). The catchlight moves a little differently from the iris.
const mix=(a,b,t)=>a+(b-a)*t;
const sat=v=>Math.min(1,Math.max(0,v));
const z=t=>[t,0,0,0,0,0,0];
// t, R/L sight vectors (x,y per eye), lid heights at the crown relative
// to their rest values. Do not put a free oscillation on the eyeballs.
function sight({id,enter:E,hold:H,total:T}){
 const F=E+H;
 switch(id){
  case 'idle':return [z(0),[1.52,.25,.42,.06,.3,.47,.16],[2.95,-.12,-.15,-.16,.5,.01,.29],
    [3.85,-.56,.11,-.4,.56,.15,.39],[4.44,-.09,-.26,-.02,.19,0,0],
    [6.18,.23,.56,.15,.26,.71,.2],[7.09,-.21,.26,-.15,.58,.27,.42],
    [7.7,-.62,0,-.47,.36,0,.32],[8.53,-.39,-.25,-.1,.17,-.24,.08],z(T)];
  case 'thinking':{
   const anchor=t=>[t,.07,-.38,.19,-.56,.01,-.64];
   return [z(0),z(.72),[1.065,.23,-.35,.26,-.12,-.18,-.41],anchor(E),
    [1.52,-.29,-.78,-.06,-1.22,-.27,-1.16],[1.83,-1.13,-2.26,-.5,-2.65,-.23,-1.58],
    [2.28,-2.24,-4.35,-1.16,-4.17,-.51,-1.61],[2.85,-2.57,-4.79,-1.42,-4.58,-.69,-2.21],
    [3.55,-2.74,-4.53,-1.26,-4.83,-.49,-1.16],[4.54,-2.19,-4.27,-1.04,-4.56,-.32,-.89],
    [4.88,-1.81,-2.73,-.63,-2.71,0,-.06],[5.27,-.4,.51,-.56,.62,.29,.08],
    [5.58,-.16,.33,-.21,.21,.11,.08],[5.98,.04,-.36,.21,-.41,.09,-.35],
    anchor(F),[6.43,-.12,.04,.01,.1,.09,0],z(T)];
  }
  case 'working':{
   const keys=t=>[t,-.26,3.63,-.06,3.98,5.6,6.31];
   return [z(0),[.23,-.05,.1,-.29,.63,.36,.62],[.43,-.33,1.17,-.47,1.63,1.13,1.91],
    [.537,-.39,3.14,-.29,3.67,5.11,6.09],keys(E),
    [1.25,.03,3.92,.13,4.18,5.79,6.44],[2.07,-.04,3.53,.11,3.87,5.71,6.04],
    [2.94,.22,3.89,.38,4.13,5.87,6.22],[3.79,-.21,3.51,0,3.76,5.46,5.89],
    keys(F),[4.536,-.39,3.14,-.29,3.67,5.11,6.09],[4.626,-.36,.92,-.48,1.31,1.18,1.79],
    [4.77,-.14,.1,-.24,.52,.33,.41],z(T)];
  }
  case 'waiting-permission':{
   const ask=t=>[t,.16,-1.36,.22,-.35,-.46,-.39];
   return [z(0),[.34,-.91,-1.72,.06,-.21,-1.38,.84],[.53,-.33,-1.34,-.23,-.34,-.96,.54],
    ask(E),[1.51,.45,-1.32,.12,-.36,-.44,-.45],[1.9,.44,-1.04,-.19,-.26,-.47,-.72],
    [2.3,-.18,.24,-.56,.31,.23,.17],[2.73,-.92,-.87,-.71,-.89,-.83,-.68],
    [3.2,-1.21,-.92,-.9,-1.41,-.93,-.95],[3.58,-1.41,-1.19,-.81,-1.76,-1.09,-1.06],
    [4.07,.48,-1.89,.31,-.78,-.34,-.72],ask(F),
    [4.587,-.33,-1.34,-.23,-.34,-.96,.54],[4.694,-.91,-1.72,.06,-.21,-1.38,.84],z(T)];
  }
  case 'notification':return [z(0),[.21,-.37,-.25,-.32,.59,.04,1.01],
    [.59,.67,-.31,.25,.36,.71,.59],[.89,1.02,-.62,.56,.23,.52,.16],
    [1.26,.42,.18,.11,.44,.74,.62],[1.59,-.38,-.99,.06,.12,.85,.15],
    [1.82,-.15,-.22,-.25,.34,.32,.78],[2.19,.42,.47,.06,.88,.45,1.22],
    [2.49,-.06,.53,-.35,.95,.14,.91],z(T)];
  case 'done':return [z(0),[.13,.25,.41,.11,1.91,1.43,2.98],
    [.45,-.63,2.22,-.39,3.03,3.54,4.71],[.71,-.33,1.91,-.85,3.39,3.07,5.29],
    [1.07,-.05,1.53,-.84,3.11,2.84,5.07],[1.46,.51,1.24,-.33,2.93,2.44,4.52],
    [1.81,.75,.92,.24,2.37,1.6,3.59],[2.21,-.05,.36,.04,1.15,.18,.91],z(T)];
  case 'error':{
   // The source holds one frame. Its recovery reverses the original 24 Hz
   // approach at 60 Hz. Mirror the gaze with exactly the same timing.
   const entry=[z(0),[.238,-.43,.21,-.14,.56,-.13,.03],[.296,-.55,.38,-.23,.87,-.14,.28],
    [.355,-.79,1.21,-.48,1.76,3.65,6.67],[.525,-.51,1.63,-.21,2.16,4.37,6.23],
    [.73,-.1,1.81,.2,1.51,3.88,5.13],[1,.15,2.36,.33,1.43,4.49,4.94],
    [32/24,.48,2.41,.19,1.33,4.75,5.05]];
   return [...entry,[E,...entry.at(-1).slice(1)],...entry.toReversed().map(([t,...p])=>[F+(32-t*24)/60,...p]),z(T)];
  }
  case 'sleeping':{
   const a=[z(0),z(.071),[.201,-.23,1.55,-.29,2,0,0],[.328,-.26,3.52,-.44,4.22,0,0],
      [.475,-.39,5.12,-.53,5.62,0,0],[16/24,0,2,0,2,0,0]];
   return [...a,[E,...a.at(-1).slice(1)],...a.toReversed().map(([t,...v])=>[F+(16-24*t)/48,...v]),z(T)];
  }
 }
}
// t, right and left closure, pressed heights of the two upper envelopes.
// The contour can still move after contact. This matters on waking up,
// on the rising smile-blink, and when the raised palm settles.
function blinks({id,enter:E,hold:H,total:T}){
 const F=E+H;
 const relax=t=>[t,0,0];
 switch(id){
  case 'idle':return [
   relax(3.207),[3.29,.09,.11,199.3,185.4],[3.375,.19,.22,202.4,189.1],
   [3.442,.49,.53,211.8,199.3],[3.50,.778,.751,220.5,209.6],
   [3.552,1,1,224.6,214.3],[3.621,1,1,222.9,211.73],[3.728,1,1,225.4,214.68],
   [3.748,1,.991,225.08,214.49],[3.792,.824,.752,221.36,209.5],[3.88,.498,.48,212.8,198.7],
   [3.946,.235,.239,203.71,189.7],[4.041,.095,.11,199.84,185.9],relax(4.147),
   relax(7.178),[7.297,.086,.104,199.3,185.1],[7.372,.274,.28,204.8,190.15],
   [7.425,.513,.54,212.7,198.7],[7.491,.695,.708,216.3,203.7],
   [7.546,.866,.925,220.4,209.12],[7.589,1,1,222.8,211.3],
   [7.637,1,1,225.56,214.47],[7.698,1,1,223.16,212.2],
   [7.751,.706,.659,215.7,203.1],[7.82,.44,.408,209.69,195.7],
   [7.92,.179,.185,201.65,188.07],[8.024,.065,.071,198.3,184.02],relax(8.102)];
  case 'thinking':return [relax(4.591),[4.67,.074,.094,198.6,183.73],[4.712,.159,.178,201.74,186.9],
    [4.751,.606,.60,211.84,198.24],[4.80,.704,.688,217.1,202.7],
    [4.835,.757,.731,221.34,206.4],[4.887,.881,.862,225.92,210.67],
    [4.93,1,1,228.42,213.8],[5.082,1,1,226.43,212.31],[5.214,1,1,226.2,211.65],
    [5.25,.972,.963,224.4,209.03],[5.296,.84,.78,220.71,205.89],
    [5.356,.642,.632,214.7,199.21],[5.432,.251,.248,204.6,189.14],
    [5.536,.079,.062,199,183.8],relax(5.65)];
  case 'working':return [relax(.53),[.56,.27,.198,209.58,193.54],
    [.586,.837,.686,228.24,208.23],[.619,.826,.698,227.92,208.38],
    [.651,.458,.398,216.52,201.69],[.668,.408,.372,215.57,201.2],
    [.696,.047,.065,204.93,189.68],relax(.738),relax(F+.014),
    [4.452,.066,.082,206.3,191.22],[4.467,.45,.403,216.51,201.64],
    [4.486,.811,.658,227.54,208.11],[4.51,.85,.698,228.1,208.39],
    [4.521,.778,.666,226.33,207.12],relax(4.541)];
  case 'waiting-permission':return [relax(1.858),[1.949,.112,.048,200.15,183.78],
    [2.008,.574,.485,213.63,196.29],[2.049,.745,.633,219.97,201.44],
    [2.092,.803,.806,223.4,206.16],[2.135,.841,.884,226.82,210.16],
    [2.19,1,1,233.16,216.9],[2.293,1,1,234.11,217.39],
    [2.346,1,1,232.94,216.5],[2.38,.818,.893,228.83,211.89],
    [2.427,.651,.622,217.53,201.41],[2.465,.512,.473,212.62,196.69],
    [2.52,.154,.169,202.05,187.34],[2.581,.073,.078,198.71,184.33],relax(2.647)];
  case 'error':return [relax(.367),[.418,.583,.646,217,208.2],relax(.468),
    relax(5.221),[5.242,.583,.646,217,208.2],relax(5.263)];
  case 'sleeping':{
   const a=[relax(.071),[.131,.073,.089,199,184.45],[.216,.271,.286,204,190.24],
     [.292,.48,.495,211.11,197.38],[.333,.588,.597,214.55,200.81],[.367,.649,.665,216.81,203.23],
     [.416,.793,.827,223.24,209.63],[.469,.859,.986,227.56,213.76],
     [.548,.996,1,231.14,218.43],[16/24,1,1,233.02,220.29]];
   return [...a,[E,...a.at(-1).slice(1)],[1.81,1,1,232.72,220.02],[2.92,1,1,232.23,219.91],
     [3.98,1,1,232.61,220.09],...a.toReversed().map(([t,...v])=>[F+(16-t*24)/48,...v])];
  }
  default:return [];
 }
}
export function eyeActing(spec,{s,k,move,add,smooth,opacity}){
 const {id,total:T,enter:E,hold:H}=spec;
 const right=s<0,work=id==='working',sleep=id==='sleeping',happy=id==='done',think=id==='thinking',idle=id==='idle';
 const sightline=sight(spec),base=right?197.08:182.05,shutTop=right?232.24:217.86;
 const socket=right?[-1.41,-.93]:[-.84,-.76];
 const travel=shutTop-base;
 // Relative arc heights at the temporal and nasal corners. Values are
 // distinct for the expression, including the arch of the idle blink.
 const [lateral,nasal]=({
   idle:right?[1.28,1.68]:[1.36,6.43],
   thinking:right?[-5.77,1.02]:[-5.11,5.43],
   working:right?[3.24,2.21]:[-1.4,2.06],
   'waiting-permission':right?[2.44,5.09]:[-1.04,8.11],
   sleeping:right?[-1.54,2.83]:[-.6,8.28]
 })[id]||(right?[1.37,-1.91]:[.59,4.32]);
 const blink=blinks(spec);
 const keys=[[0,0],[T,0],...blink.map(([t,r,l,ry,ly])=>[t,right?r:l,right?ry:ly])].sort((a,b)=>a[0]-b[0]);
 const times=[...new Set([...sightline,...keys,...(spec.exit?[[E],[E+H]]:[])].map(a=>a[0]))].sort((p,q)=>p-q);
 const lidRows=keys.map(([t,v,y])=>{
   const p=smooth(sightline,t),dy=p[right?4:5];
   return [t,v,y==null?0:y-base-dy];
 });
 const motion=times.map(t=>{
   const p=smooth(sightline,t),dy=p[right?4:5];
   const [v,height]=smooth(lidRows,t);
   const d=right?0:2,dx=p[d],down=p[d+1];
   // The lower lid comes up under the iris as the cheek rises. Keep
   // this contribution out of the closed silhouette.
   const narrow=think?.229+.127*sat(-down/4.03):happy?.178:work?.081:id==='waiting-permission'?.08:id==='error'?.152:0;
   const phase=spec.exit?smooth([[0,0],[E,1],[E+H,1],[T,0]],t)[0]:sat(dy/3.04);
   const up=v+(1-v)*sat(dy/travel);
   const low=v+(1-v)*narrow*phase;
   const middle=dy+height-up*travel+(think?.18:sleep?(right?.12:-.57):idle?(right?-.02:-.41):0)*v;
   const edge=middle+v*(lateral-(idle?(right?-8:-5.1):think?(right?-5.44:-5.36):work?(right?-4:-9.6):sleep?(right?.64:2.36):id==='waiting-permission'?(right?1.04:-.79):right?-10:-9));
   const inside=edge+v*(nasal-lateral);
   return [t,v,up,low,edge,2*middle-.5*(edge+inside),inside,dx,down];
 });
 const shut=motion.map(([t,v])=>[t,v]);
 for(const [j,part] of ['out','crest','in'].entries())
   move('arc-'+part+k,motion.map(row=>[row[0],s*(sleep?(right?1.14:j===2?3.48:4.54):think?.92:idle?1.37:1.29)*row[1]**2/.344,-row[4+j]/.344]));
 move('lid'+k,motion.map(([t,v,up])=>[t,0,-68*up]));
 move('lower'+k,motion.map(([t,v,up,low])=>[t,0,21*low]));
 // Carry the very end of the lash onto the closed arc. The drawing
 // flattens here on waking, it should not keep the open eye's upturn.
 const wingDrop=think?(right?1.28:.61):sleep?(right?1.24:1.33):id==='waiting-permission'?(right?1.5:1.58):0;
 const thickness=think?-1.04:id==='waiting-permission'?-1.51:sleep?-.37:idle?.34:work?-.6:0;
 move('lash-depth'+k,add(shut,v=>[0,-v*thickness/.052]));
 move('wing'+k,add(shut,v=>[-s*(right?7.94:sleep?5.91:8.32)*v/.158,-wingDrop*v*v/.158]));
 move('socket'+k,[[0,...socket],[T,...socket]]);
 // Refine the line of sight independently from the reflection. The
 // character's head moves first on a nod. On the typing loop the
 // pupil follows the key plane, the corneal light is higher than it.
 // The thinking gaze releases before contact of the lids. On re-opening
 // the pupils settle before the lashes; a separate glint channel avoids
 // sliding the highlight down the eyelid. Use the same keys on reverse.
 const correction=(t,dy,v)=>{
   const follow=t=>{
     if(think)return smooth([[0,0],[4.591,0],[4.67,.27],[4.712,1.07],
      [4.753,right?3.21:4.16],[4.8,4.19],[4.93,3.06],[5.25,2.89],
      [5.356,3.06],[5.432,1.64],[5.536,.38],[5.65,0],[T,0]],t)[0];
     if(work)return -smooth([[0,0],[.23,right?.29:.91],[.43,1.43],
      [.537,1.96],[.696,1.62],[E,.32],[E+H,.32],[4.452,1.62],
      [4.536,1.96],[4.626,1.43],[4.77,right?.29:.91],[T,0]],t)[0];
     if(id==='waiting-permission')return smooth([[0,0],[1.858,0],[2.008,1.04],
      [2.135,1.86],[2.38,2.56],[2.465,right?3.16:3.74],[2.52,.91],[2.647,0],[T,0]],t)[0];
     if(sleep)return -(right?.57:.99)*sat(dy/1.9);
     if(id==='error')return -(right?1.18:1.55)*v;
     return 0;
   };
   const vertical=follow(t);
   const gate=spec.exit?smooth([[0,0],[Math.min(.41,.64*E),1],[E,1],[E+H,1],[T-.06,.28],[T,0]],t)[0]:
     smooth([[0,0],[.26,1],[T-.4,1],[T,0]],t)[0];
   if(think)return [0,vertical+(right?.61:1.16)*sat(-dy/4.3)];
   if(work)return [(right?-.96:.37)*gate,vertical-(right?1.21:.62)*sat(dy/3.42)];
   if(id==='waiting-permission')return [(right?-.55:-.41)*gate,vertical-.16*gate];
   if(id==='notification')return [(right?-1.32:.22)*gate,-1.76*gate];
   if(happy)return [(right?-.74:-.56)*gate,(right?-.92:.52)*gate];
   if(id==='error')return [(right?-1.13:.34)*gate,vertical-.78*gate];
   return [0,vertical];
 };
 move('iris'+k,motion.map(([t,v,,,,,,x,y])=>{
   const [dx,dy]=correction(t,y,v);
   return [t,x+dx-socket[0],-y-dy-socket[1]];
 }));
 // A highlight stays on the lit part of the cornea, anchored to the iris.
 move('glint'+k,motion.map(([t,v,,,,,,x,y])=>{
   const catchDown=9.51*v**1.21;
   const shift=id==='waiting-permission'&&!right?
     smooth([[0,0],[.34,3.57],[.52,2.91],[E,1.37],[1.48,.83],[2.12,0],
       [2.78,2.32],[3.32,3.43],[3.63,4.03],[4.11,1.23],[E+H,1.37],
       [4.59,2.91],[4.69,3.57],[T,0]],t)[0]:0;
   const glintX=work?(right?.87:-.89)*sat(y/3.57):shift;
   const [dx,dy]=correction(t,y,v);
   return [t,-x*(right?.05:.45)+glintX-.86*dx,-y*(think?.035:.103)-catchDown+.91*dy];
 }));
 opacity('canthus',shut,v=>Math.max(0,1-1.21*v**.81));
 opacity('fan',shut,v=>.95*(1-v*(sleep||id==='waiting-permission'?.25:1)));
 opacity('flick',shut,v=>v*(sleep?(right?.94:.36):id==='waiting-permission'?.12:0));
 opacity('crease',shut,v=>.82*(1-v*(idle?.31:sleep?.58:.44)));
 opacity('crease-glow',shut,v=>.81*(1-v*.75));
 return shut;
}
