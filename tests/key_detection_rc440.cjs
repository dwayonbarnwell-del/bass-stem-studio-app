'use strict';
// Non-audio fixtures. Rotation checks cover every tonic without embedding a song or artist rule.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const html=read('index.html'),sw=read('sw.js'),code=read('chord-source/key-detection.js');
const part=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
const env={window:null};env.window=env;vm.createContext(env);
vm.runInContext(code+'\n'+part('  function parseSongScaleContext(','  let practiceLayoutReadyState=')+
 part('  const SCALE_ROOTS=','  async function analyseAudioKeySections('),env);
const {resolve}=env.BassKeyDetection;
const key=(rootPc,mode='major')=>({rootPc,mode});
const rot=(bins,by)=>bins.map((_,i)=>bins[(i+12-by)%12]);
const bins={major:[26,0,9,0,14,12,0,21,0,11,0,7],minor:[27,0,8,15,0,11,0,20,9,0,10,0]};
const block=(root,mode='major',start=0,label=root)=>({start,end:start+30,frames:30,score:.82,
 scale:env.scaleTextFor(label,mode),chroma:rot(bins[mode],root).map(x=>x/100)});
const analyse=options=>resolve({duration:30,prior:null,parse:env.parseSongScaleContext,scoreAudioKey:env.scoreAudioKey,...options});
function check(k,r,mode='major'){assert.equal(k?.rootPc,r,JSON.stringify(k));assert.equal(k?.mode,mode);}
function observation(rootPc,quality,start,end,confidence=.9){return {rootPc,quality,start,end,confidence};}
// Aggregated observations have overlapping intervals. They are not a playable sequence.
function evidence(root,mode='major',offset=0){
 const rows=mode==='major'?[[0,'maj',6],[5,'maj',4],[7,'maj',5],[9,'min',2]]:
   [[0,'min',6],[5,'min',4],[7,'7',4],[8,'maj',3]];
 return rows.map(([degree,q,span])=>observation((root+degree)%12,q,offset,offset+span));
}
for(let r=0;r<12;r++)for(const mode of ['major','minor']){
 const prior=key((r+7)%12,mode);
 check(analyse({prior,sections:[block(r,mode)]}).song,r,mode);
 check(analyse({prior,chords:evidence(r,mode)}).song,r,mode);
 check(analyse({prior,sections:[block(r,mode)],chords:evidence(r,mode)}).song,r,mode);
}
const G=key(7),D=key(2);
const stored=[{start:0,end:30,scale:'D Maj',score:.91}];
const old=analyse({prior:D,sections:stored,chords:evidence(7)});
check(old.song,7);assert.equal(old.local[0],null);
const held=[observation(2,'maj',0,27),observation(0,'sus2',27,28,.3)];
check(analyse({prior:G,chords:held,sections:stored}).song,7);
check(analyse({prior:D,chords:evidence(7).map(c=>({...c,uncertain:true}))}).song,2);
check(analyse({prior:D,chords:evidence(2).concat(observation(0,'maj',14,14.2))}).song,2);
check(analyse({prior:key(2,'dorian'),chords:evidence(7)}).song,2,'dorian');
assert.equal(analyse({sections:[{...block(7),scale:'',chroma:Array(12).fill(0)}]}).song,null);
const sections=[block(7),block(7,'major',30),block(7,'major',60,2),block(2,'major',90),block(2,'major',120)];
const chords=sections.flatMap((s,i)=>evidence(i<3?7:2,'major',s.start));
const mixed=analyse({duration:150,prior:G,sections,chords});
check(mixed.song,7);assert.equal(mixed.local[2],null);check(mixed.local[3],2);check(mixed.local[4],2);
assert.equal(analyse({prior:G,chords:[],sections:[{start:0,end:30,scale:'',score:0}]}).local[0],null);
Object.assign(env,{buffer:{duration:30},notes:[],detectedChordChanges:evidence(7),detectedBaseScale:D,
 audioKeySections:stored,audioKeyReady:true,keyCorrections:[],transposeSemitones:0,numberingConvention:'key'});
env.audioKeyBuffer=env.buffer;
vm.runInContext(part('  function savedSongScaleContext(','  function updateSectionKey(')+
 part('  function songViewScaleAt(t){','  function songViewWhole('),env);
check(env.originalSongKey(),7);check(env.songViewScaleAt(15),7);
env.keyCorrections=[{start:0,end:30,scaleText:'A Min'}];check(env.originalSongKey(),9,'minor');
env.keyCorrections.push({start:3,end:8,scaleText:'C Maj'});
check(env.songViewScaleAt(4),0);check(env.songViewScaleAt(8),9,'minor');check(env.songViewScaleAt(30),9,'minor');
env.transposeSemitones=2;check(env.songViewScaleAt(4),2);check(env.songViewScaleAt(12),11,'minor');
assert.equal(env.transposeSemitones,2);check(env.originalSongKey(),9,'minor');
check(env.savedSongScaleContext({baseScale:G,keyPrior:'D Maj',keyDetectionVersion:1}),2);
check(env.savedSongScaleContext({baseScale:G}),7);
assert.ok(html.includes('key-detection.js?v=rc440')&&sw.includes('key-detection.js?v=rc440'));
assert.ok(!/matt redman|10000 reasons|10,000 reasons/i.test(code));
console.log('PASS all 24 keys for three evidence sources, D/G conflicts in both directions, weak evidence, modulation, saved keys, corrections and transposition');
// Close relative-key estimates must not leave a much weaker prior in place.
const close=evidence(7).map((chord,i)=>({...chord,end:[5,3,5,4][i]}));
check(analyse({prior:D,chords:close}).song,7);
const weak=close.map(c=>({...c,confidence:.1,uncertain:true}));
check(analyse({prior:D,chords:weak}).song,2);
const sample=block(7);
const actualPrior=env.parseSongScaleContext('D Maj');
const saved=JSON.stringify({baseScale:actualPrior,keySections:stored,ready:true});
const nodes={};
function element(id){
 return nodes[id]??={value:'',children:[],hidden:false,open:false,add(o){this.children.push(o);},
    appendChild(o){this.add(o);},showModal(){this.open=true;},close(){this.open=false;},
    addEventListener(type,f){this[type]=f;},classList:{toggle(){}}};
}
let saves=0,transposes=0;
Object.assign(env,{document:{createElement:t=>element(t+Object.keys(nodes).length)},$:element,
 Option:class {constructor(text,value){this.text=text;this.value=value;}},scaleSelect:element('scaleSelect'),
 currentScaleContext:null,detectedScaleContext:null,songScale:element('songScale'),songScaleWrap:element('wrap'),
 keyCorrections:[],transposeSemitones:0,refreshNoteNumberToggle(){},songImportBusy:false,songSession:1,
 remembered:[],rememberAnalysis(){},toolsMessage(){},queueMelodyProjectSave(full){assert.equal(full,true);saves++;},
 persistAnalysisRecovery(){},refreshEditedAnalysis(){env.updateSectionKey(0);},applySelectedScaleRoot(){transposes++;},
 rebuildSimpleTimeline:{},copyAnalysis:a=>JSON.parse(JSON.stringify(a)),audioKeyRun:0});
vm.runInContext(part('  function correctSongKey(','  function splitAroundRange(')+
 part('  function keyCorrectionRange(','  function setAnalysisEditMode(')+
 part('  function restoreKeyEvidence(','  function ensureSongKeyAnalysis(')+
 part('  function updateSectionKey(','  function applySelectedScaleRoot(')+
 part('  const correctionDialog=',"  bassPracticeToggle?.addEventListener('click'"),env);
env.restoreKeyEvidence(JSON.parse(saved).keySections,true);
assert.equal(env.audioKeyReady,false);assert.equal(env.audioKeyBuffer,null);
env.restoreKeyEvidence([sample],true);
assert.equal(env.audioKeyReady,true);assert.equal(env.audioKeyBuffer,env.buffer);
env.detectedChordChanges=[];env.audioKeySections=[];env.detectedBaseScale=actualPrior;
env.updateSectionKey(0);assert.equal(env.songScale.textContent,'D Maj');
function open(){env.scaleSelect.value='correct';env.scaleSelect.change();assert.equal(nodes.correctKeyDialog.open,true);}
open();nodes.cancelKeyCorrection.onclick();assert.equal(saves,0);assert.equal(env.scaleSelect.value,'2');
open();nodes.originalKeyRoot.value='7';nodes.originalKeyMode.value='major';
nodes.correctKeyForm.onsubmit({preventDefault(){}});
assert.equal(env.songScale.textContent,'G Maj');assert.equal(env.transposeSemitones,0);
assert.equal(transposes,0);assert.equal(saves,1);assert.equal(env.keyCorrections.length,1);
const restored=JSON.parse(JSON.stringify(env.keyCorrections));
env.keyCorrections=restored;check(env.songViewScaleAt(29),7);
open();assert.equal(nodes.automaticKey.hidden,false);nodes.automaticKey.onclick();
assert.equal(env.songScale.textContent,'D Maj');assert.equal(saves,2);
env.scaleSelect.value='7';env.scaleSelect.change();assert.equal(transposes,1);
open();env.songSession++;nodes.correctKeyForm.onsubmit({preventDefault(){}});assert.equal(saves,2);
console.log('PASS key correction without pitch change, reset, project reload, old evidence refresh and stale dialog protection');
