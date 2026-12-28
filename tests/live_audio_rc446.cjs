'use strict';
// Run with Node. All inputs are constructed in memory. No microphone or song files.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const html=read('index.html'),sw=read('sw.js');
for(const file of ['live-listener-rc446.js','live-panel-rc446.js','live-panel-rc446.css']){
 const url='./chord-source/'+file;
 assert.ok(html.includes(url)&&sw.includes(url),file);
 if(file.endsWith('.js'))new vm.Script(read(url));
}
assert.equal(html.split('id="livePracticeKey"').length,2);
assert.equal(html.split('id="liveClose"').length,2);
for(const id of read('chord-source/live-panel-rc446.js').matchAll(/\$\('([^']+)'\)/g)){
 assert.ok(html.includes('id="'+id[1]+'"'),id[1]);
}
require('../chord-source/live-listener-rc446.js');
const A=global.BassLiveListener,rate=22050,size=8192,frequency=n=>440*2**((n-69)/12);
function frame(notes,gain=.1,detune=0,hz=false){
 // A waveform and corresponding log spectral peaks with parabolic interpolation.
 const wave=new Float32Array(size),db=new Float32Array(size/2).fill(-145);
 for(const [i,midi] of notes.entries()){
  const f=hz?midi:frequency(midi+detune),bin=f*size/rate,amp=gain*(1-.045*i);
  for(let j=0;j<size;j++)wave[j]+=amp*Math.sin(2*Math.PI*f*j/rate+i*.71);
  for(let j=Math.floor(bin)-3;j<=Math.ceil(bin)+3;j++)db[j]=Math.max(db[j],20*Math.log10(amp*.21)-4.5*(j-bin)**2);
 }
 return {wave,db};
}
function listen(mode){
 const detector=A.create(mode);let i=0;
 return (input,n=26)=>{
  let r;
  for(let j=0;j<n;j++)r=detector.process(input.wave,input.db,rate,size,++i*.05);
  return r;
 };
}
const shapes={'':[0,4,7],m:[0,3,7],dim:[0,3,6],maj7:[0,4,7,11],m7:[0,3,7,10],
 '7':[0,4,7,10],sus2:[0,2,7],sus4:[0,5,7],m7b5:[0,3,6,10]};
function triad(root,quality='',gain=.091,invert=false){
 const steps=shapes[quality];
 return frame([36+(root+(invert?steps[1]:0))%12,...steps.map(s=>48+root+s)],gain,.085);
}
for(let root=0;root<12;root++){
 for(const quality of Object.keys(shapes)){
  const a=listen('auto')(triad(root,quality));
  assert.equal(a.root,root,quality+' root '+root);
  assert.equal(a.quality,quality);
  assert.equal(a.bass,36+root);
 }
 for(const quality of ['','m']){
  const soft=listen('auto')(triad(root,quality,.0005));
  assert.equal(soft.root,root);assert.equal(soft.quality,quality);
  const inv=listen('auto')(triad(root,quality,.1,true));
  assert.equal(inv.root,root);assert.equal(inv.inversion,(root+shapes[quality][1])%12);
 }
 for(const minor of [false,true]){
  const mode=minor?'minor':'major',check=listen('auto'),key=A.key(root,mode);
  const scale=A.scale(key);
  assert.equal(new Set(scale).size,7);
  key.steps.forEach((step,i)=>assert.equal(A.degree(root+step,key),String(i+1)));
  let r;
  for(const [offset,m] of [[0,minor],[5,minor],[7,false],[0,minor],[minor?3:9,!minor],[5,minor],[7,false],[0,minor]]){
   r=check(triad((root+offset)%12,m?'m':''),32);
  }
  assert.equal(r.key?.root,root,mode);assert.equal(r.key.mode,mode);
  const end=check(frame([]),140);assert.ok(!end.key&&!end.chord&&end.note==null&&end.bass==null);
 }
}
for(const [mode,from,to] of [['bass',23,59],['solo',39,79],['keys',39,89]]){
 const play=listen(mode);
 for(let m=from;m<=to;m++){
  const f=frame([m],.075,-.135),r=play(f,12);
  assert.equal(r.note,m,mode);assert.ok(!r.chord);
  if(mode==='bass')assert.equal(r.bass,m);
 }
}
const voice=listen('solo');
const single=voice(frame([57]),160);
assert.equal(single.note,57);assert.ok(!single.chord&&!single.key);
for(const step of [0,2,4,7,9,7,4,2,0,5,4,2,7,-1,0]){
 const r=voice(frame([57+step]),11);assert.ok(!r.chord);
}
assert.equal(voice(frame([57]),24).key?.root,9);
assert.equal(A.degree(69,A.key(9,'minor'),true),'6');
assert.equal(A.degree(69,A.key(9,'minor')),'1');
assert.equal(A.degree(65,A.key(7,'major')),'♯6');
assert.equal(A.note(65,A.key(6,'major')),'E#4');
assert.equal(A.note(null,null),'');
for(const hz of [50,60]){
 const r=listen('auto')(frame([hz,2*hz,3*hz,4*hz],.012,0,true),105);
 assert.ok(!r.key&&!r.chord&&r.bass==null,'hum '+hz);
}
const mixed=frame([45,69,61,57,64]);
assert.equal(listen('bass')(mixed).bass,45);
assert.equal(listen('keys')(mixed).note,69);
assert.equal(listen('auto')(frame([36,48,55]),120).chord,null);
assert.equal(listen('auto')(triad(0,''),240).key,null);
const tooLoud=frame([]);tooLoud.wave.fill(1);
assert.equal(listen('auto')(tooLoud).severe,true);
const frames=24,pitches=88,values=new Float32Array(frames*pitches);
for(let i=0;i<frames;i++)values[i*pitches+[39,43,46][i%3]]=.91;
assert.equal(A.modelFrame({frames,pitches,values}).chord,null);
for(let i=0;i<frames;i++)for(const p of [39,43,46])values[i*pitches+p]=.91;
assert.equal(A.modelFrame({frames,pitches,values}).chord.root,0);
console.log('PASS Live Audio keys, degrees, harmony, inversions, quiet input, voice, keyboard, bass, hum, silence, overload and simultaneous evidence');
