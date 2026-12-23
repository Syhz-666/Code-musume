// UV materials for the animated face and the rounded fingers. The skin
// sampler is the same V3 painted blank head, modulated for the lighting of
// the base rig. The edge of the material feathers over the cheek hatching.
import {execFileSync as exec} from 'node:child_process';
const clamp=t=>Math.max(0,Math.min(1,t));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
const lerp=(a,b,t)=>a+t*(b-a);
const curve=(a,t)=>{
 let j=1;while(j<a.length-1&&a[j][0]<t)j++;
 const [m,n]=a[j-1],[p,q]=a[j];return lerp(n,q,clamp((t-m)/(p-m)));
};
const add=(a,b,t)=>a.map((v,j)=>lerp(v,b[j],t));
export function material(name,w,h,shade,{images,project}){
 const data=Buffer.alloc(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,c=shade((x+.5)/w,(y+.5)/h);
  for(let j=0;j<4;j++)data[i+j]=Math.round(Math.max(0,Math.min(255,c[j]??255)));
 }
 const bytes=exec('ffmpeg',['-v','error','-f','rawvideo','-pix_fmt','rgba','-s',w+'x'+h,'-i','-','-f','image2pipe','-c:v','png','-'],{input:data,maxBuffer:18e6});
 images[name]='data:image/png;base64,'+bytes.toString('base64');
 project.images.push({id:'tex_'+name,name,width:w,height:h});
}
export function faceMaterials(kit){
 const src=exec('ffmpeg',['-v','error','-i','art/02-head-skin.png','-f','rawvideo','-pix_fmt','rgba','-'],{maxBuffer:10e6});
 material('visage',840,540,(u,v)=>{
  const x=60+210*u,y=154+135*v;
  const idx=4*(Math.round(420+(x-166)*1.93)+1254*Math.round(295+(y-200)*1.66));
  const pigment=[src[idx]+1,src[idx+1]+1,src[idx+2]+1.85];
  const mix=add([254,238,229],pigment,.4);
  const blush=(cx,cy)=>Math.exp(-((x-cx)**2/660+(y-cy)**2/370));
  const tone=add(mix,[255,211,199],clamp(blush(115,250)+blush(221,232)));
  const hl= Math.exp(-((x-166)**2/139+(y-237)**2/79));
  const base=add(tone,[255,247,243],hl*.29);
  const right=x<145;
  const outer=right?
    curve([[176,106],[187,99],[199,91],[208,84],[216,81],[227,81],[241,85],[251,91]],y):
    curve([[165,211],[174,222],[184,238],[194,242],[208,241],[220,235],[233,225]],y);
  const distance=right?x-outer:outer-x;
  const bottom=right?curve([[80,228],[95,239],[107,242],[119,243.2],[139,237.4],[151,224]],x)
                 :curve([[181,209],[188,218],[198,227],[215,227.8],[229,225],[243,213]],x);
  const top=right?curve([[75,213],[100,188],[117,184],[132,185],[144,196]],x):curve([[180,189],[195,175],[210,170],[228,172],[243,185],[258,190]],x);
  // Hair locks continue past the eye. Their light and dark edges use a
  // strip perpendicular to the hair line, independent of lid openness.
  const shade=clamp(Math.max(smooth(0,9,7-distance),smooth(0,10,187-y)*.24));
  const warm=add(base,[249,181,162],shade*.54);
  const fall=smooth(-.6,-2.24,distance),shadow=smooth(-11,-3,distance);
  const hair=add(add([252,249,251],[211,209,229],shadow*.55),[140,104,118],smooth(-5,-1.55,distance)*.84);
  const edge=add(warm,hair,fall);
  const lashWing=right?smooth(204,209,y)*smooth(229,223,y)*smooth(65,73,x):smooth(174,180,y)*smooth(208,198,y)*smooth(263,253,x);
  const cover=smooth(bottom+6,bottom+1.4,y)*smooth(top-3,top+1.6,y)*Math.max(smooth(-7,-2,distance),lashWing);
  const a=cover*(right?smooth(148,140.5,x):smooth(177,186,x));
  const mouth=smooth(27,20,Math.abs(x-171))*smooth(244,249,y)*smooth(282,276,y);
  const ink=add(edge,base,mouth);
  return [...ink,255*Math.max(a,mouth)];
 },kit);
 // Sample the same illustrated iris atlas with the navy upper shadow and
 // cool translucent lower crescent of the homewear close-ups. The pupil
 // and limbal edge remain visible as the catchlights move independently.
 const parts=exec('ffmpeg',['-v','error','-i','art/03-face-features.png','-f','rawvideo','-pix_fmt','rgba','-'],{maxBuffer:10e6});
 material('iris-field',268,284,(u,v)=>{
  const dx=2*u-1,dy=2*v-1,r=Math.hypot(dx,dy);
  const f=Math.min(1,.963/Math.max(r,.0001));
  // Maintain the painted iris edge. A slightly rounder pupil leaves room
  // for the pale lower reflection when the character looks down.
  const centre=1-smooth(.21,.58,r);
  const x=304+113.2*dx*f*(1-.061*centre),y=757.5+116.7*dy*f*(1+.155*centre);
  const i=(Math.floor(y)*1024+Math.floor(x))*4;
  const rgb=[0,1,2].map(k=>{
   const a=lerp(parts[i+k],parts[i+k+4],x%1);
   const b=lerp(parts[i+k+4096],parts[i+k+4100],x%1);
   return lerp(a,b,y%1);
  });
  const p=smooth(.43,.74,v),q=smooth(.29,.56,v);
  const vals=[.813-.245*q,.742-.13*q,.781-.109*q];
  const dye=rgb.map((c,i)=>c*lerp(vals[i],[.9,.9,.968][i],smooth(.55,.88,v)));
  // Two distinct reflections on the lower half of the cornea. The
  // crescent rises at either side of the pupil and stops at the ink rim.
  const shade=smooth(.49,.36,r);
  const inner=Math.hypot(dx*1.069,(dy-.772)*1.087);
  const sky=smooth(.84,.71,inner)*smooth(.99,.77,r)*(1-.55*shade);
  const glaze=add(dye,[128,158,201],.665*sky);
  const pin=smooth(.685,.57,inner)*smooth(1.05,.96,r)*smooth(.26,.37,dy);
  const lit=add(glaze,[183,219,251],.891*pin);
  // The top third of the original iris is violet-grey. A sharp dark
  // radial break separates it from the lower blue band. Keep the
  // reflection inside the iris, independently of the pupil below.
  const arc=smooth(-.09,.02,dy+.44*dx*dx);
  const cap=1-smooth(-.22,-.16,dy-.15*dx*dx);
  const upper=add(lit,[69,58,91],.66*cap);
  const warm=add(upper,[38,32,55],.43*(1-cap)*(1-arc));
  const pupil=smooth(1.07,.84,Math.hypot(dx/.271,(dy+.019)/.337));
  const gleam=Math.exp(-((dx+.02)**2/.014+(dy+.136)**2/.024));
  const centreInk=add([7,11,29],[55,48,83],gleam);
  const detail=add(warm,centreInk,pupil*.962);
  const ring=smooth(.808,.921,r)*(.976-.65*p*smooth(.51,.95,dy));
  return add(detail,add([11,4,23],[29,32,57],p),ring);
 },kit);
 // Blush tint is driven by the expression envelope, below the lashes.
 material('blush',172,112,(u,v)=>{
  const r=(u-.5)**2*4+(v-.5)**2*4;
  return [251,112,112,255*(1-smooth(0,.99,r**.65))];
 },kit);
 material('lip-shade',122,34,(u,v)=>[150,58,63,(122+115*(Math.abs(u-.5)*2)**2)*(1-.52*v)],kit);
 material('lid-shadow',190,96,(u,v)=>[103,74,88,58*smooth(1,.75,v)*(1-u*.34)],kit);
 material('corner-ink',182,80,(u,v)=>{
   const ink=add([48,11,25],[153,49,39],smooth(0,.84,u));
   return [...ink,255*(1-.24*smooth(.2,.98,u))];
 },kit);
 material('lash-ink',270,96,(u,v)=>{
  const t=clamp((u-.16)/.84);
  const ends=clamp(smooth(.43,.028,t)+smooth(.7,1,t));
  const hue=add([14,6,13],[101,14,22],ends*.82);
  const glimmer=Math.exp(-((t-.53)**2/.052+(v-.36)**2/.026));
  return add(hue,[122,117,134],glimmer*.36);
 },kit);
}
