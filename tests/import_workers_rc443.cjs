'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const html=read('index.html'),worker=read('ai-source/import-workers.js'),sw=read('sw.js');
function part(from,to){
  const a=html.indexOf(from),b=html.indexOf(to,a+from.length);
  assert.ok(a>=0&&b>a,from);return html.slice(a,b);
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function later(){let resolve,reject;const promise=new Promise((ok,bad)=>{resolve=ok;reject=bad;});return {resolve,reject,promise};}
function fixture(){
  const requests=[],polls=[],gates=new Map();
  const e={window:{},buffer:{duration:180},songSession:1,ANALYSIS_PART_SECONDS:180,ANALYSIS_PART_OVERLAP:.85,
    assertSongSession(session){assert.equal(session,e.songSession);},cacheAudioForRecovery:async()=>{},
    submitPendingAnalysisParts:async(group,key,file,session,index)=>{requests.push(index);group.parts[index].id='id'+index;},
    collectPendingAnalysisParts:async(group,key,session,index)=>{polls.push(index);const g=later();gates.set(index,g);await g.promise;return [index];}};
  vm.createContext(e);
  vm.runInContext(worker+part('  function buildAnalysisPartPlan(','  async function prepareAnalysisPartUpload(')+
    part('  async function runBassAnalysisParts(','  function selectSongAnalysisJob(')+
    part('  function analysisMp3SampleRate(','  async function encodeAudioBufferForAnalysis('),e);
  return {e,requests,polls,gates};
}
const group=n=>({parts:Array.from({length:n},(_,index)=>({index,label:'P'+(index+1)}))});
async function bass(){
  const {e,requests,polls,gates}=fixture();
  for(const [seconds,count] of [[.3,1],[59,1],[60,2],[120,2],[180,2],[180.01,2],[360,2],[440,3],[910,6]]){
    e.buffer.duration=seconds;const plan=e.buildAnalysisPartPlan({});
    assert.equal(plan.length,count);assert.equal(plan[0].coreStart,0);assert.equal(plan.at(-1).coreEnd,seconds);
    for(const [i,p] of plan.entries()){
      assert.ok(p.coreEnd-p.coreStart<=180.001&&p.audioStart>=0&&p.audioEnd<=seconds);
      if(i){assert.equal(p.coreStart,plan[i-1].coreEnd);assert.ok(p.audioStart<plan[i-1].audioEnd);}
    }
  }
  assert.equal(e.analysisMp3SampleRate(96000,256),48000);assert.equal(e.analysisMp3SampleRate(44100,64),22050);
  const job=group(4),result=e.runBassAnalysisParts(job,'key',{},1);
  await tick();assert.deepEqual(requests,[0,1]);assert.deepEqual(polls,[0,1]);
  gates.get(1).resolve();await tick();assert.deepEqual(requests,[0,1,2]);
  gates.get(2).resolve();await tick();assert.deepEqual(requests,[0,1,2,3]);
  gates.get(3).resolve();gates.get(0).resolve();assert.deepEqual(Array.from(await result),[0,1,2,3]);
  const r=fixture(),saved=group(3);saved.parts[1].id='old1';saved.parts[2].id='old2';
  const resumed=r.e.runBassAnalysisParts(saved,'key',{},1);await tick();assert.deepEqual(r.polls,[1,2]);assert.deepEqual(r.requests,[]);
  r.gates.get(2).resolve();await tick();assert.deepEqual(r.requests,[0]);r.gates.get(0).resolve();r.gates.get(1).resolve();await resumed;
  const bad=fixture(),uncertain=group(2);uncertain.parts[1].submitting=true;
  await assert.rejects(bad.e.runBassAnalysisParts(uncertain,'key',{},1),/review/);assert.deepEqual(bad.requests,[]);
  const failed=group(4),failure=bad.e.runBassAnalysisParts(failed,'key',{},1);await tick();
  bad.gates.get(0).reject(Error('network interrupted'));await tick();assert.deepEqual(bad.requests,[0,1]);
  bad.gates.get(1).resolve();await assert.rejects(failure,/network interrupted/);assert.deepEqual(bad.requests,[0,1]);
  const pool=e.window.BassImportWorkers;let active=0,peak=0;
  const claim=()=>pool.run(async()=>{peak=Math.max(peak,++active);await tick();active--;});
  await Promise.all([pool.mapInOrder([1,2,3],claim),claim(),claim(),claim()]);assert.equal(peak,2);
  peak=0;await pool.mapInOrder([1,2,3],claim,1);assert.equal(peak,1);
}
async function submitAndRecover(){
  const {e}=fixture(),records=new Map(),responses=new Map(),posts=[],snapshots=[];
  Object.assign(e,{songSession:1,aiStatus(){},toolsMessage(){},RUNPOD_ENDPOINT:'fixture',fileToBase64:async()=>'fixture',
    prepareAnalysisPartUpload:async(file,passage)=>({file:{name:passage.label},bitrate:256}),
    savePendingRunPodJob:pending=>snapshots.push(JSON.parse(JSON.stringify(pending))),
    recoveryStore:async(name,operation)=>operation({get:id=>records.get(id),put:record=>records.set(record.id,record)}),
    runPodFetch:async(url,key,options)=>{
      if(options.method==='POST'){
        const body=JSON.parse(options.body).input;assert.equal(body.quality,'accuracy');assert.equal(body.return_bass_audio,true);
        posts.push(body.filename);return {id:body.filename,status:'IN_QUEUE'};
      }
      const id=url.split('/').at(-1);const reply=later();responses.set(id,reply);return reply.promise;
    }});
  vm.runInContext(part('  async function submitPendingAnalysisParts(','  function round3('),e);
  const pending=group(3);pending.signature='test-audio';pending.quality='accuracy';pending.parts[0].id='P1';
  records.set('P1',{signature:pending.signature,data:{status:'COMPLETED',output:{ok:true,notes:[],label:'P1'}}});
  const run=e.runBassAnalysisParts(pending,'key',{},1);
  await tick();assert.deepEqual(posts,['P2','P3']);
  assert.ok(snapshots.some(p=>p.parts[1].submitting&&!p.parts[1].id));
  assert.ok(snapshots.some(p=>p.parts[1].id==='P2'&&p.parts[2].submitting));
  for(const id of ['P3','P2'])responses.get(id).resolve({status:'COMPLETED',output:{ok:true,notes:[],label:id}});
  assert.deepEqual(Array.from(await run,r=>r.output.label),['P1','P2','P3']);
  const replay=await e.runBassAnalysisParts(pending,'key',{},1);
  assert.deepEqual(Array.from(replay,r=>r.output.label),['P1','P2','P3']);assert.deepEqual(posts,['P2','P3']);
}
async function stems(){
  const duration=20.1,rate=44100,total=Math.round(duration*rate),order=[],gates=[];
  class Audio{addEventListener(){} pause(){} removeEventListener(){} load(){this.onloadedmetadata?.();}}
  const e={window:{},Audio,URL,Blob,setTimeout,clearTimeout,console};
  vm.createContext(e);vm.runInContext(worker+read('fretflow-source/backing.js'),e);
  const b=e.window.BassBacking;let rendered;
  const state={session:1,duration,loaded:true,busy:false,master:{paused:true,addEventListener(){}}};
  b.init({get:()=>state,cacheKey:async()=>'audio',readCache:async()=>null,
    extractCloud:async(a,z,id)=>{
      const i=Number(id.match(/gpu-part:(\d+):job/)[1])/10;
      const g=later();order.push(i);gates[i]=g;await g.promise;
      const samples=new Float32Array(Math.ceil((z-a)*rate)).fill((i+1)/8);
      return {numberOfChannels:6,sampleRate:rate,length:samples.length,getChannelData:()=>samples};
    },writePart:async()=>{},removePart:async()=>{},cloudEnabled:()=>true,
    writeCache:async(key,seconds,blobs)=>{rendered=blobs;},encode:async()=>{throw Error('End fixture after cache write');},setMuted(){},update(){}});
  const run=b.prepareForSong();await tick();assert.deepEqual(order,[0,1]);
  gates[1].resolve();await tick();assert.deepEqual(order,[0,1,2]);gates[2].resolve();gates[0].resolve();await run;
  for(const blob of rendered){
    assert.equal(blob.size,44+total*4);
    const wav=new DataView(await blob.arrayBuffer());
    for(const [i,v] of [4096,8192,12288].entries())assert.equal(wav.getInt16(44+i*10*rate*4,true),v);
  }
}
async function libraryStems(){
  const {e}=fixture();const gates=[],order=[],tracks=[];const duration=20.1,rate=44100;
  Object.assign(e,{masterAudio:{paused:true},aiBusy:false,songImportBusy:false,
    base64ToUint8Array:()=>new Uint8Array(0),structureAudioIdentity:async()=>'audio',Blob,
    ensureCtx(){},ctx:{decodeAudioData:async()=>({duration})},getRunPodKey:async()=>'key',recoveryStore:async()=>null,
    cloudLibraryPart:async(s,start,end,id)=>{const index=Number(id.match(/gpu-part:(\d+):job/)[1])/10;
      order.push(index);const gate=later();gates[index]=gate;await gate.promise;return {index};}});
  e.window.BassBacking={state:()=>({}),cachedSongPart:async()=>null,pcmPart:v=>Uint8Array.of(v.index),
    wav:parts=>new Blob(parts),packLibraryTracks:async blobs=>{for(const b of blobs)tracks.push([...new Uint8Array(await b.arrayBuffer())]);return {};}};
  vm.runInContext(part('  async function prepareLibraryBacking(','  async function separatePracticeStem('),e);
  const p=e.prepareLibraryBacking({source:{audioBase64:''},analysis:{notes:[]}},()=>false,()=>{},true);
  await tick();assert.deepEqual(order,[0,1]);gates[1].resolve();await tick();assert.deepEqual(order,[0,1,2]);
  gates[0].resolve();gates[2].resolve();await p;assert.deepEqual(tracks,[[0,1,2],[0,1,2],[0,1,2]]);
}
(async()=>{
  for(const asset of ['./ai-source/import-workers.js?v=rc443','./fretflow-source/backing.js?v=rc443'])assert.ok(html.includes(asset)&&sw.includes(asset));
  assert.match(html,/pickAudio:\(\)=>chooseImportFile\('audio'\)/);
  assert.match(html,/importBtn.onclick=\(\)=>chooseImportFile\('audio'\)/);
  assert.match(html,/analyse:\(\)=>analyseBassWithAI\(\)/);
  await bass();await submitAndRecover();await stems();await libraryStems();
  console.log('PASS two-worker scheduling, both audio import buttons, batch wiring, passage boundaries, out-of-order completion, saved jobs, failure and both stem pipelines');
})().catch(error=>{console.error(error);process.exitCode=1;});
