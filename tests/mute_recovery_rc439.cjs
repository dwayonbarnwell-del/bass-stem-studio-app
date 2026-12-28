'use strict';
// Run with node. These checks use fake workers and saved metadata. No recordings or external services.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const html=read('index.html'),sw=read('sw.js'),loader=read('fretflow-source/practice-stems.js');
function section(source,start,end){
 const i=source.indexOf(start),j=source.indexOf(end,i+start.length);
 assert.ok(i>=0&&j>i,start);return source.slice(i,j);
}
for(const src of ['fretflow-source/practice-stems.js','fretflow-source/backing.js','fretflow-source/controls.js','ear-source/ear-audio-rc361.js']){
 const url='./'+src+'?v='+(/controls/.test(src)?'rc447':/backing/.test(src)?'rc443':'rc439');
 assert.ok(html.includes(url)&&sw.includes(url),src);
 new vm.Script(read(src));
}
const release=html.match(/const APP_VERSION='RC(\d+)'/)[1];
assert.ok(Number(release)>=439&&sw.includes('studio-rc'+release+'-'));
const error="no available backend found. ERR: [wasm] Error: previous call to 'initWasm()' failed.";
async function workerSetup(fallback,gpu,fail){
 const imports=[],messages=[],sessions=[];
 const context={navigator:{gpu},postMessage:m=>messages.push(m),importScripts:url=>{
  imports.push(url);
  context.ort={env:{wasm:{}},InferenceSession:{async create(url,options){
   sessions.push(options.executionProviders.join(','));
   if(fail)throw Error('First start failed');
   return {};
  }}};
 }};
 context.self=context;vm.runInNewContext(loader,context);
 await context.onmessage({data:{prepareOnly:true,model:'fixture',fallback}});
 assert.equal(sessions.length,1);
 assert.equal(sessions[0],gpu&&!fallback?'webgpu,wasm':'wasm');
 assert.ok(imports[0].endsWith(fallback?'ort.wasm.min.js':'ort.all.min.js'));
 assert.equal(context.ort.env.wasm.numThreads,1);
 if(fail)assert.equal(messages[0].error,'First start failed');
 else assert.equal(messages[0].ready,true);
}
async function clientChecks(){
 const workers=[],warnings=[],timers=new Map();
 let plan=[],reads=0,cancelled=false;
 class FakeWorker{
  constructor(url){assert.ok(url.includes('rc439'));workers.push(this);this.behaviour=plan.shift();}
  terminate(){this.closed=true;}
  postMessage(data,transfers){
   if(data.prepareOnly){
    this.fallback=data.fallback;
    if(this.behaviour==='hang')return;
    if(this.behaviour==='bad')return queueMicrotask(()=>this.onmessage?.({data:{error}}));
    if(this.behaviour==='load')return queueMicrotask(()=>this.onerror?.({message:'Load failed'}));
    return queueMicrotask(()=>this.onmessage?.({data:{ready:true}}));
   }
   assert.equal(transfers.length,2);
   const transferred=structuredClone(data,{transfer:transfers});
   assert.equal(transferred.samples.length,2);
   this.onmessage({data:this.behaviour==='run-error'?{error:'run failed'}:{channels:[1,2]}});
  }
 }
 const env={document:{},Worker:FakeWorker,console:{warn:(...args)=>warnings.push(args)},setInterval,clearInterval,
  setTimeout(f,ms){timers.set(f,ms);return f;},clearTimeout(f){timers.delete(f);}};
 vm.runInNewContext(loader,env);
 const client=env.BassStemTransforms.createClient(),run=()=>client.run({input:{getChannelData(){reads++;return new Float32Array(0);}},
  cancelled:()=>cancelled,model:'fixture',progress:()=>{},stem:'fixture'});
 plan=['bad','ok'];assert.deepEqual(await run(),[1,2]);
 assert.equal(workers.length,2);assert.equal(workers[0].closed,true);
 assert.equal(workers[0].fallback,false);assert.equal(workers[1].fallback,true);
 assert.equal(reads,2);assert.equal(warnings[0][1],error);
 await run();assert.equal(workers.length,2);client.release();
 plan=['load','bad'];await assert.rejects(run(),/Audio tools could not start/);
 assert.equal(workers.length,4);assert.ok(workers.every(w=>w.closed));assert.equal(timers.size,0);
 plan=['ok'];await run();client.release();
 plan=['run-error'];const before=workers.length;await assert.rejects(run(),/Audio preparation failed/);
 assert.equal(workers.length,before+1);
 plan=['hang','ok'];const delayed=run();const late=workers.at(-1).onmessage;
 [...timers.keys()][0]();late({data:{error:'stale error'}});await delayed;client.release();
 plan=['hang'];const stopped=run();client.release();await assert.rejects(stopped,/cancelled/);
 assert.equal(timers.size,0);assert.ok(workers.every(w=>w.closed));
 cancelled=true;const count=workers.length;await assert.rejects(run(),/cancelled/);assert.equal(workers.length,count);
}
function saveChecks(){
 const button={},pending=[],env={songStructure:null,structureBusy:false,structureError:'',navigator:{},pendingStructureJob:()=>null,aiState:{},aiProgress:{},saveProjectBtn:button,rememberLastOpenedSession(){},aiStatus(){},
  state:()=>({duration:1}),data:{done:[]},api:{cloudAvailable:()=>false},currentProjectTarget:null,
  window:{BassPracticeControls:{setSaveStatus:(text,missing)=>pending.push(missing.join(','))}}};
 vm.createContext(env);
 vm.runInContext(section(html,' function passageDone(',' function shortError(')+
  section(html,'  let partialSectionSave=','  async function saveBassStudioProject(')+
  section(html,'  function savedProjectResult(','  async function captureStudyProject(')+
  'window.BassPiano={unfinished};',env);
 const result={target:{filename:'example.bassstudio',hasBassAnalysis:true,hasChordAnalysis:true,duration:250,muteReady:false},
  melodyDone:[{start:0,end:180},{start:180,end:250}],hasSections:true,location:'this device'};
 assert.equal(env.savedProjectResult(result).mutesReady,false);assert.equal(pending.at(-1),'mute tracks');
 assert.equal(button.textContent,'Saved (partial)');
 result.target.muteReady=true;assert.equal(env.savedProjectResult(result).mutesReady,true);
 assert.equal(pending.at(-1),'');assert.equal(button.textContent,'Saved ✓');
 result.melodyDone.pop();result.hasSections=false;env.savedProjectResult(result);assert.equal(pending.at(-1),'melody,sections');
 env.showProjectSave('Song not saved. Check storage.');assert.equal(button.textContent,'Retry save');
 env.showProjectSave('');assert.equal(button.textContent,'Save');
 const backing=read('fretflow-source/backing.js');
 vm.runInContext(section(backing,' function muteWarning(',' async function prepare(target'),env);
 assert.equal(env.muteWarning(Error(error)),'Mute tracks unavailable. Tap Vocals to retry.');
 assert.equal(env.muteWarning(Error('Preparation cancelled.')),'Preparation cancelled.');
}
function displayChecks(){
 const ui=read('fretflow-source/controls.js');
 let state={message:'',busy:false,ready:false,canRetry:true};
 const elements={};
 function element(name){
  return elements[name]??={style:{getPropertyValue(){},setProperty(){}},classList:{toggle(){},add(){}},getBoundingClientRect:()=>({width:45,height:45}),setAttribute(){},append(){},after(){},querySelector:element};
 }
 const env={document:{getElementById:element,createElement:element,querySelector:element,body:element('body')},window:{BassBacking:{state:()=>state}},ResizeObserver:class{observe(){}}};
 vm.runInNewContext(ui,env);
 const api=env.window.BassPracticeControls;
 let opened=0,missingSections=false;
 api.init({openSections:()=>opened++,get:()=>({loaded:true,view:'notes',strings:5,missingSections})});
 const show=(text,pending,expected)=>{api.setSaveStatus(text,pending);assert.equal(elements.span.textContent,expected);};
 const saved='Saved a very long filename.bassstudio to folder Example.',issue='Mute tracks unavailable. Tap Vocals to retry.';
 api.setCue('Now G (1)');assert.equal(elements.span.textContent,'Now G (1)');
 state.message=issue;
 show(saved,['mute tracks'],issue);assert.equal(elements.button.disabled,false);
 show('Song not saved. Check storage.',[],'Song not saved. Check storage.');
 state.message='';show(saved,['melody','mute tracks'],'Pending: melody, mute tracks.');
 api.setCue('');show('Saving very long filename · 96%',[],'Saving 96%');show(saved,[],'');
 state.message='Mute controls ready.';show(saved,['melody'],'Pending: melody.');
 api.setSaveStatus(saved,['sections'],'Sections have not been detected.');assert.equal(elements.span.textContent,'Sections have not been detected.');
 assert.equal(elements['#ffSections'].hidden,false);elements['#ffSections'].onclick();assert.equal(opened,1);
 api.setCue('Now G (1)',true);assert.equal(elements.span.textContent,'Now G (1)');
 api.setCue('Now G (1)',false);assert.equal(elements.span.textContent,'Sections have not been detected.');
 api.setCue('');missingSections=true;state.message='';show('',[],'Open Sections to check the verse and chorus timings.');assert.equal(elements['#ffSections'].hidden,false);missingSections=false;
 state.busy=true;state.message='Preparing mute controls 26%';show(saved,[],state.message);
 assert.equal(elements['#ffSections'].hidden,true);state.busy=false;state.message='';show('',[],'');assert.equal(elements.div.hidden,true);
 console.log('PASS status display, retry, write failure priority, pending details, progress, reset');
}
(async()=>{
 displayChecks();await workerSetup(false,true,true);await workerSetup(false,false,false);await workerSetup(true,true,false);
 await clientChecks();saveChecks();
 console.log('PASS fresh runtime, bounded retry, timeout, reuse, cancellation, original error, saved status and cache URLs');
})().catch(e=>{console.error(e);process.exitCode=1;});
