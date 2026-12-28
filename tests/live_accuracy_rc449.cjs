'use strict';
// Synthetic diagnostic inputs only. No music or microphone required.
const assert=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm'),fs=require('node:fs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const html=read('index.html'),sw=read('sw.js'),recovery=read('chord-source/recovery.js');
for(const file of ['live-listener-rc446.js','recovery.js','key-detection.js']){
 const url='./chord-source/'+file+'?v=rc449';
 assert(html.includes(url)&&sw.includes(url));
}
assert(recovery.includes('live-listener-rc446.js?v=rc449'));
require('../chord-source/live-listener-rc446.js');
require('../chord-source/key-detection.js');
const {pitch,create}=BassLiveListener;
for(const rate of [22050,44100,48000]){
 const length=rate===22050?8192:16384;
 const phase=2*Math.PI/rate;
 for(const [mode,notes] of [
  ['bass',[23,25,29,33,36,41,52,57]],['solo',[48,57,67,72,76,78]],
  ['keys',[40,59,72,77,81,83,85,86,88,89]]
 ]){
  const scratch={};
  for(const midi of notes)for(const cents of [-21,19]){
   const fq=440*2**((midi-69+cents/100)/12);
   const x=new Float32Array(length);
   for(let j=0;j<x.length;j++){
    const a=j*fq*phase;
    x[j]=.012*Math.sin(a)+.071*Math.sin(2*a)+.045*Math.sin(3*a)+.024*Math.sin(4*a);
   }
   const result=pitch(x,rate,mode,scratch);
   assert.equal(result?.midi,midi,mode+' '+midi+' at '+rate);
  }
 }
 // Strong preceding bass in the longer spectrum must not mask a new clean attack.
 const detector=create('bass'),wave=new Float32Array(length),db=new Float32Array(length/2).fill(-146);
 for(const m of [36,48,55]){
  const bin=440*2**((m-69)/12)*length/rate;
  for(let j=Math.floor(bin)-2;j<=Math.ceil(bin)+2;j++)db[j]=Math.max(db[j],-25-4*(j-bin)**2);
 }
 let time=0;
 for(const m of [36,45,31,43]){
  const freq=440*2**((m-69)/12);
  let result;
  for(let j=0;j<4;j++){
   const hop=Math.round(.05*rate);
   wave.copyWithin(0,hop);
   for(let k=length-hop;k<length;k++)wave[k]=.12*Math.sin(freq*phase*(j*hop+k-length+hop));
   result=detector.process(wave,db,rate,length,time+=.05);
  }
  assert.equal(result.bass,m);
 }
}
console.log('PASS low bass, rapid transitions and upper voice and keyboard harmonics at three sample rates');

// Ambiguous relative major and minor pitch distributions. A final cadence
// may fill an empty key, never replace a prior decision on weak evidence.
for(let r=0;r<12;r++)for(const minor of [false,true]){
 const mode=minor?'minor':'major',other=minor?'major':'minor',rel=(r+(minor?3:9))%12;
 const section={start:0,end:7,frames:7,scale:'',chroma:new Array(12).fill(0)};
 for(const d of minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11])section.chroma[(r+d)%12]=1/7;
 const scoreAudioKey=()=>[{rootPc:r,mode,score:.83},{rootPc:rel,mode:other,score:.84}];
 const notes=[[minor?3:9,minor?'maj':'min'],[5,minor?'min':'maj'],[7,'7'],[0,minor?'min':'maj']];
 const chords=notes.map(([d,quality],i)=>({rootPc:(r+d)%12,start:i*1.75,end:i*1.75+1.75,quality,confidence:.86,uncertain:true}));
 function test(rows,prior=null){return BassKeyDetection.resolve({duration:7,chords:rows,sections:[section],scoreAudioKey,prior}).song;}
 const k=test(chords);assert.equal(k?.mode,mode);assert.equal(k.rootPc,r);
 const prior={rootPc:rel,mode:other};
 assert.equal(test(chords,prior),prior);
 assert.equal(test(chords.slice(0,-1)),null);
 assert.equal(test(chords.map(c=>({...c,confidence:.37}))),null);
 assert.equal(test(chords.map(c=>({...c,rootPc:r}))),null);
}
console.log('PASS short cadences across all keys, ambiguous fragments and preserved key choices');

// Keep allocation and cancellation deterministic without a browser timer.
(async()=>{
 const workers=[],timers=new Map();
 class FakeWorker {
  constructor(){workers.push(this);}
  terminate(){this.ended=true;}
  postMessage(data){
   queueMicrotask(()=>{
    if(!this.ended)this.onmessage({data:data.to<data.duration?{at:data.to}:{result:{pieces:[]}}});
   });
  }
 }
 const env={window:{},document:{currentScript:{src:'recovery.js'}},Worker:FakeWorker,
  setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout(fn){timers.delete(fn);}};
 vm.runInNewContext(recovery,env);
 const {scan}=env.window.BassChordRecovery;
 const samples=new Float32Array(11025*10);
 const audio={sampleRate:11025,length:samples.length,duration:10,numberOfChannels:1,getChannelData:()=>samples};
 await scan(audio);await scan(audio);assert.equal(workers.length,1);
 await Promise.all([scan(audio),scan(audio)]);
 assert.equal(workers.length,2);assert.equal(workers.filter(w=>w.ended).length,1);
 let active=true;
 await assert.rejects(scan(audio,{stillCurrent:()=>active,progress(){active=false;}}),/Song changed/);
 assert(workers.every(w=>w.ended));assert.equal(timers.size,0);
 await scan(audio);assert.equal(workers.length,3);assert.equal(timers.size,1);
 const [[expire,delay]]=timers.entries();assert.equal(delay,45000);expire();
 assert(workers.every(w=>w.ended));assert.equal(timers.size,0);
 console.log('PASS worker reuse, concurrent scans, cancellation and idle expiry');
})().catch(e=>{console.error(e);process.exitCode=1;});
