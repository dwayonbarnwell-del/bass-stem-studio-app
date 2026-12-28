'use strict';
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const html=read('index.html'),cache=read('sw.js'),storage=new Map();
global.window=global;
global.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
for(const [,name] of html.matchAll(/<script src="\.\/ear-source\/([\w.-]+\.js)/g)){
 if(/ear-audio-|audio-dsp|trainer-rc|study-ui-|rehearsal\.js|custom-flow-|phrase-view|core-rc261/.test(name))continue;
 vm.runInThisContext(read('ear-source/'+name),{filename:name});
}
for(const asset of ['study-picks-rc445.js',...['study-ui-rc267.js','custom-flow-rc388.js','trainer-rc267.css','rehearsal-ideas-rc352.js','rehearsal.js','common-lines-rc444.js','practice-loop-rc292.js'].map(s=>s+'?v=rc445')]){
 assert.ok(html.includes('./ear-source/'+asset)&&cache.includes('./ear-source/'+asset),asset);
}
const A=BassStudyPicks,P=BassPracticeCore,F=BassFillCore,Q=BassCuratedStudies,G=BassStudyGroups,D=BassPracticeCatalogue;
const H=BassAccompaniment,N=BassStudyDisplay,U=BassUploadedCore,L=BassCommonLines;
assert.equal(A.specs.length,140);
assert.equal(new Set(A.specs.map(s=>s.style)).size,20);
assert.equal(new Set(A.specs.map(s=>s.id)).size,A.specs.length);
let checked=0,assessed=0,menus=0;
for(const pick of A.specs){
 const line=pick.kind==='basslines';
 assert.equal(A.spec(pick.kind,pick.index),pick);
 for(let key=0;key<12;key++)for(let from=1;from<=(line?1:7);from++)for(let to=1;to<=(line?2:7);to++)if(from!==to){
  const p=P.make(pick.kind,{idea:pick.index,from,to,key,bpm:112});
  const degrees=pick.degrees||[from,to];
  const bars=N.segments(p);
  assert.equal(p.beats,degrees.length*4);
  assert.equal(bars.length,degrees.length);
  assert.ok(p.seriesDrum);
  let lastEnd=0,prev;
  for(const n of p.bass){
   assert.ok(n.beat>=lastEnd-1e-6&&n.length>0&&n.beat+n.length<=p.beats);
   assert.ok(n.velocity>0&&n.velocity<=127);
   lastEnd=n.beat+n.length;
   if(n.ghost){assert.equal(n.role,'muted');continue;}
   assert.ok(Number.isInteger(n.midi)&&n.midi>=35&&n.midi<=59);
   if(prev){
    const max=n.beat-prev.beat<.36?7:12;
    assert.ok(Math.abs(n.midi-prev.midi)<=max,pick.id);
   }
   prev=n;
  }
  bars.forEach((bar,i)=>{
   const root=(key+F.scales.major[degrees[i]-1])%12;
   assert.equal(bar.rootPc,root);
   assert.equal(p.bass.find(n=>n.beat===bar.beat&&!n.ghost)?.midi%12,root);
  });
  checked++;
 }
}
assert.equal(checked,41040);
// Exercise the complete visible catalogue, including recordings with no chord track.
const artist={'World Methods':'world-method','Bass Lady':'bass-lady',Bassmatics:'bassmatics'};
for(const [kind,items] of Object.entries({basslines:P.lines,runs:P.runs,fills:F.styles})){
 const line=kind==='basslines',groups=new Map();
 function add(g,value){
  if(g==='african-praise')g='praise';
  if(!groups.has(g))groups.set(g,[]);
  groups.get(g).push(value);
 }
 items.forEach((s,i)=>{
  if(line){
   if(D.visible(kind,s.id))P.phrases(s.degrees).forEach((_,part)=>{
    if(D.visible(kind,s.id+'/'+part))add(H.category(s),String(i)+(part?'/'+part:''));
   });
  }else if(G.visible(kind,i))add(artist[Q.get(kind,i)?.recordedStudy?.family]||G.groupOf(kind,i),String(i));
 });
 if(line)for(const clip of U.items.filter(c=>D.visible('uploaded',c.id))){
  for(const [i] of (BassRecordedPhrases[clip.id]||[]).entries()){
   if(!D.visible('uploaded',clip.id+'/'+i))continue;
   add(H.recordingGroup(clip),'clip:'+clip.id+(i?'/'+i:''));
   if(clip.sections)break;
  }
 }
 for(const [genre,values] of groups){
  for(let from=1;from<=(line?1:7);from++)for(let to=1;to<=(line?2:7);to++)if(from!==to){
   const rows=values.filter(v=>line||G.supports(kind,+v,from,to)).map((value,order)=>{
    const f=A.assess(kind,value,from,to,0,112);
    assert.ok(Number.isFinite(f.score)&&f.score>-190,kind+' '+value);
    return {...f,order,value};
   });
   if(!rows.length)continue;
   const top=A.choose(rows,5,line);
   assert.ok(top.length>0&&top.length<=5,[genre,kind,from,to].join('/'));
   assert.equal(top.length,new Set(top.map(r=>r.value)).size);
   if(!line&&genre==='rnb'&&kind==='fills'&&from===1&&to===4){
    assert.equal(top[0].pick.move,'slide');
    assert.ok(top.some(r=>!r.pick));
   }
   assessed+=rows.length;menus++;
  }
 }
}
const slide=A.specs.find(r=>r.style==='rnb'&&r.move==='slide');
const demo=P.make('fills',{idea:slide.index,from:1,to:4,key:0,bpm:112});
assert.ok(demo.bass.some(n=>n.ghost));
assert.equal(demo.bass.at(-2).midi,40);
assert.ok(demo.bass.at(-2).slideFrom<40);
assert.equal(demo.bass.at(-1).midi,41);
const clip={start:0,end:4,keyRoot:0,keyMode:'major',grid:{points:Array.from({length:9},(_,i)=>i/2),meter:4,bpm:120},
 chords:[{start:0,end:2,rootPc:0,quality:'maj'},{start:2,end:4,rootPc:5,quality:'maj'}]};
const rows=A.rehearsal('rnb',clip);
const row=rows.find(r=>r.id===slide.id),notes=L.fit(clip,row);
assert.ok(notes.some(n=>n.midi===null)&&notes.some(n=>Number.isFinite(n.slideFrom)));
assert.equal(notes.find(n=>n.time===2).midi,41);
assert.ok(L.fit(clip,row,'off').every(n=>n.role!=='fill'&&n.midi!=null));
assert.ok(L.fit({...clip,quiet:[{start:1,end:2}]},row).every(n=>n.stop<=1||n.time>=2));
assert.equal(L.fit({...clip,chords:clip.chords.map(c=>({...c,bassPc:4}))},row)[0].midi,40);
assert.ok(!A.rehearsal('rnb',{...clip,chords:clip.chords.map(c=>({...c,uncertain:true}))}).length);
assert.ok(!A.rehearsal('rnb',{...clip,grid:{...clip.grid,meter:2}}).length);
assert.ok(!A.rehearsal('rnb',{...clip,grid:null}).length);
assert.ok(!A.rehearsal('rnb',{...clip,quiet:[{start:0,end:4}]}).length);
assert.ok(L.fit({...clip,grid:null},row).every(n=>n.role==='root'));
console.log('PASS '+checked+' complete studies across 12 keys, '+assessed+' ranked choices across '+menus+' menus, rehearsal timing, muted notes, slides and cache');
