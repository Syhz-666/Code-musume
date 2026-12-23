import {eyeActing} from './eyes.mjs';
import {animatePosture} from './posture.mjs';
const mix=(a,b,t)=>a+(b-a)*t;
const round=t=>+t.toFixed(9);
const tangent=(a,i,j)=>{
 const p=a[i-1],q=a[i],r=a[i+1];if(!p||!r)return 0;
 const left=(q[j]-p[j])/(q[0]-p[0]),right=(r[j]-q[j])/(r[0]-q[0]);
 return left*right<=0?0:2*left*right/(left+right);
};
export function smooth(a,t){
 let i=a.findIndex(p=>p[0]>=t);
 if(i<1)return (i<0?a.at(-1):a[0]).slice(1);
 const p=a[i-1],q=a[i],dt=q[0]-p[0],u=(t-p[0])/dt;
 return q.slice(1).map((_,j)=>{
  const m=j+1;
  return mix(p[m],q[m],u*u*(3-2*u))+dt*u*(1-u)*((1-u)*tangent(a,i-1,m)-u*tangent(a,i,m));
 });
}
export function motion(a,id,prop,points){
 const dedup=new Map(points.map(([t,...v])=>[round(t),[round(t),...v]]));
 const arr=[...dedup.values()].sort((l,r)=>l[0]-r[0]);
 const keys=arr.map(([time,...value],i)=>{
  const p=arr[i],q=arr[i+1];
  if(!q)return {time,value};
  const curve=value.flatMap((_,j)=>{
   const d=q[j+1]-p[j+1],f=d===0?0:(q[0]-p[0])/(3*d);
   return [1/3,tangent(arr,i,j+1)*f,2/3,1-tangent(arr,i+1,j+1)*f];
  });
  return {time,value,curve};
 });
 (a.bones[id]??={})[prop]=keys;
}
export function animateFace(spec,a,rig){
 const {id,total:T,enter:E,hold:H,exit:X}=spec,F=E+H;
 const work=id==='working',sleep=id==='sleeping',oops=id==='error',ask=id==='waiting-permission',
       think=id==='thinking',wave=id==='notification',happy=id==='done',idle=id==='idle';
 const {sides,doc}=rig;
 const line=(name,prop,arr)=>motion(a,name,prop,arr);
 const move=(name,arr)=>line(name,'translate',arr);
 const turn=(name,arr)=>line(name,'rotate',arr);
 const posture=animatePosture(spec,a,rig,{motion,smooth});
 // The problem gesture has a very short hesitation before the hand
 // reaches its final position. Its 33 entry samples run backwards at
 // 60 Hz on exit. Do not stretch the smile change across the whole arm lift.
 const worry=keys=>[...keys,[E,1],[F,1],
   ...keys.slice().reverse().map(([t,v])=>[F+(32-t*24)/60,v]),[T,0]];
 const emotion=(full,zero=0)=>happy?[[0,zero],[.35,mix(zero,full,.5)],[.732,full],[1.556,full],[2.18,zero],[T,zero]]:
  wave?[[0,zero],[.54,full],[1.93,full],[2.56,zero],[T,zero]]:
  idle?[[0,zero],[T,zero]]:
  oops?worry([[0,0],[.19,.07],[.335,.46],[.543,.72],[1.05,.92]]).map(([t,v])=>[t,mix(zero,full,v)]):
  [[0,zero],[E*.19,zero],[E,full],[F,full],[F+X*.91,zero],[T,zero]];
 const add=(a,fn)=>a.map(([t,v])=>[t,...fn(v,t)]);
 for(const [k,s] of sides){
  const opacity=(name,shut,fn)=>{
   doc.slots.find(s=>s.id===name+k).color=[1,1,1,fn(0)];
   a.slots[name+k]={rgba:shut.map(([time,v])=>({time,value:[1,1,1,fn(v)]}))};
  };
  const shut=eyeActing(spec,{s,k,move,add,smooth,opacity});
  const natural=emotion(happy?.172:think?.128:work?.068:wave?.11:oops?.083:ask?.091:sleep?.024:.080,.080);
  const toneKeys=[...new Set([...shut,...natural].map(x=>x[0]))].sort((a,b)=>a-b);
  a.slots['cheek'+k]={rgba:toneKeys.map(time=>({time,value:[1,1,1,smooth(natural,time)[0]+(idle?.105:think?.033:.012)*smooth(shut,time)[0]]}))};
  const focus=emotion(1),isR=s<0;
  const brow=oops?3.1:think?isR?1.4:2.8:work?-1.3:ask?1.44:happy?-1.33:wave?2.08:sleep?-1.5:.2;
  const rotate=oops?-s*7.4:think?-s*2:work?s*1.55:happy?-s*2.14:0;
  move('brow'+k,add(focus,v=>[0,brow*v]));
  turn('brow'+k,focus.map(([t,v])=>[t,v*rotate]));
 }
 const lip=happy?[[0,0],[.62,0],[.702,.47],[.797,.94],[.982,1],[1.32,1],[1.575,.93],[1.68,.63],[1.789,.0],[T,0]]:emotion(0);
 const morph=oops?worry([[0,0],[.254,0],[.318,.081],[.351,.19],[.385,.607],[.417,.86],[.483,.865],[.551,.997],[.636,1],[.839,.99],[1.19,1]]):emotion(1);
 // On the sleep loop the lips settle after the eyelids close, relax
 // slightly as the head rises and recover before the eyes open.
 const resting=keys=>[[0,0],...keys,[T,0]];
 const lipBend=sleep?resting([[.29,.13],[E,.49],[1.16,.52],[1.75,.69],[2.34,1],[3.31,.83],[4.03,.98],[F,.49],[4.69,.16]]):oops?worry([[0,0],[.234,0],[.33,.203],[.417,.490],[.477,.595],[.55,.822],[.672,.86],[.9,.923],[1.235,1]]):morph;
 const width=oops?.349:sleep?.57:happy?1.073:work?.93:think?1.01:ask?.96:1;
 const corners=oops?-1.225:happy?-.818:work?.26:sleep?-.39:ask?.19:think?.08:0;
 const lipP=add(morph,v=>[v*(happy?-2.84:0),v*(oops?-1:work?-1.4:happy?.26:0)]);
 move('smile',lipP);
 const narrow=sleep?resting([[.27,.136],[.322,.17],[.413,.55],[.512,.57],[.585,.634],[E,.646],[1.004,.85],[1.706,.862],[2.338,1],[3.413,.913],[4.049,.99],[F,.646],[4.68,.31]]):morph;
 line('smile','scalex',narrow.map(([t,v])=>[t,mix(1,width,v)]));
 move('jaw',add(lip,v=>[0,-17*v]));
 move('corners',add(happy?lip:lipBend,v=>[0,11*corners*v]));
 // A short mouth needs less height difference between the ends of the
 // stroke. Compensate for the pose of the head as the corners contract.
 if(oops)turn('smile',morph.map(([t,v])=>[t,-15.84*v**1.67]));
 if(sleep)turn('smile',resting([[.34,-4.43],[E,-7.43],[1.33,-8.02],[2.31,-6.94],[3.53,-5.64],[F,-7.43],[4.69,-4.35]]));
 const opa=(slot,times,rgb=[1,1,1])=>{
  doc.slots.find(s=>s.id===slot).color=[...rgb,times[0][1]];
  a.slots[slot]={rgba:times.map(([time,v])=>({time,value:[...rgb,v]}))};
 };
 opa('lip-edge',lip.map(([t,v])=>[t,.8*(1-Math.min(1,3*v))]));
 opa('inner-lip',lip.map(([t,v])=>[t,Math.min(1,v*3)]));
 opa('lip-rim',lip.map(([t,v])=>[t,v*.8]));
 opa('lip-line',morph.map(([t,v])=>[t,mix(.81,sleep?.46:oops?.89:happy?.85:.85,v)]));
 return posture;
}
