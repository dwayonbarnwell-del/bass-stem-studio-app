const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const duration=25.125,rate=44100;
const master={paused:true,addEventListener(){}};
const store=new Map(),jobs=[],outputs=[];
let cloud=false,failAt=null,deviceCalls=0,session=0;
function sample(frame,ch){return ((frame%47)+ch*100)/4096;}
function audio(start,end){
  const frames=Math.ceil((end-start)*rate),first=Math.round(start*rate);
  return {length:frames,sampleRate:rate,numberOfChannels:6,
    getChannelData(ch){return Float32Array.from({length:frames},(_,i)=>sample(first+i,ch));}};
}
class Audio extends EventTarget{
  pause(){}
  load(){if(this.src)queueMicrotask(()=>this.dispatchEvent(new Event('loadedmetadata')));}
  get duration(){return duration;}
  removeAttribute(){this.src='';}
}
function player(){
  session++;
  const context={window:{},Audio,Blob,URL,DataView,Uint8Array,ArrayBuffer,console,setTimeout,clearTimeout};
  vm.runInNewContext(fs.readFileSync('fretflow-source/backing.js','utf8'),context);
  const backing=context.window.BassBacking;
  backing.init({get:()=>({session,loaded:true,duration,busy:false,master}),update(){},pause(){},setMuted(){},
    cacheKey:async()=>'fixture',readCache:async id=>store.get(id),
    writeCache:async(id,duration,blobs)=>store.set(id,{duration,blobs}),
    writePart:async(id,frames,parts)=>store.set(id,{frames,parts}),removePart:async id=>store.delete(id),
    cloudEnabled:()=>cloud,
    extractCloud:async(a,b,id,stop,automatic)=>{
      assert(b-a<=11);assert(automatic);assert(!stop());jobs.push(id);
      if(jobs.length===failAt)throw Error('Network interrupted');
      return audio(a,b);
    },
    extract:async(a,b)=>{deviceCalls++;return audio(a,b);},
    encode:async blob=>Buffer.from(await blob.arrayBuffer()).toString('base64'),
    save:()=>outputs.push(backing.exportData())
  });
  return backing;
}
async function checkOutput(){
  const backing=outputs.at(-1);
  for(const [track,key] of ['accompanimentBase64','bassBase64','vocalsBase64'].entries()){
    const wav=Buffer.from(backing[key],'base64'),frames=Math.round(duration*rate);
    assert.equal(wav.length,44+frames*4);
    for(const i of [0,10*rate-1,10*rate,20*rate-1,20*rate,frames-1]){
      for(const side of [0,1])assert.equal(wav.readInt16LE(44+i*4+side*2),Math.round(sample(i,track*2+side)*32767));
    }
  }
}
async function mutes(){
  await player().prepareForSong({cloudOnly:true});
  assert.equal(deviceCalls,0);assert.equal(outputs.length,0);
  cloud=true;failAt=2;
  const first=player();await first.prepareForSong();assert.match(first.state().message,/Network interrupted/);
  assert.equal(outputs.length,0);assert(store.has('fixture:gpu-part:0'));
  failAt=null;
  const retry=player();await retry.prepareForSong();
  assert.deepEqual(jobs,['fixture:gpu-part:0:job','fixture:gpu-part:10:job','fixture:gpu-part:10:job','fixture:gpu-part:20:job']);
  assert.equal(outputs.length,1);assert(retry.state().vocalsReady);await checkOutput();
  await player().prepareForSong();assert.equal(jobs.length,4);assert.equal(deviceCalls,0);
  // Swap provider after two cloud checkpoints. Only the last five seconds need separation.
  store.clear();jobs.length=0;failAt=3;await player().prepareForSong();
  cloud=false;await player().prepareForSong();assert.equal(deviceCalls,1);await checkOutput();
  // A previously completed 20 second device passage also avoids two paid uploads.
  store.clear();jobs.length=0;failAt=null;cloud=true;
  const firstTwenty=outputs.at(-1),frames=20*rate;
  store.set('fixture:part:0',{frames,parts:['accompanimentBase64','bassBase64','vocalsBase64'].map(
    k=>new Blob([Buffer.from(firstTwenty[k],'base64').subarray(44,44+frames*4)]))});
  await player().prepareForSong();assert.deepEqual(jobs,['fixture:gpu-part:20:job']);await checkOutput();
}
async function pipeline(){
  const html=fs.readFileSync('index.html','utf8'),i=html.indexOf('  async function runBassAnalysisParts(');
  const fn=html.slice(i,html.indexOf('\n  }',i)+4);
  const events=[],parts=[{index:0},{index:1},{index:2}],signal=[];
  let fail=false;
  const env={assertSongSession(){},prepareAnalysisPartUpload:async(_,part,total,session,wanted)=>{
    events.push('encode'+part.index);signal.push(wanted);return {encoded:part.index};
  },submitPendingAnalysisParts:async(p,k,f,s,index,upload)=>{
    if(index)assert.equal(upload.encoded,index);events.push('post'+index);
  },collectPendingAnalysisParts:async(p,k,s,index)=>{
    events.push('wait'+index);if(fail)throw Error('worker failed');return [index];
  }};
  vm.runInNewContext(fn,env);
  const result=await env.runBassAnalysisParts({parts},'test',{},1);
  assert.deepEqual(Array.from(result),[0,1,2]);
  assert.deepEqual(events,['post0','encode1','wait0','post1','encode2','wait1','post2','wait2']);
  fail=true;events.length=0;
  await assert.rejects(env.runBassAnalysisParts({parts},'test',{},1),/worker failed/);
  assert.deepEqual(events,['post0','encode1','wait0']);assert(!signal.at(-1)());
}
async function newSongScope(){
  const html=fs.readFileSync('index.html','utf8'),i=html.indexOf('  async function identifyNewSongForMutes(');
  const fn=html.slice(i,html.indexOf('\n  }',i)+4),records=new Map();
  const env={songSession:1,newSongMuteSession:-1,storedRunPodKey:()=> 'test',
    structureAudioIdentity:async file=>file.content,
    recoveryStore:async(_,op)=>op({get:id=>records.get(id),put:r=>records.set(r.id,r)})};
  vm.runInNewContext(fn,env);
  const file={content:'new song'},older={content:'older library song'};
  await env.identifyNewSongForMutes(older,1);assert.equal(env.newSongMuteSession,-1);
  await env.identifyNewSongForMutes(file,1,true);assert.equal(env.newSongMuteSession,1);
  env.songSession=2;await env.identifyNewSongForMutes(older,2);assert.notEqual(env.newSongMuteSession,2);
  await env.identifyNewSongForMutes(file,2);assert.equal(env.newSongMuteSession,2);
  env.songSession=3;env.storedRunPodKey=()=>'';await env.identifyNewSongForMutes(file,3);
  assert.notEqual(env.newSongMuteSession,3);
}
(async()=>{await newSongScope();await pipeline();await mutes();console.log('PASS upload overlap and failure gate, cloud resume, cross-provider checkpoints and stereo timing at joins.');})().catch(e=>{console.error(e);process.exitCode=1;});
