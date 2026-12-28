/* Short, original bass studies shared by Custom flow and Rehearse.
   Pattern steps are chord degrees. The display still counts from the song key. */
window.BassCommonLines=(()=>{
 'use strict';
 const H=window.BassRehearsalHarmony;
 const pc=n=>(n%12+12)%12,voice=n=>35+pc(n-35);
 const bass=c=>Number.isInteger(c.bassPc)?c.bassPc:c.rootPc;
 const reliable=c=>c&&(!c.uncertain||c.manual)&&!c.rootOnly&&!/unknown|none|^n$/i.test(c.quality||'');
 const basics=[
  ['pulse','Root pulse'],['short','Short roots'],['fifth','Root & fifth'],
  ['octave','Octave lift'],['eighths','Steady eighths'],['bounce','Offbeat bounce'],
  ['triad','Broken chord'],['walk','Walking bass'],['pent','Pentatonic fill'],
  ['half','Half step in'],['early','Early landing']
 ].map(([name,label])=>({id:'common/'+name,name,label,kind:'common'}));
 const store='bass-ear-my-lines-v1';
 let version=0;
 function readSteps(text){
  const steps=String(text).trim().replace(/[−–—]/g,'-').replace(/♯/g,'#').replace(/♭/g,'b').split(/[\s,]+/);
  if(!steps.length||steps.length>16||steps.some(s=>!/^([#b]?[1-8]|0|-)$/.test(s))||
    steps[0]==='-'||!steps.some(s=>/[1-8]/.test(s)))return null;
  return steps;
 }
 function personal(steps,title){
  const numbers=steps.join(' '),name=String(title||'').trim().slice(0,32);
  return {id:'mine/'+steps.join('.'),label:name?name+' · '+numbers:numbers,kind:'mine',steps,title:name};
 }
 function load(){
  try{
   const list=JSON.parse(localStorage.getItem(store));
   return list.flatMap(r=>{
    const steps=typeof r?.numbers==='string'&&readSteps(r.numbers);
    return steps?[personal(steps,r.title)]:[];
   });
  }catch{return [];}
 }
 let mine=load();
 function persist(list){
  localStorage.setItem(store,JSON.stringify(list.map(r=>({numbers:r.steps.join(' '),title:r.title}))));
  mine=list;version++;
 }
 function add(text,title){
  const steps=readSteps(text);if(!steps)return null;
  const row=personal(steps,title),old=mine.find(r=>r.id===row.id);
  if(old)return old;
  persist([...mine,row]);return row;
 }
 function remove(id){persist(mine.filter(r=>r.id!==id));}
 function find(id){return basics.find(r=>r.id===id)||mine.find(r=>r.id===id);}
 function rows(){return basics.concat(mine);}
 function groups(picker){
  const groups=[];
  for(const [label,rows] of [['Common basslines',basics],['My lines',mine]]){
   if(!rows.length)continue;
   const group=document.createElement('optgroup');group.label=label;
   for(const r of rows)group.append(new Option(r.label,r.id));
   groups.push(group);
  }
  picker.prepend(...groups);
 }
 function harmony(chord,key){
  const q=String(chord.quality||'maj').toLowerCase(),root=chord.rootPc;
  const dim=/dim|m(?:in)?7[b♭]5/.test(q),aug=/aug/.test(q);
  const minor=dim||/^(min|m(?!aj))/.test(q),sus=/sus/.test(q)||/^(5|power)$/.test(q);
  const third=sus?(/sus2/.test(q)?2:/sus/.test(q)?5:7):minor?3:4,fifth=dim?6:aug?8:7;
  const inKey=n=>!key||key.scale.includes(pc(root+n-key.tonic));
  const tones=[0,third,fifth];
  const pent=(minor?[0,3,5,7,10]:[0,2,4,7,9]).filter(n=>tones.includes(n)||inKey(n));
  return {tones,third,fifth,pent:dim||aug||sus?tones:pent,minor,inKey};
 }
 // Two pick-ups approach the next bass in its actual octave. Prefer small steps
 // and keep major and minor thirds distinct, even in a borrowed chord.
 function lead(start,end,root,offsets){
  const pitches=[];
  for(let n=35;n<=59;n++)if(offsets.includes(pc(n-root)))pitches.push(n);
  let pair,score=Infinity;
  for(const a of pitches)for(const b of pitches){
   if(a===b||b===end)continue;
   const cost=1.05*Math.abs(start-a)+Math.abs(a-b)+1.7*Math.abs(b-end)+(a===start?4:0)+
    Math.max(0,Math.abs(b-end)-3)*2+(a===end?2:0);
   if(cost<score){score=cost;pair=[a,b];}
  }
  return pair||[start,start];
 }
 // Each bar is normalised to four beats for the existing flow editor.
 function bar(row,chord,next,key,decorate=true){
  const start=voice(bass(chord)),out=[];
  function hit(beat,length,midi=start,role='root',velocity=beat?87:98){
   out.push({beat,length,midi,velocity,role});
  }
  if(!reliable(chord)){hit(0,1.7);hit(2,1.7);return out;}
  const root=voice(chord.rootPc),h=harmony(chord,key);
  const third=root+h.third,fifth=root+h.fifth;
  const target=decorate&&reliable(next)?voice(bass(next)):null;
  if(row.steps){
   const size=4/row.steps.length,normal=[0,2,4,5,7,9,11,12],adapted=[...normal];
   adapted[2]=h.third;adapted[4]=h.fifth;
   if(h.minor||/^(7|dom|9|11|13)/i.test(chord.quality||''))adapted[6]=10;
   if(!h.inKey(9)&&h.inKey(8))adapted[5]=8;
   if(!h.inKey(2)&&h.inKey(1))adapted[1]=1;
   row.steps.forEach((s,i)=>{
    if(s==='0'||s==='-')return;
    const index=Number(s.at(-1))-1;
    let pitch=s.length===2?root+normal[index]+(s[0]==='b'?-1:1):
     index===0?start:index===7?start+12:root+adapted[index];
    if(pitch<35)pitch+=12;if(pitch>59)pitch-=12;
    let slots=1;while(row.steps[i+slots]==='-')slots++;
    hit(i*size,size*(slots-.12),pitch,'line');
   });
   return out;
  }
  switch(row.name){
   case 'short':for(let i=0;i<4;i++)hit(i,.39);break;
   case 'fifth':hit(0,1.4);hit(2,.83,fifth,'fifth');hit(3,.55);break;
   case 'octave':hit(0,1.16);hit(1.5,.37,start+12,'octave');hit(2,.87);hit(3.5,.38,start+12,'octave');break;
   case 'eighths':for(let i=0;i<8;i++)hit(i/2,.42,start,'root',i%2?73:i%4?85:96);break;
   case 'bounce':hit(0,.76);hit(1.5,.34);hit(2.5,.43,fifth,'fifth');hit(3,.58);break;
   case 'triad':hit(0,1.35);hit(1.5,.43,third,'third');hit(2,.85,fifth,'fifth');hit(3,.68,third,'third');break;
   case 'walk':{
    const offsets=Array.from(H.passingTones(chord,key),p=>pc(p-root));
    const [a,b]=target==null?[fifth,third]:lead(third,target,root,offsets);
    hit(0,.9);hit(1,.9,third,'third');hit(2,.9,a,'line');hit(3,.9,b,'line');break;
   }
   default:{
    hit(0,1.67);
    if(target==null||row.name==='pulse'){hit(2,1.64);break;}
    hit(2,.81);
    if(row.name==='pent'){
     const [a,b]=lead(start,target,root,h.pent);
     hit(3,.43,a,'fill');hit(3.5,.43,b,'fill');
    }else if(row.name==='half')hit(3.5,.4,target===35||target<start?target+1:target-1,'fill');
    else if(row.name==='early')hit(3.5,.46,target,'fill');
   }
  }
  return out;
 }
 // Keep repeated beats at their original rate over half bars and other metres.
 // Only the user's own evenly spaced steps stretch to fill the whole change.
 function spanNotes(row,chord,next,key,decorate,span,barIndex=0){
  if(span<=1.05)return [{beat:0,length:span*.87,midi:voice(bass(chord)),role:'root',velocity:91}];
  if(row.pick&&reliable(chord)&&window.BassStudyPicks){
   // Keep full speed phrases on long chords. Leave a simple guide on short changes.
   if(span<3.95)return bar({name:'pulse'},chord,next,key,false).filter(n=>n.beat<span-.04).map(n=>({...n,length:Math.min(n.length,(span-n.beat)*.96)}));
   const atChange=decorate&&reliable(next);
   const phrase=window.BassStudyPicks.phrase(row.pick,chord,next,key,barIndex,atChange);
   return phrase.map(n=>({...n,beat:n.beat*span/4,length:n.length*span/4}));
  }
  const pattern=bar(row,chord,next,key,decorate);
  if(Math.abs(span-4)<.001)return pattern;
  if(row.steps&&reliable(chord))return pattern.map(n=>({...n,beat:n.beat*span/4,length:n.length*span/4}));
  const fill=pattern.filter(n=>n.role==='fill'),base=pattern.filter(n=>n.role!=='fill');
  const result=[],limit=span-(fill.length?1:0);
  for(let offset=0;offset<limit-.04;offset+=4)for(const n of base){
   const beat=offset+n.beat;
   if(beat>=limit-.04)continue;
   result.push({...n,beat,length:Math.min(n.length,(limit-beat)*.98)});
  }
  for(const n of fill)result.push({...n,beat:span-4+n.beat});
  return result;
 }
 function fit(clip,row,placement='ends'){
  const {segments,key}=H.prepare(clip),notes=[],points=clip.grid?.points;
  const grid=points?.length>1,meter=grid?clip.grid.meter||4:4;
  const beat=t=>H.beat(clip,t);
  function time(b){
   const i=Math.min(points.length-2,Math.max(0,Math.floor(b)));
   return points[i]+(b-i)*(points[i+1]-points[i]);
  }
  function push(c,t,stop,n){
   t=Math.max(clip.start,c.start,t);stop=Math.min(clip.end,c.end,stop);
   for(const rest of clip.quiet||[]){
    if(t>=rest.start&&t<rest.end)return;
    if(rest.start>t)stop=Math.min(stop,rest.start);
   }
   if(stop-t<.032)return;
   notes.push({time:t,stop,midi:n.ghost?null:n.midi,role:n.role,velocity:n.velocity,articulation:n.articulation,
    ...Number.isFinite(n.slideFrom)?{slideFrom:n.slideFrom,slideSeconds:n.slideSeconds}:{},accent:n.beat===0?1:.5,
    adapted:true,chordName:c.name,chordNumber:c.number});
  }
  // Only use fallback root windows in uncovered gaps. Never layer over chords.
  let cursor=clip.start;
  function gap(end){
   if(end<=cursor)return;
   for(const r of clip.roots||[]){
    if(!Number.isInteger(r.rootPc)||r.start>=end||r.end<=cursor)continue;
    const a=Math.max(cursor,r.start),z=Math.min(end,r.end);
    push(r,a,a+(z-a)*.84,{midi:voice(bass(r)),role:'root',velocity:84,beat:0});
    cursor=z;
   }
  }
  let barIndex=0;
  segments.forEach((c,i)=>{
   gap(c.start);cursor=c.end;
   let next=segments[i+1];
   if(!next&&Math.abs(clip.end-c.end)<.04&&Math.abs(segments[0].start-clip.start)<.04)next=segments[0];
   else if(!next||Math.abs(next.start-c.end)>.04)next=null;
   if(!grid){
    push(c,c.start,c.start+(c.end-c.start)*.9,{midi:voice(bass(c)),role:'root',velocity:92,beat:0});return;
   }
   const start=beat(c.start),end=beat(c.end);
   for(let at=start;at<end-.015;at+=meter){
    const span=Math.min(meter,end-at),last=at+meter>=end-.015;
    const target=last?next:c;
    const decorate=placement==='bar'||(placement!=='off'&&last&&target&&target.signature!==c.signature);
    for(const n of spanNotes(row,c,target,key,decorate,span,barIndex++)){
     const pos=at+n.beat;
     push(c,time(pos),time(pos+n.length),n);
    }
   }
  });
  gap(clip.end);
  return notes;
 }
 return {get version(){return version;},find,rows,groups,add,remove,readSteps,bar,spanNotes,fit,voice};
})();
