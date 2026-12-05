const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('index.html','utf8');
const start = html.indexOf('  async function completeBatchSong(');
const code = html.slice(start, html.indexOf('  function preparePaidBatchRestart(', start));

async function check({online, packed=false, melodyFails=false}){
  const events=[];
  let release;
  const gate = new Promise(resolve=>{release=resolve;});
  const env={
    window:{
      BassPiano:{unfinished:()=>true, analyse:async()=>{
        events.push('melody'); if(melodyFails)throw Error('Melody failed');
      }},
      BassBacking:{
        canRestore:()=>true, exportData:()=>packed?{version:2}:null,
        prepareForSong:async({batchCloud})=>{
          assert.equal(batchCloud,online);
          events.push('start mutes');await gate;events.push('finish mutes');
        }
      }
    },
    songSession:1, importedProjectFields:null, buffer:{duration:10},
    storedRunPodKey:()=>online?'test':'',navigator:{onLine:online},
    songStructure:{segments:[]},structureError:'',
    saveMelodyRecovery:async()=>{}, assertSongSession:s=>assert.equal(s,1),
    ensureSongStructure:async()=>{events.push('sections');},
    persistAnalysisRecovery:async()=>{events.push('checkpoint');}
  };
  vm.runInNewContext(code,env);
  const result=env.completeBatchSong();
  await new Promise(resolve=>setImmediate(resolve));
  if(!packed)assert(!events.includes('checkpoint'));
  release();
  if(melodyFails){await assert.rejects(result,/Melody failed/);assert(events.includes('finish mutes'));return;}
  assert(await result);
  if(packed)assert(!events.includes('start mutes'));
  else{
    assert.equal(events.indexOf('start mutes')<events.indexOf('melody'),online);
    assert(events.indexOf('finish mutes')<events.indexOf('checkpoint'));
  }
}
(async()=>{
  await check({online:true});await check({online:false});
  await check({online:true,packed:true});await check({online:true,melodyFails:true});
  console.log('PASS batch cloud overlap, device sequencing, prepared track reuse and recovery ordering.');
})().catch(error=>{console.error(error);process.exitCode=1;});
