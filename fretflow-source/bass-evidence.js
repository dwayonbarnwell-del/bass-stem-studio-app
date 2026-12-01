/* Screen local bass-stem estimates for keyboard-like tone before showing notes.
   Harmonic and detuning weights fitted on licensed NSynth and sampled instrument tones.
   Benchmark sources and limitations are recorded in BASS_KEYBOARD_BENCHMARK_RC315.md. */
window.BassNoteEvidence=(()=>{
  'use strict';
  const sampleRate=8000, fftLength=8192;
  const harmonicWeights=[1.659960, 1.159371, 0.756902, 1.164829, 0.747770, -0.010480, -1.682895, 0.463790, -0.673840, 0.592077, 0.916001, -0.788090];
  const detuningWeights=[0.030809, 0.011423, -0.015963, -0.013471, 0.004067, -0.012527, -0.000327, -0.001338, -0.004494, -0.016826, -0.006239];
  const bias=1.431527;
  const threshold=0;

  const verifiedPluck=Symbol('verified bass pluck');

  function supportsBass(source,note,confirmation){
    if(confirmation===verifiedPluck)return true;
    const start=note.start+.015,end=Math.min(note.start+.205,note.end+.025,source.duration);
    const count=Math.floor((end-start)*sampleRate);
    if(count<300)return false;
    const left=source.getChannelData(0);
    const right=source.numberOfChannels>1?source.getChannelData(1):left;
    const step=source.sampleRate/sampleRate;
    const real=new Float64Array(fftLength),imag=new Float64Array(fftLength);
    for(let i=0;i<count;i++){
      const first=Math.floor(start*source.sampleRate+i*step);
      const stop=Math.max(first+1,Math.floor(start*source.sampleRate+(i+1)*step));
      let sum=0;
      for(let j=first;j<stop;j++)sum+=(left[j]||0)+(right[j]||0);
      const taper=.5-.5*Math.cos(2*Math.PI*i/(count-1));
      real[i]=sum*taper/(2*(stop-first));
    }
    window.BassStemTransforms.fftInPlace(real,imag);

    const pitch=440*2**((note.midi-69)/12),levels=[],frequencies=[];
    const amplitude=k=>Math.hypot(real[k],imag[k]);
    for(let h=1;h<=harmonicWeights.length;h++){
      const expected=pitch*h*fftLength/sampleRate;
      const low=Math.round(expected*.97),high=Math.round(expected*(h===1?1.03:1.08));
      let peak=low;
      for(let k=low+1;k<=high;k++)if(amplitude(k)>amplitude(peak))peak=k;
      const level=amplitude(peak);
      const l=Math.log(Math.max(1e-12,amplitude(peak-1)));
      const c=Math.log(Math.max(1e-12,level));
      const r=Math.log(Math.max(1e-12,amplitude(peak+1)));
      const bend=l-2*c+r;
      const offset=bend?Math.max(-.5,Math.min(.5,(l-r)/(2*bend))):0;
      levels.push(level);
      frequencies.push((peak+offset)*sampleRate/(fftLength*h));
    }
    const strongest=Math.max(...levels);
    if(strongest<=1e-8)return false;

    let score=bias;
    for(let i=0;i<levels.length;i++){
      const relative=levels[i]/strongest;
      score+=harmonicWeights[i]*Math.log10(Math.max(.005,relative));
      if(i<2||relative<=.04)continue;
      const cents=1200*Math.log2(frequencies[i]/frequencies[0]);
      if(Math.abs(cents)<90)score+=detuningWeights[i-2]*Math.max(-40,Math.min(45,cents));
    }
    return score>=threshold;
  }

  // Measure the attack separately from the ringing notes underneath it.
  function spectrumReader(audio,seconds,size){
    const rate=Math.min(11025,audio.sampleRate),scale=audio.sampleRate/rate;
    const length=Math.min(size,Math.round(rate*seconds)),taper=Float64Array.from({length},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(length-1)));
    const left=audio.getChannelData(0),right=audio.numberOfChannels>1?audio.getChannelData(1):left;
    const real=new Float64Array(size),imag=new Float64Array(size);
    const bins=Math.min(size/2,Math.ceil(3200*size/rate));
    function read(time,out){
      imag.fill(0);real.fill(0,length);
      const first=time*audio.sampleRate-(length-1)*scale/2;
      for(let j=0;j<length;j++){
        const at=first+j*scale,i=Math.floor(at),fraction=at-i;
        const a=((left[i]||0)+(right[i]||0))/2,b=((left[i+1]||0)+(right[i+1]||0))/2;
        real[j]=taper[j]*(a+(b-a)*fraction);
      }
      window.BassStemTransforms.fftInPlace(real,imag);
      for(let k=0;k<bins;k++)out[k]=Math.hypot(real[k],imag[k])*(22050/rate);
    }
    return {read,bins,binHz:rate/size};
  }

  async function pluckTimes(audio,current){
    const reader=spectrumReader(audio,.020,512),bins=reader.bins;
    const level=new Float64Array(bins),history=[new Float64Array(bins),new Float64Array(bins)];
    const hop=.01,count=Math.ceil(audio.duration/hop),flux=new Float32Array(count);
    const first=Math.ceil(60/reader.binHz),last=Math.min(bins,Math.ceil(3000/reader.binHz));
    for(let i=0;i<count;i++){
      if(i%96===0){await new Promise(resolve=>setTimeout(resolve,0));if(!current())return [];}
      reader.read(i*hop,level);let change=0;
      const old=history[i%2];
      for(let k=first;k<last;k++){
        const log=Math.log1p(4*level[k]);change+=Math.max(0,log-old[k]);old[k]=log;
      }
      if(i>=2)flux[i]=change/(last-first);
    }
    const peaks=[{time:0,flux:0}];
    for(let i=2;i+1<count;i++){
      if(flux[i]<.10||flux[i]<flux[i-1]||flux[i]<=flux[i+1])continue;
      let edge=i;
      while(edge>Math.max(0,i-2)&&flux[edge-1]>.28*flux[i])edge--;
      const time=Math.max(0,(i+edge)*.5*hop-.008),previous=peaks[peaks.length-1];
      if(time-previous.time<.07){
        if(flux[i]>previous.flux)peaks[peaks.length-1]={time,flux:flux[i]};
      }else peaks.push({time,flux:flux[i]});
    }
    return peaks;
  }

  function harmonicPitch(level,binHz){
    const votes=new Float64Array(74),inside=new Float64Array(74),odd=new Float64Array(74),partialCount=new Uint8Array(74);
    let max=0,total=0;
    const first=Math.max(2,Math.floor(26/binHz)),last=Math.min(level.length-2,Math.floor(2500/binHz));
    for(let k=first;k<=last;k++)max=Math.max(max,level[k]);
    for(let k=first;k<=last;k++){
      const weight=level[k];if(weight<=0||weight<max*.045||weight<=level[k-1]||weight<level[k+1])continue;
      const l=Math.log(level[k-1]+1e-10),r=Math.log(level[k+1]+1e-10),c=Math.log(weight+1e-10);
      const offset=Math.max(-.5,Math.min(.5,.5*(l-r)/(l+r-2*c||1)));
      const hz=(k+offset)*binHz;total+=weight;
      for(let h=1;h<=12;h++){
        const pitch=69+12*Math.log2(hz/(440*h)),midi=Math.round(pitch);
        if(midi<23)break;
        if(midi>73||Math.abs(pitch-midi)>.46)continue;
        votes[midi]+=weight/h**.55;inside[midi]+=weight;
        partialCount[midi]++;if(h<=5&&h%2)odd[midi]+=weight;
      }
    }
    let midi=23;
    for(let m=24;m<votes.length;m++)if(votes[m]>votes[midi])midi=m;
    const plausible=[];
    for(let m=23;m<=73;m++)if(total&&inside[m]>.44*total&&votes[m]>.54*votes[midi]&&
      partialCount[m]>=2&&odd[m]>.13*inside[m])plausible.push(m);
    return {midi,purity:total?inside[midi]/total:0,peak:max,partials:partialCount[midi],plausible};
  }

  async function readPlucks(audio,current){
    const peaks=await pluckTimes(audio,current);
    const reader=spectrumReader(audio,.064,2048),temp=new Float64Array(reader.bins);
    const ringing=new Float64Array(reader.bins),attack=new Float64Array(reader.bins),events=[];
    for(let i=0;i<peaks.length;i++){
      if(i%24===0){await new Promise(resolve=>setTimeout(resolve,0));if(!current())return [];}
      const {time,flux}=peaks[i],end=peaks[i+1]?.time??audio.duration;
      if(end-time<.055||flux<.23)continue;
      ringing.fill(0);
      const first=time+.028,last=Math.min(time+.125,end-.008);
      for(let sample=0;sample<3;sample++){
        reader.read(first+(last-first)*sample/2,temp);
        for(let bin=0;bin<temp.length;bin++)ringing[bin]+=temp[bin]/3;
      }
      reader.read(time-.033,temp);
      for(let bin=0;bin<temp.length;bin++)attack[bin]=Math.max(0,ringing[bin]-.85*temp[bin]);
      const onset=harmonicPitch(attack,reader.binHz),sustain=harmonicPitch(ringing,reader.binHz);
      events.push({time,end,flux,onset,sustain,anchor:onset.midi===sustain.midi&&onset.midi<=49&&onset.purity>.65&&sustain.purity>.61&&flux>.34&&onset.peak>3});
    }
    return events;
  }

  // Keep a continuous semitone bend as one note when neither change was replucked.
  async function joinedBends(notes,plucks,audio,current,exposed){
    const out=[];let attackIndex=0;
    const hz=m=>440*2**((m-69)/12),stride=Math.max(1,Math.floor(audio.sampleRate/4000)),rate=audio.sampleRate/stride;
    const left=audio.getChannelData(0),right=audio.numberOfChannels>1?audio.getChannelData(1):left;
    for(let i=0;i<notes.length;i++){
      if(i%40===0){await new Promise(resolve=>setTimeout(resolve,0));if(!current())return notes;}
      const first=notes[i],mid=notes[i+1],last=notes[i+2];
      if(!last||!exposed(first.start)||first.manual||mid.manual||last.manual||first.midi!==last.midi||Math.abs(mid.midi-first.midi)!==1||mid.end-mid.start>.24||
            mid.start-first.end>.034||last.start-mid.end>.034||last.end-first.start>.85){out.push(first);continue;}
      while(attackIndex<plucks.length&&plucks[attackIndex].time<mid.start-.045)attackIndex++;
      let fresh=false;
      for(let j=attackIndex;j<plucks.length&&plucks[j].time<last.start+.045;j++){
        if(plucks[j].flux>.35&&(Math.abs(plucks[j].time-mid.start)<.045||Math.abs(plucks[j].time-last.start)<.045))fresh=true;
      }
      if(fresh){out.push(first);continue;}
      const frame=new Float32Array(Math.ceil(rate*Math.max(.046,3.5/hz(first.midi))));
      const trace=[];const sign=Math.sign(mid.midi-first.midi);
      for(let t=Math.max(first.start+.025,mid.start-.1);t<Math.min(last.end,last.start+.15);t+=.0125){
        const offset=Math.round((t-frame.length/(2*rate))*audio.sampleRate);
        if(offset<0||offset+frame.length*stride>=audio.length)continue;
        for(let k=0;k<frame.length;k++)frame[k]=(left[offset+k*stride]+right[offset+k*stride])/2;
        const pitch=window.BassPracticeDSP.pitch(frame,rate,28);
        if(!pitch||pitch.confidence<.88)continue;
        trace.push((pitch.midi+pitch.cents/100-first.midi)*sign);
      }
      const top=trace.indexOf(Math.max(...trace));
      const rising=trace.slice(0,top),falling=trace.slice(top+1);
      const between=values=>values.filter(v=>v>.20&&v<.78).length>=2;
      if(top>=3&&trace[top]>.6&&trace[top]<1.65&&trace.length-top>=4&&between(rising)&&between(falling)&&
            rising.some(v=>v<.4)&&falling.some(v=>v<.4)){
        out.push({...first,end:last.end});i+=2;
      }else out.push(first);
    }
    return out;
  }

  async function reviewPlucks(audio,notes,raw,current,filter){
    if(!current()||!notes.length||!raw.length||notes.some(note=>note.manual))return notes;
    const result=notes.slice(),extra=[];
    const reader=spectrumReader(audio,.064,2048),spectrum=new Float64Array(reader.bins);
    const clean=new Uint32Array(Math.ceil(audio.duration/.15)+1);
    const audible=new Uint32Array(clean.length);
    for(let i=1;i<clean.length;i++){
      if(i%32===0){await new Promise(resolve=>setTimeout(resolve,0));if(!current())return notes;}
      reader.read((i-.5)*.15,spectrum);
      const tone=harmonicPitch(spectrum,reader.binHz);
      audible[i]=audible[i-1]+(tone.peak>.8?1:0);
      clean[i]=clean[i-1]+(tone.peak>.8&&tone.midi<49&&tone.purity>.86?1:0);
    }
    function exposed(time){
      const low=Math.max(0,Math.floor((time-3)/.15)),high=Math.min(clean.length-1,Math.ceil((time+3)/.15));
      const wideLow=Math.max(0,low-30),wideHigh=Math.min(clean.length-1,high+30);
      const phrase=clean[wideHigh]-clean[wideLow]>.12*(audible[wideHigh]-audible[wideLow]);
      return clean[high]-clean[low]>=Math.max(3,(phrase?.08:.15)*(audible[high]-audible[low]));
    }
    let hasCleanPassage=false;
    for(let i=0;i<clean.length;i++)if(exposed(i*.15)){hasCleanPassage=true;break;}
    if(!hasCleanPassage)return notes;
    const plucks=await readPlucks(audio,current);
    if(!current()||!plucks.length)return notes;
    let phraseIndex=0,rawIndex=0,noteIndex=0,anchorIndex=0;
    for(let i=0;i<plucks.length;i++){
      if(i%40===0){await new Promise(resolve=>setTimeout(resolve,0));if(!current())return notes;}
      const {time,end,flux,onset,sustain}=plucks[i];
      if(!exposed(time))continue;
      while(anchorIndex<notes.length&&notes[anchorIndex].start<time-4)anchorIndex++;
      let fixed=null,movement=false,known=0;
      for(let j=anchorIndex;j<notes.length&&notes[j].start<=time+4;j++){
        known++;if(fixed!==null&&fixed!==notes[j].midi)movement=true;
        fixed=notes[j].midi;
      }
      if(!movement&&(known<3||sustain.partials<3||onset.partials<3))continue;
      if(flux<.26)continue;
      while(phraseIndex<plucks.length&&plucks[phraseIndex].time<time-2.6)phraseIndex++;
      const peaks=[];let firstPitch=null,varied=false;
      for(let j=phraseIndex;j<plucks.length&&plucks[j].time<=time+2.6;j++){
        const p=plucks[j];if(!p.anchor)continue;
        peaks.push(p.onset.peak);
        if(firstPitch===null)firstPitch=p.onset.midi;else if(p.onset.midi!==firstPitch)varied=true;
      }
      if(peaks.length<2||(!varied&&known<3))continue;
      peaks.sort((a,b)=>a-b);
      if(onset.peak<Math.max(2,.24*peaks[Math.floor((peaks.length-1)*.7)]))continue;
      while(rawIndex<raw.length&&raw[rawIndex].start<time-.09)rawIndex++;
      let match=null,corroborated=null;
      for(let j=rawIndex;j<raw.length&&raw[j].start<=time+.09;j++){
        const n=raw[j],distance=Math.abs(n.start-time);
        if((n.midi===onset.midi||n.midi===sustain.midi)&&(!match||distance<Math.abs(match.start-time)))match=n;
        if(distance<.065&&onset.plausible.includes(n.midi)&&sustain.plausible.includes(n.midi))corroborated=n;
      }
      let midi;
      if(corroborated&&flux>.54&&(onset.midi<52||onset.purity<.8))midi=corroborated.midi;
      else if(Math.min(onset.purity,sustain.purity)<.46)continue;
      else if(match)midi=match.midi;
      else if(onset.purity>.73&&flux>.47&&(onset.midi===sustain.midi||onset.midi>=50&&onset.purity>.82))midi=onset.midi;
      else continue;
      while(noteIndex<result.length&&result[noteIndex].start<time-.105)noteIndex++;
      let nearby=-1,occupied=false;
      for(let j=noteIndex;j<result.length&&result[j].start<=time+.105;j++){
        const d=Math.abs(result[j].start-time);if(d<.060)occupied=true;
        if(result[j].midi===midi&&(nearby<0||d<Math.abs(result[nearby].start-time)))nearby=j;
      }
      if(nearby>=0){
        const n=result[nearby];
        if(!n.manual&&Math.abs(n.start-time)>.032&&(onset.purity>.8||match)&&flux>.4&&time<n.end-.035&&
          (!nearby||result[nearby-1].end<=time))result[nearby]={...n,start:time};
        continue;
      }
      if(occupied)continue;
      const stop=Math.min(end,match&&match.end>time+.05?match.end:time+.25);
      if(stop-time<.052)continue;
      const note={start:time,end:stop,midi,source:'estimated-bass-stem'};
      if(filter(note,verifiedPluck))extra.push(note);
    }
    if(!extra.length)return joinedBends(result,plucks,audio,current,exposed);
    const additions=new Set(extra);
    const combined=[...result,...extra].sort((a,b)=>a.start-b.start);
    const trimmed=combined.flatMap((n,i)=>{
      const next=combined[i+1];
      if(!next||n.end<=next.start||(!additions.has(n)&&!additions.has(next)))return [n];
      return next.start-n.start>=.035?[{...n,end:next.start}]:[];
    });
    return joinedBends(trimmed,plucks,audio,current,exposed);
  }

  async function reviewStemPlucks(audio, notes, raw, current, filter) {
    const checked = await reviewPlucks(audio, notes, raw, current, filter);
    if (!current() || !window.BassPluckReview) return checked;
    return window.BassPluckReview.review(audio, checked, raw, current, note => filter(note, verifiedPluck));
  }
  return {supportsBass, reviewPlucks: reviewStemPlucks};
})();
