'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
global.window=global;
const storage=new Map();
global.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
const use=file=>require(path.join(root,'ear-source',file+'.js'));
for(const file of ['fills-rc264','rehearsal-harmony-rc354','common-lines-rc444'])use(file);
const H=BassRehearsalHarmony,L=BassCommonLines,F=BassFillCore;
const pc=n=>(n%12+12)%12;
const count=L.rows().length;
assert.equal(count,11);
let checks=0;
function checkNotes(ns,dur){
 assert.ok(ns.length);
 let last=0;
 for(const n of ns){
  assert.ok(Number.isInteger(n.midi)&&n.midi>=35&&n.midi<=59);
  assert.ok(n.beat>=last-1e-7&&n.length>0&&n.beat+n.length<=dur+1e-7);
  assert.ok(n.velocity<=127&&n.velocity>0);
  last=n.beat+n.length;
 }
}
for(let tonic=0;tonic<12;tonic++)for(const mode of ['major','minor']){
 const scale=F.scales[mode],key={tonic,scale};
 const chords=scale.map((r,i)=>({rootPc:pc(tonic+r),quality:pc(scale[(i+4)%7]-r)===6?'dim':pc(scale[(i+2)%7]-r)===3?'min':'maj'}));
 for(const chord of chords)for(const next of chords)for(const row of L.rows()){
  const ns=L.bar(row,chord,next,key);
  checkNotes(ns,4);
  assert.equal(ns[0].beat,0);assert.equal(pc(ns[0].midi),chord.rootPc);
  if(row.name!=='half')for(const n of ns)assert.ok(scale.includes(pc(n.midi-tonic)),JSON.stringify({chord,next,mode,tonic,n,row}));
  if(row.name==='half')assert.equal(Math.abs(ns.at(-1).midi-L.voice(next.rootPc)),1);
  if(row.name==='pent'){
   const offsets=chord.quality==='dim'?[0,3,6]:chord.quality==='min'?[0,3,5,7,10]:[0,2,4,7,9];
   for(const n of ns)assert.ok(offsets.includes(pc(n.midi-chord.rootPc)));
  }
  checks++;
 }
}
const pent=L.find('common/pent');
for(const span of [2,3,4,6]){
 const hits=L.spanNotes(L.find('common/eighths'),{rootPc:4},{rootPc:9},null,true,span);
 assert.deepEqual(hits.map(n=>n.beat),Array.from({length:span*2},(_,i)=>i*.5));
 assert.deepEqual(L.spanNotes(pent,{rootPc:4},{rootPc:9},null,true,span).slice(-2).map(n=>n.beat),[span-1,span-.5]);
}
for(const [r,q,next,expected] of [[4,'maj',9,[40,40,42,44,45]],[1,'min',4,[37,37,35,37,40]],[9,'maj',11,[45,45,42,37,35]],[11,'maj',4,[35,35,37,39,40]]]){
 const ns=L.bar(pent,{rootPc:r,quality:q},{rootPc:next},{tonic:4,scale:F.scales.major});
 assert.deepEqual([...ns.map(n=>n.midi),L.voice(next)],expected);
}
const c={rootPc:4,quality:'maj',bassPc:8},next={rootPc:9,quality:'maj'};
for(const row of L.rows()){
 assert.equal(pc(L.bar(row,c,next)[0].midi),8);
 for(const prop of ['uncertain','rootOnly'])assert.ok(L.bar(row,{...c,[prop]:true},next).every(n=>pc(n.midi)===8));
 for(const quality of ['sus2','sus4','min7b5','dim','aug','5']){
  const chord={rootPc:4,quality};
  const ns=L.bar(row,chord,next);
  if(quality.startsWith('sus'))assert.ok(!ns.some(n=>[3,4].includes(pc(n.midi-4))&&n.role!=='fill'));
  checkNotes(ns,4);
 }
}
for(const s of ['','9','<br>', '0 0 -','- 1','1 15','1 '.repeat(17)])assert.equal(L.add(s,''),null);
const mine=L.add('1 5 8 5','Study');
assert.equal(mine.id,L.add('1, 5 8 5','Another').id);
assert.equal(L.rows().length,count+1);
assert.deepEqual(L.bar(mine,{rootPc:4},next).map(n=>n.midi),[40,47,52,47]);
const ties=L.add('1 − 0 3','Test');
const held=L.bar(ties,{rootPc:4,quality:'min'},next);
assert.deepEqual(held.map(n=>[n.beat,n.midi]),[[0,40],[3,43]]);
assert.ok(held[0].length>1.8&&held[0].length<2);
const clip={start:12,end:20,keyRoot:4,keyMode:'major',grid:{points:[12,12.4,13,13.5,14,14.6,15,15.4,16,16.5,17,17.6,18,18.4,19,19.6,20],meter:4},
 chords:[{...c,start:12,end:16},{...next,start:16,end:18},{rootPc:11,quality:'maj',start:18,end:20}]};
assert.ok(H.chordLabel(H.prepare(clip).segments[0]).includes('/'));
const notes=L.fit(clip,pent);
assert.deepEqual(notes.filter(n=>n.role==='fill').map(n=>+n.time.toFixed(3)),[15.4,15.7,17.6,17.8,19.6,19.8]);
assert.equal(L.fit(clip,pent,'bar').filter(n=>n.role==='fill').length,8);
assert.equal(L.fit(clip,pent,'off').filter(n=>n.role==='fill').length,0);
assert.equal(notes.find(n=>n.time===16).midi,45);
assert.equal(notes.find(n=>n.time===12).midi,44);
assert.deepEqual(L.fit({...clip,chords:[],roots:[]},pent),[]);
assert.equal(L.fit({...clip,grid:null},pent).length,3);
const gaps={...clip,chords:clip.chords.slice(1),roots:[{rootPc:4,start:13,end:17}]};
const filled=L.fit(gaps,pent);
assert.equal(filled[0].time,13);assert.ok(filled[0].stop<=16);
for(const meter of [2,3,4,6])for(const row of L.rows()){
 const notes=L.fit({...clip,grid:{...clip.grid,meter},quiet:[{start:13.2,end:14.7}]},row);
 assert.ok(notes.length);let last=clip.start;
 for(const n of notes){
  assert.ok(n.time>=last-1e-7&&n.stop>n.time&&n.stop<=clip.end);
  assert.ok(n.stop<=13.2||n.time>=14.7);
  last=n.stop;
 }
}
L.remove(ties.id);assert.equal(L.find(ties.id),undefined);
assert.ok(L.find(mine.id));
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
for(const asset of ['common-lines-rc444.js','custom-flow-rc388.js?v=rc444','rehearsal.js?v=rc444','trainer-rc267.css?v=rc444','rehearsal-harmony-rc354.js?v=rc444'])assert.ok(html.includes('./ear-source/'+asset)&&sw.includes('./ear-source/'+asset));
console.log('PASS '+checks+' chord and pattern combinations, four examples in E, slash bass, altered chords, user lines, held notes, rests, gaps, placement, beat grids and cache entries');
