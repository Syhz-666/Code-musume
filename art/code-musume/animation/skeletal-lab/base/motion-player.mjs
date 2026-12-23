// One skeleton, eight full takes. A hold loops only its periodic range.
// On interruption the displayed entrance can be traced backwards without
// replacing the hand. One-shots deliver all their beats before switching.
export function makePlayer(actor){
 const {catalog:items,skeleton}=actor.data;
 const byId=id=>items.find(s=>s.id===id);
 let current=items[0],goal=current,reverse=false,release=false,cycling=false;
 let showAll=false,laps=0;
 let entryMix=0,unwind=null,pending=false;
 const endOf=s=>s.enter+s.hold;
 const eps=1e-7;
 const neutralThroat=actor.bone('neck').y;
 function read(s,t=0,mix=0,speed=1){
  const def=skeleton.animations.find(a=>a.name===s.id);
  const old=def.play;
  if(mix&&t>0)def.play={loop:false,range:[t,s.total]};
  try{actor.play(s.id,{loop:false,mix,speed})}finally{if(old)def.play=old;else delete def.play}
  actor.update(mix?0:t);
 }
 function begin(s,mix=0){
  current=goal=s;reverse=release=pending=false;laps=0;
  entryMix=mix;unwind=null;
  read(s,0,mix);
 }
 function seek(id,time){
  const s=byId(id);if(!s)throw Error('Invalid clip');
  current=goal=s;reverse=release=showAll=pending=false;laps=0;
  entryMix=0;unwind=null;
  read(s,Math.max(0,Math.min(time,s.total)));
  // Clicking the exit marker must play the exit even at the exact loop seam.
  if(s.exit&&time>=endOf(s)-eps)release=true;
 }
 function change(id){
  const next=byId(id);if(!next)throw Error('Invalid clip');
  showAll=false;goal=next;
  if(reverse||release){pending=true;return}
  if(current.once)return;
  if(next===current)return;
  if(current.id==='idle'){
   // More travel when leaving at the bottom of a dip. Avoid throwing
   // head and torso back to rest before the arms have started moving.
   const distance=Math.abs(actor.bone('neck').y-neutralThroat);
   begin(next,.14+Math.min(.062,distance*.007));return;
  }
  if(actor.time<current.enter-eps){
   reverse=true;
   if(actor.time<entryMix-eps){
    // The visible pose is still a mix of idle and the incoming take.
    // Reading only the new clip backwards would erase the old contribution
    // in one frame. Bone 2D captures the exact mixed pose on a second mix.
    const start=actor.time,duration=.16-.032*start/entryMix;
    unwind={start,duration,spent:0};
    read(current,0,duration,0);
   }
   return;
  }
  release=true;
  // Range playback starts at the hold boundary. The two poses use
  // identical attachments, so Bone 2D can interpolate their deformation.
  // During sleep there is no hand change. Blend through the big inhale
  // toward the end of the release instead of lunging to the exhale first.
  const blend=current.id==='sleeping'?.275:current.id==='waiting-permission'?.163:.10;
  read(current,endOf(current),blend);
 }
 function next(){
  if(goal!==current||pending){begin(goal);return}
  if(showAll){
   const i=items.indexOf(current)+1;
   if(i===items.length)showAll=false;
   begin(items[i%items.length]);return;
  }
  if(cycling)begin(current);else begin(items[0]);
 }
 function advance(seconds){
  let dt=Math.max(0,seconds);
  while(dt>eps){
   const tail=current.total;
   if(unwind){
    const step=Math.min(dt,unwind.duration-unwind.spent);
    actor.update(step);unwind.spent+=step;dt-=step;
    if(unwind.duration-unwind.spent>eps)return;
    next();continue;
   }
   if(reverse){
    const speed=Math.min(1.65,current.enter/current.exit);
    const left=actor.time/speed;
    if(dt<left-eps){read(current,actor.time-dt*speed);return}
    dt=Math.max(0,dt-left);next();continue;
   }
   const persist=!release&&!current.once&&!showAll&&!cycling;
   const cap=persist?endOf(current):tail;
   const left=Math.max(0,cap-actor.time);
   const step=Math.min(left,dt);
   if(step>0)actor.update(step);
   dt-=step;
   if(step<left-eps)break;
   if(persist){read(current,current.enter);laps++}
   else next();
  }
 }
 function phase(){
  if(reverse)return '沿原路收手';
  if(current.once)return '完整动作';
  if(release||actor.time>endOf(current)+eps)return '收势';
  return actor.time<current.enter-eps?'进入':'持续';
 }
 begin(current);
 return {change,seek,advance,phase,
   reel(){showAll=true;begin(items[0])},
   repeat(v){cycling=v;showAll=false},
   get state(){return current},get target(){return goal},get laps(){return laps},
   get reelMode(){return showAll},get clock(){return unwind?unwind.start*(1-unwind.spent/unwind.duration):actor.time}};
}
