const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('library-source/library.js','utf8');
const extract=(s,start,end)=>s.slice(s.indexOf(start),s.indexOf(end,s.indexOf(start)));
const html=fs.readFileSync('index.html','utf8');
assert(html.includes(source.trim()));
async function batch(mode){
 const rows=['Broken file','Unconfirmed upload','Good song','Invalid tracks'].map(filename=>({filename,audioId:filename,muteReady:false,size:1,savedAt:1}));
 const controls={libraryMethod:{value:mode},libraryCheckStatus:{},libraryCheck:{}},visited=[],saved=[];
 const ctx={rows,maintenance:false,stopMaintenance:false,busy:false,scanning:false,render(){},el:id=>controls[id],dialog:{open:true},ensureBatchAccess:async()=>{},refresh:async()=>{},rowFile:async r=>{if(r===undefined||r.filename==='Broken file')throw Error('Damaged');return r},openedFiles:{get:f=>f},get:async()=>null,readProject:async f=>({filename:f.filename,source:{},analysis:{}}),metadata(){},isChordCatalogue:()=>false,errorText:e=>e.message,performance,hooks:{prepareLibraryBacking:async(p,stop,progress,cloud,defer)=>{visited.push(p.filename);assert(cloud);assert.equal(defer,mode==='batch');if(p.filename!=='Good song')throw Error('Needs review');return {backing:{duration:5},clearParts:async()=>{}}}},save:async p=>saved.push(p.filename)};
 await vm.runInNewContext(extract(source,'  async function checkLibrary(){','  function build(){')+';checkLibrary()',ctx);
 if(mode==='batch'){assert.deepEqual(saved,['Good song']);assert.equal(visited.length,3);assert.match(controls.libraryCheckStatus.textContent,/0 remaining of 4[\s\S]*1 updated · 3 need review[\s\S]*Broken file.*\nUnconfirmed upload.*\nInvalid tracks/);}
 else assert.equal(visited.length,1);
}
(async()=>{
 await batch('batch');await batch('pilot');
 const ctx={RUNPOD_ENDPOINT:'test',OfflineAudioContext:class{},recoveryStore:async()=>({id:'part'}),BassDialog:{confirm(){throw Error('Unexpected interruption')}}};
 const result=vm.runInNewContext(extract(html,'  async function cloudLibraryPart(','  async function prepareLibraryBacking(')+';cloudLibraryPart(null,0,1,"part","test",()=>false,true)',ctx);
 await assert.rejects(result,/previous upload in RunPod job history/);
 console.log('PASS batch continues, lists every failed song, saves successful songs, avoids retry prompts, and respects the one-song limit');
})().catch(e=>{console.error(e);process.exitCode=1;});
