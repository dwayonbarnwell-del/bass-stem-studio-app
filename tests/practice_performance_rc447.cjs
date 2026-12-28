'use strict';
// Run with node tests/practice_performance_rc447.cjs. No songs, accounts or network required.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const html=read('index.html'),sw=read('sw.js');
function part(a,b){
 const i=html.indexOf(a),j=html.indexOf(b,i+a.length);
 assert.ok(i>=0&&j>i,a);return html.slice(i,j);
}
for(const [,attributes,code] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)){
 if(!code.trim()||attributes.includes('application/'))continue;
 new vm.Script(code,{filename:attributes.trim()||'index.html'});
}
for(const p of ['chord-source/recovery.js?v=rc449','chord-source/live-panel-rc446.js?v=rc448','fretflow-source/controls.js?v=rc447','ai-source/studio-samples-rc447.js']){
 assert.ok(sw.includes(p)&&html.includes(p));new vm.Script(read(p.split('?')[0]));
}
assert.ok(!html.includes('window.BassPianoSamples=')&&!html.includes('src="./ai-assets-rc201.js"'));
assert.ok(sw.includes('ai-assets-rc201.js'));
const e={window:null,buffer:{duration:60},notes:[],audioKeyReady:false,audioKeyBuffer:null,audioKeySections:[],
 keyCorrections:[],detectedBaseScale:null,detectedChordChanges:[],transposeSemitones:0,noteDisplayMode:'numbers',
 numberingConvention:'key',practiceDisplayMidi:m=>m+e.transposeSemitones,midiName:String,
 loopEnabled:false,timeframeLoopMode:false,multiSectionMode:false,loopEnd:null};
e.window=e;vm.createContext(e);
vm.runInContext([
 part('window.BassPlaybackTiming=', '</script>'),read('chord-source/key-detection.js'),
 part('  function parseSongScaleContext(','  let practiceLayoutReadyState='),
 part('  const SCALE_ROOTS=','  async function analyseAudioKeySections('),
 part('  let keyPlanCache=', '  function updateSectionKey('),
 part('  function songViewScaleAt(', '  function songViewWhole('),
 part('  function scaleDegreeLabel(', '  function refreshNoteNumberToggle('),
 part('  const CHORD_QUALITY_LABELS=', '  function chordPreviewGroups('),
 part('  function exportKeyName(', '  function exportBassAnalysisCSV(')
].join('\n'),e);
assert.equal(e.parseSongScaleContext('F Mixolydian').mode,'mixolydian');
assert.equal(e.parseSongScaleContext('G Lyd').mode,'lydian');
assert.equal(e.scaleDegreeLabel(10,e.parseSongScaleContext('C Mix')), '7');
const intervals=Array.from({length:1200},(_,id)=>({id,start:(id*17%1300)/10,end:(id*17%1300)/10+.2+(id%19)/4}));
intervals.push({id:1200,start:0,end:152});
const idx=e.BassPlaybackTiming.index(intervals);
for(let tick=0;tick<1600;tick+=3){
 const a=tick/10,b=a+2.4;
 const expected=intervals.filter(r=>r.start<b&&r.end>a).sort((x,y)=>x.start-y.start);
 const seen=[];idx.visit(a,b,(r,id)=>{assert.equal(intervals[id],r);seen.push(r);});
 assert.deepEqual(seen,expected);
 assert.equal(idx.at(a),expected.filter(c=>c.start<=a).at(-1)||null);
 assert.equal(idx.next(a,b),expected.find(c=>c.start>a)||null);
}
const chord=(rootPc,start,end,extra={})=>({start,end,rootPc,quality:'maj',confidence:.92,evidenceVersion:'chord-timeline-v4',...extra});
e.detectedChordChanges=[chord(7,0,1),chord(7,1,2),chord(0,2,4),chord(2,4,8,{uncertain:true,bassPc:6}),chord(7,9,12,{confidence:.2})];
e.keyCorrections=[{start:0,end:60,scaleText:'G Maj'},{start:4,end:12,scaleText:'D Maj'}];
const rows=e.practiceChart().rows;
assert.equal(e.practiceChart().rows,rows);assert.equal(rows.length,4);
assert.equal(rows[0].label,'1');assert.equal(rows[3].label,'1/3?');
assert.equal(e.practiceCue(0),'Now G (1)   ·   Next C (4)');
assert.equal(e.practiceCue(3),'Now C (4)   ·   Next D/F#? (1/3)');
assert.equal(e.practiceCue(8),'');
assert.equal(e.mainChordForRange(.2,2.2).rootPc,7);assert.equal(e.mainChordForRange(1,3),null);
e.loopEnabled=true;e.loopEnd=2;assert.equal(e.practiceCue(.5),'Now G (1)');
e.loopEnabled=false;e.transposeSemitones=2;
assert.notEqual(e.practiceChart().rows,rows);assert.equal(e.practiceCue(.5),'Now A (1)   ·   Next D (4)');
assert.equal(e.exportKeyName(e.keyAtTime(4).key),'E Maj');
assert.equal(e.displayNoteLabel(38,'',e.songViewScaleAt(3)),'5');
assert.equal(e.displayNoteLabel(38,'',e.songViewScaleAt(4)),'1');
e.keyCorrections.push({start:4,end:8,scaleText:'D Min'});e.numberingConvention='relative-major';
assert.equal(e.displayNoteLabel(38,'',e.songViewScaleAt(4)),'6');
e.keyCorrections=[];e.transposeSemitones=0;e.detectedChordChanges=[chord(7,0,2)];
assert.equal(e.practiceCue(1),'Now G');assert.equal(e.practiceCue(2),'');
console.log('PASS chart index, chord changes, slash bass, uncertain evidence, loops, transposition, section and relative numbering');
async function verify(){
 const api=require('../chord-source/recovery.js');
 const sampleRate=22050,duration=8,samples=new Float32Array(sampleRate*duration);
 const audio={duration,sampleRate,length:samples.length,numberOfChannels:1,getChannelData:()=>samples};
 assert.equal((await api.scan(audio)).added.length,0);
 await assert.rejects(api.scan(audio,{stillCurrent:()=>false}),/Song changed/);
 const sine=(i,hz)=>Math.sin(i*hz*2*Math.PI/sampleRate);
 for(let i=0;i<samples.length;i++)for(let h=1;h<=8;h++)samples[i]+=.14*sine(i,61.735*h)/h;
 assert.equal((await api.scan(audio)).added.length,0);
 for(let i=0;i<samples.length;i++)samples[i]=.008*(sine(i,261.626)+sine(i,329.628)+sine(i,391.995));
 const saved={start:2,end:5,rootPc:5,quality:'min',manual:true};
 const result=await api.scan(audio,{existing:[saved]});
 assert.equal(result.old[0],saved);assert.ok(result.added.length>=2);
 assert.ok(result.added.every(x=>x.rootPc===0&&x.quality==='maj'&&(x.end<=2||x.start>=5)));
 const scripts=[],env={window:{},document:{createElement:()=>({remove(){}}),head:{append:s=>scripts.push(s)}}};
 vm.runInNewContext(part('window.BassLoadAsset=', '</script>'),env);
 const load=env.window.BassLoadAsset,first=load('bank');
 assert.equal(load('bank'),first);scripts[0].onerror();await assert.rejects(first);
 const retry=load('bank');scripts[1].onload();await retry;assert.equal(load('bank'),retry);
 console.log('PASS silence, cancellation, bass harmonics, quiet chord, protected manual edits, shared loading and retry');
}
verify().catch(err=>{console.error(err);process.exitCode=1;});
// Automatic gap filling honours deleted intervals and drops work from a previous song.
async function verifyManual(){
 const chords=require('../chord-source/recovery.js');
 const env={window:{BassChordRecovery:{...chords,init:opts=>env.opts=opts}},buffer:{duration:20},
  detectedChordChanges:[],manualCorrections:[{kind:'chord',original:{start:2,end:5},value:null}],
  songSession:4,aiBusy:false,songImportBusy:false,projectSaveBusy:false,structureBusy:false,
  rememberAnalysis(){env.undo=(env.undo||0)+1;},refreshEditedAnalysis(){},persistAnalysisRecovery:async()=>{}};
 vm.runInNewContext(part('  window.BassChordRecovery?.init({','  let analysisStartPending='),env);
 const proposed={added:[chord(0,0,8)]};
 assert.equal(await env.opts.apply(3,proposed),0);
 assert.equal(await env.opts.apply(4,{added:[chord(0,2,5)]}),0);
 assert.equal(env.undo,undefined);
 assert.equal(await env.opts.apply(4,proposed),2);assert.equal(env.undo,1);
 const [a,b]=env.detectedChordChanges;assert.equal(a.end,2);assert.equal(b.start,5);assert.equal(b.end,8);
 console.log('PASS deliberate deletion, undo history and stale song protection');
}
verifyManual().catch(err=>{console.error(err);process.exitCode=1;});
