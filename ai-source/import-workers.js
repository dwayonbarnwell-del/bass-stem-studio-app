/* Independent cloud jobs share two places across the current Studio tab. */
window.BassImportWorkers=(()=>{
  'use strict';
  const limit=2,waiting=[];
  let active=0;
  function release(){
    const next=waiting.shift();
    if(next)next(release);
    else active--;
  }
  function acquire(){
    if(active<limit){active++;return Promise.resolve(release);}
    return new Promise(resolve=>waiting.push(resolve));
  }
  async function run(task){
    const done=await acquire();
    try{return await task();}finally{done();}
  }
  async function mapInOrder(items,process,concurrency=limit){
    const results=new Array(items.length);
    let next=0,failed=false,failure;
    async function take(){
      while(!failed&&next<items.length){
        const index=next++;
        try{results[index]=await process(items[index],index);}
        catch(error){if(!failed){failed=true;failure=error;}}
      }
    }
    const count=Math.min(items.length,limit,concurrency);
    await Promise.all(Array.from({length:count},take));
    if(failed)throw failure;
    return results;
  }
  return {acquire,run,mapInOrder};
})();
