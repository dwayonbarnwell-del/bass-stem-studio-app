'use strict';
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function between(from,to){
  const a=html.indexOf(from),b=html.indexOf(to,a+from.length);
  assert.ok(a>=0&&b>a,from);
  return html.slice(a,b);
}
const source=[
  between('  let partialSectionSave=','  async function saveBassStudioProject('),
  between('  function savedProjectResult(','  async function captureStudyProject('),
  between('  function aiStatus(','  async function ensureAiSession('),
  between('  function setStructureStage(','  // Bound network waits'),
  between('  async function ensureSongStructure(','  function refreshRepeatSectionSelection(')
].join('\n');
const structure={segments:[{name:'Verse',start:0,end:440}]};
function fixture(){
  const calls=[],messages=[],writes=[],song={target:{filename:'example.bassstudio',duration:440,
    hasBassAnalysis:true,hasChordAnalysis:true,muteReady:true},location:'this device',hasSections:false};
  const env={songSession:1,songImportBusy:false,activeAudioFile:{name:'example',size:100},buffer:{duration:440},
    aiState:{},aiProgressText:{},aiProgress:{},saveProjectBtn:{},currentProjectTarget:null,
    structureBusy:false,structurePolling:false,structurePromise:null,structureTimer:null,structureError:'',savedSectionRanges:false,
    structureStage:'',songStructure:null,structureAudioId:'',structureStartedAt:0,structureReadyNotice:false,
    autoWriting:false,projectSaveBusy:false,job:null,key:'example',cached:null,
    window:{BassImportWorkers:{acquire:async()=>()=>{}},BassBatch:{isRunning:()=>false},BassPiano:{unfinished:()=>false},
      BassPracticeControls:{setSaveStatus:(detail,missing,summary)=>messages.push(summary)}},
    navigator:{onLine:true},document:{visibilityState:'visible'},RUNPOD_ENDPOINT:'example',RUNPOD_RUN_RAW_SAFE_BYTES:1000,
    setInterval:()=>1,clearInterval(){},updateAnalysisToolsState(){},renderRepeatChooser(){},updateLoopUI(){},
    renderStructureProgress(){},rememberLastOpenedSession(){},$:()=>({open:false}),
    storedRunPodKey:()=>env.key,pendingStructureJob:()=>env.job,matchesStructureJob:j=>!!j,
    cachedSongStructure:()=>env.cached,structureAudioIdentity:async()=>'audio-1',cloudFileSignature:()=>'file-1',
    assertSongSession:s=>{if(s!==env.songSession)throw Error('Song changed');},cloudSleep:async()=>{},
    storeStructureJob:j=>{env.job=j;}, restoreCachedSectionChoices(){},fileToBase64:async()=>'test',
    fetchStructureRequest:async(url,key,options)=>{calls.push(options.method);return env.next();},
    installSongStructure:(raw,{persist=true}={})=>{
      if(!raw?.segments.length)return false;
      env.songStructure=raw;
      if(persist)env.queueMelodyProjectSave(true);
      return true;
    },
    queueMelodyProjectSave:full=>{writes.push(full);env.savedProjectResult({...song,hasSections:true});}
  };
  vm.createContext(env);vm.runInContext(source,env);
  env.savedProjectResult(song);
  return {env,calls,messages,writes};
}
async function check(){
  const {env,calls,messages,writes}=fixture();
  assert.match(messages.at(-1),/Open Sections and tap Find sections/);
  assert.equal(env.aiProgress.hidden,true);
  assert.equal(env.saveProjectBtn.textContent,'Saved (partial)');
  await env.ensureSongStructure({allowNewJob:false});
  assert.deepEqual(calls,[]);assert.equal(env.structureBusy,false);
  env.job={id:'job1'};let checks=0;
  env.next=()=>++checks<4?{status:'IN_QUEUE'}:{status:'COMPLETED',output:{ok:true,structure}};
  env.startImportedSongSections({allowNewJob:false});
  env.resumeKnownSongSections();
  await env.structurePromise;
  assert.deepEqual(calls,['GET','GET','GET','GET']);
  assert.ok(messages.includes('Waiting for section analysis to start…'));
  assert.deepEqual(writes,[true]);assert.equal(env.job,null);
  assert.equal(env.saveProjectBtn.textContent,'Saved ✓');assert.equal(env.aiProgress.hidden,false);
  const fresh=fixture();
  let n=0;
  fresh.env.next=()=>++n===1?{id:'created',status:'IN_QUEUE'}:n<5?{status:'IN_PROGRESS'}:{status:'COMPLETED',output:{ok:true,structure}};
  await fresh.env.ensureSongStructure();
  assert.deepEqual(fresh.calls,['POST','GET','GET','GET','GET']);
  const paused=fixture();paused.env.job={id:'known'};paused.env.next=()=>{throw Error('Disconnected');};
  await paused.env.ensureSongStructure({allowNewJob:false});
  assert.match(paused.messages.at(-1),/Connection interrupted.*Check progress/);
  assert.deepEqual(paused.calls,['GET']);assert.equal(paused.env.job.id,'known');
  paused.env.aiStatus('Reading song',21);paused.env.navigator.onLine=false;paused.env.refreshSectionSaveStatus();
  assert.match(paused.messages.at(-1),/offline/);assert.equal(paused.env.aiProgress.value,21);assert.equal(paused.env.aiProgress.hidden,false);
  paused.env.navigator.onLine=true;paused.env.job={id:'unknown',unconfirmed:true};
  paused.env.resumeKnownSongSections();await paused.env.ensureSongStructure({allowNewJob:false});
  assert.match(paused.messages.at(-1),/unconfirmed/i);assert.deepEqual(paused.calls,['GET']);
  const cached=fixture();cached.env.cached={audioId:'audio-1',structure};
  await cached.env.ensureSongStructure({allowNewJob:false});
  assert.deepEqual(cached.calls,[]);assert.deepEqual(cached.writes,[true]);assert.equal(cached.env.saveProjectBtn.textContent,'Saved ✓');
  const expired=fixture();expired.env.job={id:'expired'};expired.env.next=()=>{throw Object.assign(Error('expired'),{httpStatus:404});};
  await expired.env.ensureSongStructure({allowNewJob:false});assert.equal(expired.env.job,null);assert.deepEqual(expired.calls,['GET']);assert.deepEqual(expired.writes,[]);
  const late=fixture();let reply;late.env.job={id:'old'};late.env.next=()=>new Promise(ok=>{reply=ok;});
  const old=late.env.ensureSongStructure({allowNewJob:false});while(!reply)await Promise.resolve();
  late.env.songSession++;reply({status:'COMPLETED',output:{ok:true,structure}});await old;assert.deepEqual(late.writes,[]);
  console.log('PASS partial save, idle and active notices, four checks, one upload, cached result, disconnect, unconfirmed and expired jobs, other progress and song change');
}
check().catch(e=>{console.error(e);process.exitCode=1;});
