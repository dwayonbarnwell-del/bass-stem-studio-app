/* Live microphone only. All recognition runs in the browser. */
window.BassLiveAudio=(()=>{
  let restoreSaved;
  function init({loadRecording,pausePlayer,isBusy,exportMP3,relativeNumbers=()=>false}){
    const $=id=>document.getElementById(id),dialog=$('liveAudioDialog'),player=$('liveReplay');
    const A=window.BassLiveListener,mode=$('liveVoiceMode'),keySelect=$('livePracticeKey'),trailSelect=$('liveTrailType');
    let stream=null,context=null,source=null,analyser=null,recorder=null,timer=null,generation=0,pending=false,finishing=false,importing=false;
    let ai=null,fft,timeData,detector=null,modeStart=0,latest={},manual=null,reading=false,aiReady=false,liveNote=null,scaleStamp='';
    const trails={lead:[],bass:[],chord:[]};
    const set=(e,value)=>{if(e.textContent!==value)e.textContent=value;};
    const kId=k=>k.root+':'+k.mode;
    for(const name of ['major','minor']){
      const group=document.createElement('optgroup');group.label=name==='major'?'Major':'Minor';
      for(let i=0;i<12;i++){const k=A.key(i,name);group.append(new Option(k.label,kId(k)));}
      keySelect.append(group);
    }
    let chunks=[],audioBlob=null,audioURL='',downloaded=true,recordStart=0,listenStart=0,recordEnd=0,recordName='',events=[],lastEvent=null,stopPromise=null,resolveStop=null;
    let recovering=true,exporting=false,humNotes=[];
    const state=$('liveStatus'),chord=$('liveChord'),detail=$('liveDetail'),elapsed=$('liveElapsed'),meter=$('liveLevel');
    const clock=t=>{t=Math.max(0,Math.floor(t));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')};
    function recording(){return !!recorder&&recorder.state==='recording';}
    function sync(){
      const active=!!stream,busy=pending||finishing||importing||recovering||exporting;
      $('liveListen').disabled=active||busy;
      $('liveRecord').disabled=recording()||busy||typeof MediaRecorder==='undefined';
      $('liveStop').disabled=!(active||pending)||finishing;
      $('liveSave').disabled=!audioBlob||recording()||busy;
      $('liveMP3').disabled=!audioBlob||active||busy;
      $('liveForget').disabled=!audioBlob||active||busy;
      $('liveUse').disabled=!audioBlob||active||busy;
      $('liveSaveChords').disabled=!events.length||active||busy;
      player.hidden=!audioBlob||active||finishing;
      $('liveMidi').disabled=active||busy||!humNotes.some(n=>n.end-n.start>=.08);
      $('openLiveAudio').innerHTML=recording()?'<span>Recording</span> <span>audio</span>':active?'<span>Listening</span> <span>live</span>':'<span>Live</span> <span>audio</span>';
    }
    function clearTrails(){
      for(const name of Object.keys(trails))trails[name]=[];
      $('liveHistory').replaceChildren();$('liveTrail').hidden=true;
    }
    function addTrail(name,value,t){
      if(!value)return false;
      const list=trails[name],last=list.at(-1);
      if(last?.id===value.id&&t-last.t<.34){last.t=t;return false;}
      list.push({...value,t});if(list.length>5)list.shift();return true;
    }
    const chordName=(r,k)=>r.root==null?'':A.label(r.root,k)+r.quality+(r.inversion!=null?'/'+A.label(r.inversion,k):'');
    const number=(n,k)=>A.degree(n,k,relativeNumbers());
    const chordNumber=(r,k)=>k&&r.root!=null?number(r.root,k)+(r.inversion!=null?'/'+number(r.inversion,k):''):'';
    function drawTrail(){
      const type=trailSelect.value,k=manual||latest.key;
      const rows=trails[type],container=$('liveHistory');
      $('liveTrail').hidden=!Object.values(trails).some(a=>a.length);
      container.replaceChildren();
      for(const row of rows){
        const cell=document.createElement('span'),ch=type==='chord';
        cell.textContent=ch?chordName(row,k):A.note(row.midi,k);
        const num=ch?chordNumber(row,k):number(row.midi,k);
        if(num){const label=document.createElement('small');label.textContent=num;cell.append(label);}
        container.append(cell);
      }
      container.scrollLeft=container.scrollWidth;
    }
    function updateScale(k,r){
      const alt=!manual&&r.alternative;
      const description=k?(manual?'Set':alt?'or '+alt.label:r.certain?'Likely':'Possible'):stream?'Listening…':'Auto';
      const stamp=[k?.label,description,relativeNumbers()].join('/');
      keySelect.options[1].disabled=!!manual||!r.key;
      if(stamp===scaleStamp)return false;
      scaleStamp=stamp;
      set($('liveKey'),k?k.label:'Key & scale');
      set($('liveKeyState'),description);
      const scale=$('liveScale');scale.replaceChildren();scale.hidden=!k;
      if(k){
        const parent=k.mode==='minor'&&relativeNumbers()?A.key(k.root+3,'major'):k;
        A.scale(parent).forEach((name,i)=>{
          const item=document.createElement('span');
          item.dataset.degree=String(i+1);item.textContent=name;item.setAttribute('aria-label',(i+1)+' '+name);scale.append(item);
        });
        if(parent!==k)set($('liveKeyState'),description+' · 1 = '+A.label(parent.root,parent));
      }
      return true;
    }
    function logReading(r,seconds,k){
      if(!recording())return;
      const time=Math.max(0,seconds,lastEvent?.end||0),which=mode.value;
      const pitch=which==='bass'?r.bass:which==='auto'||which==='harmony'?r.bass??r.note:r.note;
      if(liveNote)liveNote.end=time;
      if(pitch==null)liveNote=null;
      else if(pitch!==liveNote?.midi){
        liveNote={midi:pitch,start:time,end:time,nativePitch:true};humNotes.push(liveNote);
      }
      const item={chord:chordName(r,k)||'—',notes:which==='bass'?'':A.note(r.note,k),bass:A.note(r.bass,k),
        key:k?.label||'',degree:chordNumber(r,k),leadNumber:which==='bass'?'':number(r.note,k),
        bassNumber:number(r.bass,k),status:r.held?'Last chord':!k?'Listening':manual?'Key set':r.certain?'Likely key':'Possible key',
        input:which,numbering:relativeNumbers()?'Relative major':'Key',alternative:!manual&&r.alternative?.label||''};
      if(lastEvent){
        lastEvent.end=time;
        if(Object.keys(item).every(field=>lastEvent[field]===item[field]))return;
      }
      lastEvent={start:time,end:time,...item,provisional:true};events.push(lastEvent);
    }
    function render(r,now,append=true){
      latest=r;
      const k=manual||r.key,which=mode.value,solo=which==='solo',bass=which==='bass',keys=which==='keys',pitched=solo||bass||keys;
      const item=bass?r.bass:r.note,main=pitched?A.note(item,k):chordName(r,k);
      const num=pitched?number(item,k):chordNumber(r,k);
      const pair=m=>Number.isFinite(m)?A.note(m,k)+(k?' · '+number(m,k):''):'—';
      const changed=updateScale(k,r);
      const active=num.split('/')[0];
      for(const cell of $('liveScale').children){
        const lit=cell.dataset.degree===active&&(!r.held||pitched);
        if(cell.classList.contains('sounding')!==lit)cell.classList.toggle('sounding',lit);
      }
      set(chord,main||'—');
      const title=solo?'Voice pitch':bass?'Bass note':keys?'Keyboard lead':r.held?'Last chord':'Chord';
      set(detail,title+(pitched&&r.hz?' · '+Math.round(r.hz)+' Hz':''));
      const aria=title+' '+(main||'unclear');
      if(chord.getAttribute('aria-label')!==aria)chord.setAttribute('aria-label',aria);
      let info=num?'Number '+num:'';
      if(!main&&stream)info=r.quiet?'Waiting for sound':pitched?'Listening for a note':'Listening for a chord';
      else if(main&&!pitched&&!r.held&&r.confidence<.67)info=info?info+' · possible':'Possible chord';
      else if(main&&pitched&&Number.isFinite(r.cents)&&!num)info=Math.abs(r.cents)<5?'In tune':(r.cents>0?'+':'')+r.cents+' cents';
      set($('liveDegree'),info);
      $('liveParts').hidden=solo||bass;
      set($('liveLeadLabel'),keys?r.held?'Last chord':'Chord':which==='harmony'?'Top note':'Lead');
      set($('liveNotes'),keys?(chordName(r,k)||'—')+(chordNumber(r,k)?' · '+chordNumber(r,k):''):pair(r.note));
      set($('liveBassNote'),pair(r.bass));
      const warning=r.severe?'Distorted input':r.warning?'Very loud':'';
      set($('liveAIState'),warning||(stream?(aiReady?'Local + AI':'Local analysis'):''));
      if(!append){drawTrail();return;}
      const t=now/1000;
      const list=[addTrail('lead',r.note!=null&&{id:r.note,midi:r.note},t),
        addTrail('bass',r.bass!=null&&{id:r.bass,midi:r.bass},t),
        addTrail('chord',r.root!=null&&!r.held&&{id:[r.root,r.quality,r.inversion].join('/'),root:r.root,quality:r.quality,inversion:r.inversion},t)];
      if(changed||list.some(Boolean))drawTrail();
      logReading(r,(now-recordStart)/1000,k);
    }
    function tick(){
      if(!analyser||!context||reading)return;
      const now=performance.now();
      reading=true;
      try{
        analyser.getFloatTimeDomainData(timeData);analyser.getFloatFrequencyData(fft);
        const r=detector.process(timeData,fft,context.sampleRate,analyser.fftSize,context.currentTime);
        meter.value=Math.min(1,Math.sqrt(Math.max(0,r.rms)*2));
        render(r,now);
      }catch(_){
        detector.reset();state.textContent='Detection paused. Stop and listen again.';
      }finally{reading=false;}
      set(elapsed,clock((now-(recording()?recordStart:listenStart))/1000));
      if(recording()&&now-recordStart>=3600000)void stop('One hour recorded. Save this take.');
    }
    let assistContext=null,assistRun=0;
    function stopAssist(){
      assistRun++;assistContext=null;ai?.stop();ai=null;aiReady=false;
    }
    async function startAssist(){
      if(mode.value==='solo'||mode.value==='bass'){stopAssist();return;}
      if(!context||context===assistContext||!window.BassVoiceAI)return;
      const token=generation,run=++assistRun,liveContext=assistContext=context;
      const current=()=>run===assistRun&&token===generation&&context===liveContext;
      try{
        if(!window.BASS_VOICE_ASSETS)await window.BassLoadAsset('./ai-assets-rc201.js');
        if(!current())return;
        const handle=await window.BassVoiceAI.start(context,source,d=>{
          if(!current()||d.end<=modeStart||context.currentTime-d.end>.76)return;
          if(mode.value==='solo'||mode.value==='bass')return;
          const evidence=window.BassResponsiveLive.model(d,{lead:mode.value!=='harmony'});
          detector.model(d,context.currentTime,evidence);
          aiReady=true;
        },message=>{if(current()&&/could not|too long|unavailable/i.test(message))stopAssist();});
        if(!current())handle.stop();else ai=handle;
      }catch(_){if(current())stopAssist();}
    }
    function releaseMic(){
      stopAssist();
      clearInterval(timer);timer=null;
      if(stream){for(const track of stream.getTracks()){track.onended=null;track.stop();}stream=null;}
      try{source?.disconnect();analyser?.disconnect();}catch(_){}
      source=null;analyser=null;
      const old=context;context=null;if(old&&old.state!=='closed')void old.close().catch(()=>{});
      meter.value=0;set($('liveAIState'),'');
    }
    async function listen(){
      if(stream)return true;if(pending||finishing||importing||recovering||exporting)return false;
      if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){state.textContent='Open the hosted app over HTTPS to use your microphone.';return false;}
      const token=++generation;pending=true;state.textContent='Allow microphone access to start.';sync();
      let acquired=null,ctx=null;
      try{
        pausePlayer();player.pause();
        const AudioCtx=window.AudioContext||window.webkitAudioContext;
        try{ctx=new AudioCtx({sampleRate:22050});}catch(_){ctx=new AudioCtx();}
        await ctx.resume();
        acquired=await navigator.mediaDevices.getUserMedia({audio:{channelCount:{ideal:1},echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
        if(token!==generation){acquired.getTracks().forEach(t=>t.stop());await ctx.close();return false;}
        context=ctx;stream=acquired;source=context.createMediaStreamSource(stream);analyser=context.createAnalyser();
        analyser.fftSize=Math.min(32768,Math.max(4096,2**Math.round(Math.log2(context.sampleRate*.372))));
        analyser.smoothingTimeConstant=0;source.connect(analyser);
        fft=new Float32Array(analyser.frequencyBinCount);timeData=new Float32Array(analyser.fftSize);
        listenStart=performance.now();modeStart=context.currentTime;
        detector=A.create(mode.value);clearTrails();render({},listenStart,false);
        stream.getTracks().forEach(t=>{t.onended=()=>void stop('Microphone disconnected.');});
        state.textContent='';timer=setInterval(tick,50);
        startAssist();
        return token===generation;
      }catch(error){
        acquired?.getTracks().forEach(t=>t.stop());if(ctx&&ctx.state!=='closed')await ctx.close().catch(()=>{});
        if(token===generation){releaseMic();state.textContent=error.name==='NotAllowedError'?'Microphone access denied. Check browser permissions.':error.name==='NotFoundError'?'No microphone found.':'Could not open the microphone. Check your audio settings.';}
        return false;
      }finally{if(token===generation){pending=false;sync();}}
    }
    async function record(){
      if(recording()||pending||finishing||importing||recovering||exporting)return;
      if(typeof MediaRecorder==='undefined'){state.textContent='Recording is not supported in this browser. Try Chrome, Edge or Safari.';return;}
      if(audioBlob&&!downloaded&&!await BassDialog.confirm('This take has not been saved. Cancel to save it first.',{title:'Replace recording',accept:'Replace',danger:true}))return;
      if(!await listen())return;
      try{
        const types=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'];
        const type=types.find(t=>MediaRecorder.isTypeSupported(t));
        const next=new MediaRecorder(stream,type?{mimeType:type}:undefined);
        const nextChunks=[];let chunkIndex=0;
        const recoveryError=()=>{$('liveRecovery').textContent='Recovery unavailable. Save this take.';};
        const takeName='Bass_Studio_Live_'+new Date().toISOString().replace(/[:.]/g,'-');
        const recordToken=generation;pending=true;sync();
        if(recordToken!==generation||!stream){pending=false;sync();return;}
        await window.BassRecovery.begin({name:takeName,mime:next.mimeType,complete:false}).catch(recoveryError);
        if(recordToken!==generation||!stream){pending=false;sync();return;}pending=false;
        next.ondataavailable=e=>{if(e.data.size){nextChunks.push(e.data);void window.BassRecovery.chunk(chunkIndex++,e.data,takeName).catch(recoveryError);}};
        next.onerror=()=>{void stop('Recording was interrupted. Save any audio recovered below.');};
        next.onstop=()=>{
          if(!recordEnd)recordEnd=performance.now();
          releaseMic();
          if(lastEvent)lastEvent.end=Math.max(lastEvent.start,(recordEnd-recordStart)/1000);
          if(liveNote)liveNote.end=Math.max(liveNote.start,(recordEnd-recordStart)/1000);
          liveNote=null;humNotes=humNotes.filter(n=>n.end-n.start>=.08);
          const mime=next.mimeType||nextChunks[0]?.type||'application/octet-stream';
          audioBlob=nextChunks.length?new Blob(nextChunks,{type:mime}):null;
          void window.BassRecovery.finish({name:recordName,mime,complete:true,events,humNotes,duration:(recordEnd-recordStart)/1000}).catch(recoveryError);
          chunks=[];recorder=null;finishing=false;
          if(audioURL)URL.revokeObjectURL(audioURL);audioURL='';
          if(audioBlob){audioURL=URL.createObjectURL(audioBlob);player.src=audioURL;player.load();downloaded=false;}
          else{state.textContent='No audio was captured. Please try recording again.';player.removeAttribute('src');}
          sync();resolveStop?.();resolveStop=null;stopPromise=null;
        };
        next.start(1000);
        recorder=next;chunks=nextChunks;events=[];lastEvent=null;recordStart=performance.now();recordEnd=0;
        recordName=takeName;humNotes=[];liveNote=null;
        clearTrails();elapsed.textContent='0:00';state.textContent='Recording…';
        render(latest,recordStart);sync();
      }catch(error){pending=false;state.textContent='Could not start recording. Live listening is still available.';sync();}
    }
    async function stop(message='Stopped.'){
      if(finishing)return stopPromise;
      ++generation;pending=false;
      const active=recorder;
      if(active){
        recordEnd=performance.now();finishing=true;
        stopPromise=new Promise(resolve=>{resolveStop=resolve;});
        if(active.state!=='inactive')active.stop();
      }
      releaseMic();render({key:latest.key,alternative:latest.alternative,certain:latest.certain},performance.now(),false);
      state.textContent=message;sync();
      if(active)return stopPromise;
    }
    function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
    function extension(){const type=audioBlob?.type||'';return /mp4/.test(type)?'m4a':/ogg/.test(type)?'ogg':/webm/.test(type)?'webm':'audio';}
    $('openLiveAudio').onclick=()=>{dialog.showModal();dialog.scrollTop=0;render(latest,performance.now(),false);sync();};
    $('liveListen').onclick=()=>void listen();$('liveRecord').onclick=()=>void record();$('liveStop').onclick=()=>void stop();
    $('liveClose').onclick=async()=>{await stop('Stopped.');player.pause();dialog.close();};
    dialog.addEventListener('cancel',e=>{e.preventDefault();$('liveClose').click();});
    $('liveSave').onclick=()=>{if(audioBlob){download(audioBlob,recordName+'.'+extension());downloaded=true;state.textContent='Audio download started.';}};
    $('liveMP3').onclick=async()=>{
      if(!audioBlob||exporting)return;exporting=true;sync();state.textContent='Making MP3…';
      try{const blob=await exportMP3(audioBlob);download(blob,recordName+'.mp3');downloaded=true;state.textContent='MP3 download started.';}
      catch(e){state.textContent='MP3 unavailable. Save audio still works.';}finally{exporting=false;sync();}
    };
    $('liveMidi').onclick=()=>{if(humNotes.length)download(window.BassMidi(humNotes),recordName+'_Notes.mid');};
    function resetDetector(){
      if(recording()&&liveNote)liveNote.end=Math.max(liveNote.start,(performance.now()-recordStart)/1000);
      modeStart=context?.currentTime||0;
      detector=A.create(mode.value);clearTrails();liveNote=null;scaleStamp='';
      render({},performance.now(),false);
    }
    keySelect.onchange=()=>{
      const choice=keySelect.value;
      if(choice==='reset'){manual=null;keySelect.value='auto';resetDetector();return;}
      if(choice==='lock')manual=latest.key||null;
      else if(choice==='auto')manual=null;
      else{const [n,m]=choice.split(':');manual=A.key(Number(n),m);}
      keySelect.value=manual?kId(manual):'auto';
      render(latest,performance.now(),false);
    };
    trailSelect.onchange=drawTrail;
    $('liveForget').onclick=async()=>{
      if(stream||pending||finishing||importing||recovering||exporting)return;
      if(!await BassDialog.confirm('Delete this saved take from this browser? Save a copy first if you need it.',{title:'Delete recording',accept:'Delete take',danger:true}))return;recovering=true;sync();
      try{await window.BassRecovery.clear();audioBlob=null;humNotes=[];events=[];clearTrails();player.pause();player.removeAttribute('src');if(audioURL)URL.revokeObjectURL(audioURL);audioURL='';downloaded=true;state.textContent='Saved take deleted.';sync();}catch(e){state.textContent='Could not delete the saved take.';}finally{recovering=false;sync();}
    };
    $('liveSaveChords').onclick=()=>{
      if(!events.length)return;
      const quote=value=>{
        let s=String(value??'');
        if(/^[=+@\-\t\r]/.test(s))s="'"+s;
        return '"'+s.replaceAll('"','""')+'"';
      };
      const header='Start seconds,End seconds,Chord,Notes,Key,Status,Chord number,Lead number,Bass,Bass number,Input,Numbering,Other possible key';
      const rows=events.map(e=>[e.start.toFixed(3),e.end.toFixed(3),e.chord==='—'?'':e.chord,e.notes,e.key,
        e.status||'Provisional',e.degree,e.leadNumber,e.bass,e.bassNumber,e.input,e.numbering,e.alternative].map(quote).join(','));
      download(new Blob(['\uFEFF',[header,...rows].join('\r\n')],{type:'text/csv;charset=utf-8'}),recordName+'_Chords.csv');
    };
    $('liveUse').onclick=async()=>{
      if(!audioBlob||stream||importing)return;
      if(isBusy()){state.textContent='Wait for the current import or analysis to finish first.';return;}
      if(!await BassDialog.confirm('Save your current song first. Analysing this recording may upload it to your analysis service.',{title:'Load recording',accept:'Load audio'}))return;
      importing=true;sync();state.textContent='Loading recording…';
      try{player.pause();const ok=await loadRecording(new File([audioBlob],recordName+'.'+extension(),{type:audioBlob.type}));
        state.textContent=ok?'Recording loaded. Use Analyse Bass for the full analysis.':'Could not load this recording. You can still save the audio.';
        if(ok)dialog.close();
      }catch(_){state.textContent='Could not load this recording. You can still save the audio.';}
      finally{importing=false;sync();}
    };
    const modes=['auto','solo','harmony','keys','bass'];
    const selectMode=()=>{
      if(!modes.includes(mode.value))mode.value='auto';
      const solo=mode.value==='solo',bass=mode.value==='bass';
      trailSelect.value=solo||mode.value==='keys'?'lead':bass?'bass':'chord';
      for(const o of trailSelect.options)o.disabled=(solo||bass)&&o.value!==trailSelect.value;
      try{localStorage.setItem('bassLiveModeRC209',mode.value);}catch{}
      aiReady=false;
      resetDetector();
      if(stream)startAssist();
    };
    try{const saved=localStorage.getItem('bassLiveModeRC209');if(modes.includes(saved))mode.value=saved;}catch{}
    mode.onchange=selectMode;selectMode();
    window.addEventListener('beforeunload',e=>{if(recording()||finishing||(audioBlob&&!downloaded)){e.preventDefault();e.returnValue='';}});
    window.addEventListener('pagehide',()=>void stop('Microphone off.'));
    restoreSaved=async saved=>{
      if(stream||pending||finishing||importing||recovering||exporting)throw Error('Stop live audio first.');
      if(!(saved.blob instanceof Blob)||!saved.blob.size)throw Error('No audio in this recovery copy.');
      recovering=true;sync();try{
        const {blob,...meta}=saved;await BassRecovery.replace(meta,blob);
        player.pause();if(audioURL)URL.revokeObjectURL(audioURL);audioBlob=blob;recordName=saved.name;events=saved.events||[];humNotes=saved.humNotes||[];audioURL=URL.createObjectURL(blob);player.src=audioURL;player.load();downloaded=false;elapsed.textContent=clock(saved.duration||0);state.textContent='Recording restored. Open Live audio to play or save.';
      }finally{recovering=false;sync();}
    };
    void window.BassRecovery.restore().then(saved=>{
      if(!saved)return;audioBlob=saved.blob;recordName=saved.name;events=saved.events||[];humNotes=saved.humNotes||[];
      audioURL=URL.createObjectURL(audioBlob);player.src=audioURL;player.load();downloaded=false;
      elapsed.textContent=clock(saved.duration||0);state.textContent=saved.complete?'Recording restored.':'Interrupted take recovered. Check playback.';
      $('openLiveAudio').innerHTML='<span>Recovered</span> <span>audio</span>';
    }).catch(()=>{$('liveRecovery').textContent='Recovery unavailable. Save your recording.';}).finally(()=>{recovering=false;sync();});
    sync();
  }
  return Object.freeze({init,restoreSaved:s=>restoreSaved(s)});
})();
