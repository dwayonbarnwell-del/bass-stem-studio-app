'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
global.window=global;global.document={};
require('../chord-source/live-listener-rc446.js');
const recovery=require('../chord-source/recovery.js');
const tau=2*Math.PI;

// Compare the packed transform with a direct transform, including the edges.
{
 const n=4096,frame=Float64Array.from({length:n},(_,i)=>.3+Math.cos(i*.11)+.125*Math.sin(i*i*.061));
 const power=recovery.keySpectrum()(frame);
 for(const k of [0,1,13,72,535,803,power.length-1]){
  let real=0,imag=0;
  for(let i=0;i<n;i++){
   const v=frame[i]*(.5-.5*Math.cos(tau*i/(n-1)));
   real+=v*Math.cos(tau*k*i/n);imag-=v*Math.sin(tau*k*i/n);
  }
  const expected=real*real+imag*imag;
  assert(Math.abs(power[k]-expected)<1e-7*(1+expected),'bin '+k);
 }
}
const start=html.indexOf(' class VoiceWindow {'),end=html.indexOf(' const worklet=VoiceWindow.toString()',start);
assert(start>0&&end>start);
const VoiceWindow=vm.runInNewContext(html.slice(start,end)+';VoiceWindow');
for(const rate of [22050,44100,48000]){
 for(const size of [128,4096]){
  const frames=[],capture=new VoiceWindow(rate,data=>frames.push(data));
  for(let i=0;i<rate*3;i+=size){
   const block=Float32Array.from({length:size},(_,j)=>Math.sin(tau*220*(i+j)/rate));
   capture.push(block,(i+size)/rate);
  }
  assert.equal(frames.length,3);
  for(let j=0;j<frames.length;j++){
   const {samples,end}=frames[j];
   assert.equal(samples.length,43844);
   assert(Math.abs(end-43844/22050-j*.4)<size/rate+.001);
   let sse=0;
   for(let i=0;i<samples.length;i+=7){
    const expected=Math.sin(tau*220*(end-(samples.length-i)/22050));
    sse+=(samples[i]-expected)**2;
   }
   assert(sse*7/samples.length<1e-6,'misaligned capture '+rate);
  }
 }
}
console.log('PASS spectrum reference bins and microphone windows at 22.05, 44.1 and 48 kHz');

function fixture(midi,rate,opposite){
 const a=new Float32Array(Math.round(rate*2.5));
 for(const note of midi){
  const w=tau*440*2**((note-69)/12)/rate;
  for(let i=0;i<a.length;i++){
   const x=i*w;
   a[i]+=.06*(Math.sin(x)+.31*Math.sin(2*x)+.15*Math.sin(3*x)+.06*Math.sin(4*x));
  }
 }
 const channels=opposite?[a,a.map(x=>-x)]:[a];
 return {sampleRate:rate,duration:a.length/rate,length:a.length,numberOfChannels:channels.length,getChannelData:i=>channels[i]};
}
(async()=>{
 for(const [midi,label] of [
  [[36,48,52,55,58],'C7'],[[36,48,52,55,59],'CM7'],[[36,48,51,55,58],'Cm7'],
  [[36,48,50,55],'Csus2'],[[36,48,53,55],'Csus4'],[[36,48,51,54],'Cdim'],
  [[40,48,52,55],'C/E'],[[36,48,55],undefined]
 ]){
  for(const rate of [22050,44100,48000]){
   const audio=fixture(midi,rate,rate===48000);
   const {added}=await recovery.scan(audio);
   const c=added.find(v=>v.start<=1.25&&1.25<v.end);
   assert.equal(c?.label,label,JSON.stringify([rate,label,added]));
   if(label==='C/E')assert.equal(c.bassPc,4);
   if(rate===48000)assert.equal(audio.getChannelData(0)[17],-audio.getChannelData(1)[17]);
  }
 }
 // If the optional chord script fails to load, key detection remains usable.
 require('../fretflow-source/practice-stems.js');
 const scanner=html.slice(html.indexOf('  const SCALE_ROOTS='),html.indexOf('  function restoreKeyEvidence('));
 const getKey=opts=>new Function('window','fftInPlace',scanner+';return analyseAudioKeySections;')(opts,BassStemTransforms.fftInPlace);
 const mixed=fixture([36,48,52,55,58],22050,false),mono=mixed.getChannelData(0);
 const audio={...mixed,length:mono.length*4,duration:mixed.duration*4,getChannelData:()=>signal};
 const signal=new Float32Array(audio.length),quiet=new Float32Array(audio.length);
 for(let i=0;i<4;i++)signal.set(mono,i*mono.length);
 const [base]=await getKey({BassChordRecovery:recovery})(audio);
 const [fallback]=await getKey({})(audio);
 const [multi]=await getKey({BassChordRecovery:recovery})({...audio,numberOfChannels:4,getChannelData:c=>c===2?signal:quiet});
 assert(base.frames>0);
 for(const actual of [fallback,multi]){
  assert.equal(base.frames,actual.frames);
  assert(base.chroma.every((v,i)=>Math.abs(v-actual.chroma[i])<1e-6));
 }
 const manual={start:.4,end:2.1,manual:true,rootPc:2};
 const guarded=recovery.addOnlyMissing([{start:0,end:3,rootPc:0,quality:'maj',bassPc:4}],
  [manual,{start:.25,end:1},{start:1.5,end:2.4}],3);
 assert(guarded.old.includes(manual));
 assert.deepEqual(guarded.added.map(c=>[c.start,c.end,c.label]),[[2.4,3,'C/E']]);
 console.log('PASS sevenths, suspended and diminished chords, inversions, bare fifths, inverted stereo and saved edits');
})().catch(e=>{console.error(e);process.exitCode=1;});
