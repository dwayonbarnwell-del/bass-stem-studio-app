/* Shared transforms for local analysis. Rehearsal separation runs in a dedicated worker. */
(()=>{
  'use strict';
  const fftPlans=new Map();
  function fftPlan(n){
    if(fftPlans.has(n))return fftPlans.get(n);
    const swaps=[],cos=new Float64Array(n),sin=new Float64Array(n);
    for(let i=1,j=0;i<n;i++){
      let bit=n>>1;
      for(;j&bit;bit>>=1)j^=bit;
      j^=bit;
      if(i<j)swaps.push(i,j);
    }
    for(let half=1;half<n;half*=2){
      const angle=-Math.PI/half,wr0=Math.cos(angle),wi0=Math.sin(angle);
      let wr=1,wi=0;
      for(let j=0;j<half;j++){
        cos[half+j]=wr;sin[half+j]=wi;
        const next=wr*wr0-wi*wi0;wi=wr*wi0+wi*wr0;wr=next;
      }
    }
    const plan={swaps:new Uint32Array(swaps),cos,sin};fftPlans.set(n,plan);
    return plan;
  }
  function fftInPlace(re,im){
    const n=re.length,{swaps,cos,sin}=fftPlan(n);
    for(let k=0;k<swaps.length;k+=2){
      const i=swaps[k],j=swaps[k+1];
      let q=re[i];re[i]=re[j];re[j]=q;q=im[i];im[i]=im[j];im[j]=q;
    }
    for(let half=1;half<n;half*=2){
      for(let i=0;i<n;i+=half*2){
        for(let j=0;j<half;j++){
          const u=i+j,v=u+half,wr=cos[half+j],wi=sin[half+j];
          const vr=re[v]*wr-im[v]*wi,vi=re[v]*wi+im[v]*wr;
          re[v]=re[u]-vr;im[v]=im[u]-vi;re[u]+=vr;im[u]+=vi;
        }
      }
    }
  }

  function ifftInPlace(re,im){
    for(let i=0;i<im.length;i++)im[i]=-im[i];
    fftInPlace(re,im);
    const inv=1/re.length;
    for(let i=0;i<re.length;i++){re[i]*=inv;im[i]=-im[i]*inv}
  }

  function reflectIndex(i,n){
    if(n<=1)return 0;
    if(i>=0&&i<n)return i;
    const period=2*n-2,position=((i%period)+period)%period;
    return position<n?position:period-position;
  }
  globalThis.BassStemTransforms={fftInPlace,ifftInPlace,reflectIndex};
  if(typeof document!=='undefined'){
    // Each consumer owns its worker. A failed ONNX runtime cannot be reset in place.
    const workerURL=document.currentScript?.src||'./fretflow-source/practice-stems.js?v=rc439';
    globalThis.BassStemTransforms.createClient=function(){
      let worker=null,active=null,idle=0;
      function dispose(){
        clearTimeout(idle);
        if(worker){worker.onmessage=worker.onerror=worker.onmessageerror=null;worker.terminate();worker=null;}
      }
      function release(reason){
        dispose();
        active?.(Error(reason||'Preparation cancelled.'));
      }
      function run({model,input,stem,progress,cancelled}){
        if(active)return Promise.reject(Error('Wait for the current task to finish.'));
        clearTimeout(idle);
        return new Promise((resolve,reject)=>{
          let timeout,watch,done=false;
          function finish(error,value){
            if(done)return;
            done=true;active=null;clearInterval(watch);clearTimeout(timeout);
            if(error){dispose();reject(error);return;}
            worker.onmessage=worker.onerror=worker.onmessageerror=null;
            idle=setTimeout(dispose,60000);resolve(value);
          }
          function stopped(){
            if(!done&&cancelled())finish(Error('Preparation cancelled.'));
            return done;
          }
          function start(fallback){
            if(stopped())return;
            let current,starting=true;
            const fail=reason=>{
              if(done||current!==worker||stopped())return;
              const detail=String(reason?.message||reason||'Unknown worker error').slice(0,1000);
              console.warn('Local audio '+(starting?'start':'processing')+' failed'+(fallback?' (compatibility mode)':''),detail);
              dispose();clearTimeout(timeout);
              if(starting&&!fallback){start(true);return;}
              finish(Error(starting?'Audio tools could not start. Check your connection and try again.':'Audio preparation failed. Please try again.'));
            };
            try{
              current=worker??=new Worker(workerURL);
              current.onerror=event=>{event.preventDefault?.();fail(event.message);};
              current.onmessageerror=()=>fail('The reply could not be read.');
              current.onmessage=({data})=>{
                if(done||current!==worker||stopped())return;
                if(data.error){fail(data.error);return;}
                if(starting){
                  if(!data.ready){fail('Unexpected start-up response.');return;}
                  starting=false;clearTimeout(timeout);
                  // Keep the original input intact until a working runtime has confirmed it is ready.
                  try{
                    const samples=[input.getChannelData(0).slice(),input.getChannelData(1).slice()];
                    current.postMessage({model,samples,stem},samples.map(c=>c.buffer));
                  }catch(error){fail(error);}
                }else if(data.channels)finish(null,data.channels);
                else if(data.progress!==undefined)progress(data.progress);
              };
              timeout=setTimeout(()=>fail('Start-up timed out.'),120000);
              current.postMessage({model,prepareOnly:true,fallback});
            }catch(error){current=worker;fail(error);}
          }
          active=finish;watch=setInterval(stopped,100);start(false);
        });
      }
      return {run,release};
    };
    return;
  }
  let aiSession;
  const AI_NFFT=4096,AI_HOP=1024,AI_BINS=2049,AI_CHUNK=121275,AI_PADDED=121856,AI_FRAMES=120;
  function makeDrumInput(left,right,startSample){
    const out=new Float32Array(4*AI_BINS*AI_FRAMES);
    const re=new Float32Array(AI_NFFT),im=new Float32Array(AI_NFFT);
    const scale=1/Math.sqrt(AI_NFFT);
    for(let c=0;c<2;c++){
      const sig=c===0?left:right;
      for(let t=0;t<AI_FRAMES;t++){
        const center=t*AI_HOP;
        for(let j=0;j<AI_NFFT;j++){
          const local=center+j-(AI_NFFT>>1);
          let v=0;
          {
            let srcLocal=local;
            if(srcLocal<0) srcLocal=reflectIndex(srcLocal,AI_PADDED);
            else if(srcLocal>=AI_PADDED) srcLocal=reflectIndex(srcLocal,AI_PADDED);
            if(srcLocal<AI_CHUNK){
              const gi=startSample+srcLocal;
              if(gi>=0&&gi<sig.length)v=sig[gi];
            }
          }
          re[j]=v;im[j]=0;
        }
        fftInPlace(re,im);
        const rc=c*2,ic=rc+1;
        for(let k=0;k<AI_BINS;k++){
          out[(rc*AI_BINS+k)*AI_FRAMES+t]=re[k]*scale;
          out[(ic*AI_BINS+k)*AI_FRAMES+t]=im[k]*scale;
        }
      }
    }
    return out;
  }
  async function loadModel(url,fallback=false){
    if(aiSession)return;
    const runtime='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
    if(!self.ort)importScripts(runtime+(fallback?'ort.wasm.min.js':'ort.all.min.js'));
    ort.env.wasm.wasmPaths=runtime;
    ort.env.wasm.numThreads=1;
    ort.env.wasm.proxy=false;
    const executionProviders=!fallback&&navigator.gpu?['webgpu','wasm']:['wasm'];
    aiSession=await ort.InferenceSession.create(url,{executionProviders,graphOptimizationLevel:'all'});
  }
  async function separate(samples,stem){
    const length=samples[0].length;
    const pad=AI_CHUNK-Math.floor(AI_CHUNK/2),step=Math.floor(AI_CHUNK/2),fade=Math.floor(AI_CHUNK/10),n=length+2*pad;
    const channels=[0,1].map(c=>{const a=new Float32Array(n),x=samples[c];for(let i=0;i<n;i++)a[i]=x[reflectIndex(i-pad,x.length)];return a;});
    const mixes=stem==='mixer'?[[1],[0],[2],[3]]:stem==='rehearsal'?[[0,2],[1],[3]]:stem==='practice'?[[0,2,3],[1]]:[[stem]],channelsOut=mixes.length*2;
    const output=Array.from({length:channelsOut},()=>new Float32Array(n)),weight=new Float32Array(n),starts=[];
    for(let s=0;s<n;s+=step)starts.push(s);
    const envelope=new Uint8Array(AI_CHUNK);
    for(let t=0;t<AI_FRAMES;t++){
      const offset=t*AI_HOP-AI_NFFT/2;
      for(let p=Math.max(0,offset);p<Math.min(AI_CHUNK,offset+AI_NFFT);p++)envelope[p]++;
    }
    const audio=new Float32Array(AI_CHUNK),re=new Float32Array(AI_NFFT),im=new Float32Array(AI_NFFT);
    for(let ci=0;ci<starts.length;ci++){
      self.postMessage({progress:Math.round(ci/starts.length*100)});
      const s=starts[ci];
      if(s>=pad+length)break; // This window contributes only discarded padding.
      const spec=makeDrumInput(channels[0],channels[1],s),tensor=new ort.Tensor('float32',spec,[1,4,AI_BINS,AI_FRAMES]);let result;
      try{result=await aiSession.run({[aiSession.inputNames[0]]:tensor});
        const data=result[aiSession.outputNames[0]].data;
        for(let c=0;c<channelsOut;c++){
          audio.fill(0);
          for(let t=0;t<AI_FRAMES;t++){
            for(let k=0;k<AI_BINS;k++){re[k]=0;im[k]=0;for(const part of mixes[Math.floor(c/2)]){const j=(((part*2+c%2)*AI_BINS+k)*AI_FRAMES+t)*2;re[k]+=data[j]*Math.sqrt(AI_NFFT);im[k]+=data[j+1]*Math.sqrt(AI_NFFT);}}
            for(let k=AI_BINS;k<AI_NFFT;k++){re[k]=re[AI_NFFT-k];im[k]=-im[AI_NFFT-k];}ifftInPlace(re,im);
            const offset=t*AI_HOP-AI_NFFT/2;
            for(let p=Math.max(0,offset);p<Math.min(AI_CHUNK,offset+AI_NFFT);p++)audio[p]+=re[p-offset];
          }
          for(let j=0;j<AI_CHUNK&&s+j<n;j++){
            let w=1;if(ci>0&&j<fade)w=j/fade;if(ci<starts.length-1&&j>=AI_CHUNK-fade)w=Math.min(w,(AI_CHUNK-1-j)/fade);
            const value=audio[j]/Math.max(1,envelope[j]);if(!Number.isFinite(value))throw Error('Invalid model output.');output[c][s+j]+=value*w;if(c===0)weight[s+j]+=w;
          }
        }
      }finally{tensor.dispose?.();if(result)Object.values(result).forEach(t=>t.dispose?.());}
      await new Promise(r=>setTimeout(r,0));
    }
    const rendered=output.map(channel=>channel.subarray(pad,pad+length));
    let peak=0;
    for(const data of rendered){
      for(let i=0;i<length;i++){data[i]/=Math.max(1e-6,weight[i+pad]);peak=Math.max(peak,Math.abs(data[i]));}
    }
    if(stem!=='mixer'&&stem!=='practice'&&stem!=='rehearsal'&&peak>.95){
      for(const data of rendered)for(let i=0;i<length;i++)data[i]*=.95/peak;
    }
    self.postMessage({channels:rendered},rendered.map(data=>data.buffer));
  }
  self.onmessage=async({data})=>{
    try{
      await loadModel(data.model,data.fallback);
      if(data.prepareOnly){self.postMessage({ready:true});return;}
      await separate(data.samples,data.stem);
    }
    catch(error){self.postMessage({error:error?.message||'Could not prepare the audio.'});}
  };
})();
