/* RC254: automatic, on-device missing-chord suggestions. Never contacts RunPod. */
(()=>{
'use strict';
const FFT_SIZE=8192, SAMPLE_RATE=11025, STEP=.25, NEARBY_FRAMES=2, SOURCE='on-device-chord-recovery-v1';
const NAMES=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const SHORT_FFT=2048, SHORT_STEP=STEP/4, MIN_SHORT_FRAMES=4;
// Pack even and odd samples into one half-length complex transform.
// Only the positive frequency bins used for musical evidence are unpacked.
function transformPlan(size){
 const half=size>>1,bits=Math.log2(half),bitReversed=new Uint16Array(half);
 const windowValues=new Float64Array(size),cos=new Float64Array(half),sin=new Float64Array(half);
 for(let i=0;i<half;i++){
  let value=i,reversed=0;
  for(let bit=0;bit<bits;bit++){reversed=(reversed<<1)|(value&1);value>>=1;}
  bitReversed[i]=reversed;
  cos[i]=Math.cos(2*Math.PI*i/size);sin[i]=Math.sin(2*Math.PI*i/size);
 }
 for(let i=0;i<size;i++)windowValues[i]=.5-.5*Math.cos(2*Math.PI*i/(size-1));
 const bins=Math.ceil(2260*size/SAMPLE_RATE)+3;
 return {bitReversed,windowValues,cos,sin,real:new Float64Array(half),imag:new Float64Array(half),
  power:new Float64Array(bins),levels:new Float32Array(bins)};
}
const longPlan=transformPlan(FFT_SIZE),shortPlan=transformPlan(SHORT_FFT);
function powerSpectrum(samples,plan){
 const {bitReversed,windowValues,real,imag,cos,sin,power}=plan;
 const half=real.length;
 for(let i=0;i<half;i++){
  const target=bitReversed[i],j=i+i;
  real[target]=samples[j]*windowValues[j];imag[target]=samples[j+1]*windowValues[j+1];
 }
 // Two radix-2 stages per pass keep the intermediate sums in registers.
 let width=4;
 if((Math.log2(half)&1)!==0){
  for(let i=0;i<half;i+=2){
   const a=real[i],u=imag[i],b=real[i+1],v=imag[i+1];
   real[i]=a+b;imag[i]=u+v;real[i+1]=a-b;imag[i+1]=u-v;
  }
  width=8;
 }
 for(;width<=half;width*=4){
  const step=samples.length/width,span=width>>2;
  for(let base=0;base<half;base+=width){
   for(let a=base,k=0;a<base+span;a++,k+=step){
    const b=a+span,c=b+span,d=c+span;
    const x=cos[k],y=sin[k],xx=cos[k+k],yy=sin[k+k];
    const br=xx*real[b]+yy*imag[b],bi=xx*imag[b]-yy*real[b];
    const dr=xx*real[d]+yy*imag[d],di=xx*imag[d]-yy*real[d];
    const ar=real[a]+br,ai=imag[a]+bi,er=real[a]-br,ei=imag[a]-bi;
    const cr=real[c]+dr,ci=imag[c]+di,fr=real[c]-dr,fi=imag[c]-di;
    const xr=x*cr+y*ci,xi=x*ci-y*cr,yr=x*fi-y*fr,yi=-x*fr-y*fi;
    real[a]=ar+xr;imag[a]=ai+xi;real[c]=ar-xr;imag[c]=ai-xi;
    real[b]=er+yr;imag[b]=ei+yi;real[d]=er-yr;imag[d]=ei-yi;
   }
  }
 }
 power[0]=(real[0]+imag[0])**2;
 for(let k=1;k<power.length;k++){
  const a=real[k],b=real[half-k],u=imag[k],v=imag[half-k];
  const r=a+b+cos[k]*(u+v)-sin[k]*(a-b),q=u-v-sin[k]*(u+v)-cos[k]*(a-b);
  power[k]=.25*(r*r+q*q);
 }
 return power;
}
// Share Live Audio's simultaneous chord scoring. The worker and foreground
// fallback use the same local script. Basic gap filling can run independently.
const inWorker=typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope;
if(!globalThis.BassLiveListener){
 try{
  if(inWorker)importScripts('./live-listener-rc446.js?v=rc449');
  else if(typeof module!=='undefined'&&module.exports)require('./live-listener-rc446.js');
 }catch(_){}
}
const listener=globalThis.BassLiveListener;
const SUFFIX={maj:'',min:'m','7':'7',maj7:'M7',min7:'m7',sus2:'sus2',sus4:'sus4',dim:'dim',min7b5:'m7b5',aug:'aug'};
const qualityName={'':'maj',m:'min',m7:'min7',m7b5:'min7b5'};
function voicing(power,levels,tune,focus,row,room){
 if(!listener)return null;
 const normal=1/(FFT_SIZE*FFT_SIZE);
 for(let i=0;i<power.length;i++)levels[i]=10*Math.log10(power[i]*normal+1e-18);
 const offset=focus>.55&&Math.abs(tune)<.445?tune:0;
 let s=listener.spectrum(levels,SAMPLE_RATE,FFT_SIZE,offset);
 // Suppress only a sustained, precisely spaced family of mains peaks.
 if(s.mains){
  if(s.mains!==room.hz)room.frames=0;
  room.hz=s.mains;room.frames=Math.min(room.frames+1,12);
 }else room.frames=Math.max(0,room.frames-1);
 if(room.frames>=5)s=listener.spectrum(levels,SAMPLE_RATE,FFT_SIZE,offset,room.hz);
 let max=0,count=0;
 for(let pc=0;pc<12;pc++)max=Math.max(max,s.chroma[pc]);
 for(let pc=0;pc<12;pc++)if(s.chroma[pc]>=max*.185&&s.chroma[pc]>.05)count++;
 row.sparse=s.concentration>.54&&count<3;

 if(s.mono>.965||s.concentration<.20||s.tones.length<3)return null;
 const bass=s.base&&s.base.confidence>.3?s.base.midi%12:null;
 const v=listener.rank(s.chroma,bass,null);
 if(!v||v.share<.70||v.floor<.32||v.margin<.036||v.confidence<.69)return null;
 const quality=qualityName[v.quality]||v.quality;
 if(!Object.hasOwn(SUFFIX,quality))return null;
 // A slash needs a strong, distinct low chord tone. Ignore a passing non-chord pitch.
 const bassPc=bass!==v.root&&v.pcs.includes(bass)&&s.base.confidence>.46?bass:null;
 return {rootPc:v.root,quality,bassPc,score:v.confidence,clarity:s.concentration*v.share};
}
const sameShape=(a,b)=>!!a&&!!b&&a.rootPc===b.rootPc&&a.quality===b.quality;
function stableVoicings(evidence,duration){
 const runs=[];
 for(let i=0;i<evidence.length;){
  const v=evidence[i].voicing;
  if(!v){i++;continue;}
  let end=i+1,agree=0,clarity=0,peak=0,bassPc=null;
  const counts=new Uint16Array(12);
  for(let j=i;j<evidence.length;j++){
   const w=evidence[j].voicing;
   if(!sameShape(v,w)){
    if(!w&&sameShape(v,evidence[j+1]?.voicing))continue;
    break;
   }
   agree++;clarity+=w.clarity;end=j+1;
   if(w.bassPc!=null&&++counts[w.bassPc]>peak){bassPc=w.bassPc;peak=counts[bassPc];}
  }
  // Brief changes need especially clean simultaneous tones. A single
  // moving bass note cannot change the name of the whole voicing.
  const strength=clarity/agree;
  if(agree>=2&&agree>=(end-i)*.65&&strength>=(agree===2?.69:agree===3?.48:.34)){
   const inv=peak>=2&&peak>=agree*.60&&strength>.55?bassPc:null;
   runs.push({rootPc:v.rootPc,quality:v.quality,bassPc:inv,score:v.score,clear:strength>.66,start:i*STEP,end:Math.min(duration,end*STEP)});
  }
  i=end;
 }
 return runs;
}
function lacksHarmony(piece,evidence){
 const first=Math.max(0,Math.ceil(piece.start/STEP-.5)),end=Math.min(evidence.length,Math.ceil(piece.end/STEP-.5));
 if(first===end&&piece.shortChange)return !!(evidence[first]?.sparse&&evidence[first-1]?.sparse);
 let few=0,complete=0;
 for(let j=first;j<end;j++){
  if(evidence[j].sparse)few++;
  if(evidence[j].voicing)complete++;
 }
 return end>first&&few>=(end-first)*.5&&complete<=Math.max(1,(end-first)*.3);
}
// Keep playback untouched. Avoid cancelling the useful signal when the
// source was recorded in opposite polarity on two microphone channels.
function analysisChannels(buffer){
 if(!buffer.numberOfChannels)return [];
 const a=buffer.getChannelData(0);
 if(buffer.numberOfChannels===1)return [a];
 const b=buffer.getChannelData(1);
 if(a===b)return [a];
 const stride=Math.max(1,Math.floor(a.length/8192));
 let left=0,right=0,cross=0;
 for(let i=0;i<a.length;i+=stride){left+=a[i]*a[i];right+=b[i]*b[i];cross+=a[i]*b[i];}
 if(left+right>0&&2*cross<-.65*(left+right))return left>=right?[a]:[b];
 return [a,b];
}
function keySpectrum(){
 const plan=transformPlan(4096);
 return frame=>powerSpectrum(frame,plan);
}
// Frequency bounds equivalent to the cent tolerances used below.
const separateRatio=2**(.38/12),soloRatio=2**(.32/12),partialRatio=2**(.3/12);
function extractChroma(samples,lowChroma,fullChroma,room){
 const size=samples.length,short=size===SHORT_FFT,plan=short?shortPlan:longPlan;
 const powers=powerSpectrum(samples,plan),chroma=new Float64Array(12);
 const peakRows=[];let strongest=0,x=0,y=0,totalWeight=0,hum=0;
 const minBin=Math.ceil((short?42:60)*size/SAMPLE_RATE),maxBin=Math.floor((short?1530:1250)*size/SAMPLE_RATE);
 for(let bin=minBin;bin<=maxBin;bin++){
  const magnitude=powers[bin];
  if(magnitude>strongest)strongest=magnitude;
 }
 if(strongest<1e-6)return chroma;
 if(!short){
  let bassPower=0;
  for(let k=Math.ceil(28*size/SAMPLE_RATE);k<=Math.floor(108*size/SAMPLE_RATE);k++)bassPower=Math.max(bassPower,powers[k]);
  chroma.bassPresent=bassPower>strongest*.08;
 }
 for(let bin=minBin;bin<=maxBin;bin++){
  const power=powers[bin];
  if(power<strongest*(short?.0016:.006) || power<powers[bin-1] || power<powers[bin+1])continue;
  const left=Math.log(powers[bin-1]+1e-12);
  const right=Math.log(powers[bin+1]+1e-12);
  const centre=Math.log(power),denominator=left-2*centre+right;
  const offset=denominator?Math.max(-.5,Math.min(.5,(left-right)/(2*denominator))):0;
  const frequency=(bin+offset)*SAMPLE_RATE/size,midiFloat=69+12*Math.log2(frequency/440),midi=Math.round(midiFloat);
  if(!short&&midi>=38){
   const weight=(power/strongest)**.625;
   totalWeight+=weight;x+=weight*Math.cos(2*Math.PI*midiFloat);y+=weight*Math.sin(2*Math.PI*midiFloat);
   if(frequency<361&&[50,60].some(f=>Math.abs(frequency-f*Math.round(frequency/f))<.94))hum+=weight;
  }
  if(Math.abs(midiFloat-midi)>.34||midi<(short?28:36)||midi>90)continue;
  peakRows.push({frequency,midi,weight:Math.sqrt(short?power:power/strongest)});
 }
 if(totalWeight){
  chroma.x=x/totalWeight;chroma.y=y/totalWeight;chroma.hum=hum/totalWeight;
  chroma.voicing=voicing(powers,plan.levels,Math.atan2(y,x)/(2*Math.PI),Math.hypot(x,y)/totalWeight,chroma,room);
 }
 // A single bass note and its overtones can outline a major chord. Apply
 // the bass reduction only when a separate pitch is present in the frame.
 const bass=short?null:peakRows.find(peak=>peak.midi<55&&peak.weight>.22);
 const independentVoices=!short&&(!bass||peakRows.some(peak=>{
  if(peak.midi<48||peak.weight<.04)return false;
  const ratio=peak.frequency/bass.frequency,harmonic=Math.max(1,Math.round(ratio));
  return ratio>harmonic*separateRatio||ratio<harmonic/separateRatio;
 }));
 // A low string can produce the root, third and fifth as overtones. A
 // separate piano voice must add energy beyond that single harmonic series.
 let fundamental=null;
 for(let k=Math.ceil(27*size/SAMPLE_RATE);short&&k<=Math.floor(1530*size/SAMPLE_RATE);k++){
  const power=powers[k];
  if(power<strongest*.08||power<=powers[k-1]||power<powers[k+1])continue;
  const l=Math.log(powers[k-1]+1e-12),c=Math.log(power),r=Math.log(powers[k+1]+1e-12);
  const offset=Math.max(-.5,Math.min(.5,.5*(l-r)/(l+r-2*c||1)));
  fundamental={hz:(k+offset)*SAMPLE_RATE/size,level:Math.sqrt(short?power:power/strongest)};
  break;
 }
 if(fundamental&&peakRows.length>=1){
  let total=0,unexplained=0;
  for(const row of peakRows){
   const ratio=row.frequency/fundamental.hz,h=Math.max(1,Math.round(ratio));
   const fits=h<=24&&ratio<h*soloRatio&&ratio>h/soloRatio;
   total+=row.weight;
   unexplained+=fits?Math.max(0,row.weight-1.8*fundamental.level/Math.sqrt(h)):row.weight;
  }
  chroma.singlePitch=unexplained<.081*total;
 }
 for(const row of peakRows){
  if(short&&(row.midi<48||row.midi>85))continue;
  let overtone=0;
  for(const lower of peakRows){
   if(lower.frequency>=row.frequency/1.7)break;
   const ratio=row.frequency/lower.frequency,n=Math.round(ratio);
   if(n>=2&&n<=9&&ratio<n*partialRatio&&ratio>n/partialRatio)overtone=Math.max(overtone,lower.weight/n);
  }
  const pitch=(row.midi%12+12)%12,weight=Math.max(0,row.weight-overtone*.95);
  // Give chord voicings more weight than a moving bass line. Keep the full
  // low-register evidence for callers that specifically ask for a bass root.
  chroma[pitch]+=weight*(independentVoices&&row.midi<55?.25:1);
  if(fullChroma)fullChroma[pitch]+=weight;
  if(lowChroma&&row.midi<=59)lowChroma[pitch]+=weight;
 }
 return chroma;
}
const templates=[];
for(let rootPc=0;rootPc<12;rootPc++)for(const [quality,steps] of [['maj',[0,4,7]],['min',[0,3,7]]]){
 templates.push({rootPc,quality,pitches:steps.map(step=>(rootPc+step)%12)});
}
function classify(evidence){
 const votes=[];
 // Give the current frame the most weight and use nearby frames for strummed notes.
 for(let i=0;i<evidence.length;i++){
  const values=new Float64Array(12);
  for(let j=Math.max(0,i-NEARBY_FRAMES);j<=Math.min(evidence.length-1,i+NEARBY_FRAMES);j++){
   const weight=NEARBY_FRAMES+1-Math.abs(i-j);
   for(let pitch=0;pitch<12;pitch++)values[pitch]+=evidence[j][pitch]*weight;
  }
  const total=values.reduce((a,b)=>a+b,0);
  if(total<.002){votes.push(null);continue;}
  for(let pitch=0;pitch<12;pitch++)values[pitch]/=total;
  let best=null,second=-Infinity;
  for(const template of templates){
   const [a,b,c]=template.pitches;
   const inside=values[a]+values[b]+values[c],lowest=Math.min(values[a],values[b],values[c]);
   if(lowest<.025)continue;
   const score=inside+.10*values[template.rootPc]+.05*lowest-.30*(1-inside);
   if(!best||score>best.score){second=best?.score??-Infinity;best={rootPc:template.rootPc,quality:template.quality,score,coverage:inside};}
   else if(score>second)second=score;
  }
  votes.push(best&&best.score>.28&&best.coverage>.46&&best.score-second>.012?best:null);
 }
 return votes;
}
// Choose a continuous harmonic line when a low moving bass could briefly
// favour a different triad. A chord must still have three audible pitches.
function bassAccompaniedVotes(evidence){
 const quiet=templates.length,states=quiet+1,frames=evidence.length;
 const back=new Uint8Array(frames*states),supported=new Uint32Array(frames);
 let previous=new Float64Array(states),next=new Float64Array(states);
 for(let i=0;i<frames;i++){
  const row=evidence[i],total=row.reduce((sum,n)=>sum+n,0);
  let strongest=0;
  for(let k=1;k<states;k++)if(previous[k]>previous[strongest])strongest=k;
  for(let k=0;k<states;k++){
   let score=total<.002?.6:0;
   if(k!==quiet){
    const [a,b,c]=templates[k].pitches,scale=total||1;
    const root=row[a]/scale,inside=(row[a]+row[b]+row[c])/scale,least=Math.min(row[a],row[b],row[c])/scale;
    if(least>.035&&inside>.48)supported[i]|=1<<k;
    score=total<.002?-1.3:1.05*inside+1.6*Math.min(.18,least)+.035*root-.63;
   }
   const change=previous[strongest]-(k===quiet||strongest===quiet?.29:1.05);
   const stay=previous[k]>=change;
   back[i*states+k]=stay?k:strongest;
   next[k]=(stay?previous[k]:change)+score;
  }
  [previous,next]=[next,previous];
 }
 let state=0;
 for(let k=1;k<states;k++)if(previous[k]>previous[state])state=k;
 const path=new Uint8Array(frames),votes=new Array(frames);
 for(let i=frames-1;i>=0;i--){path[i]=state;state=back[i*states+state];}
 for(let start=0;start<frames;){
  let end=start+1,confirmed=0;
  while(end<frames&&path[end]===path[start])end++;
  const k=path[start],length=end-start;
  if(k!==quiet)for(let i=start;i<end;i++)if(supported[i]&(1<<k))confirmed++;
  const chord=confirmed>=Math.min(2,length)&&confirmed>=length*.22?templates[k]:null;
  votes.fill(chord?{rootPc:chord.rootPc,quality:chord.quality,score:.72}:null,start,end);
  start=end;
 }
 return votes;
}
function intervalsFromVotes(votes){
 const ranges=[];let active=null;
 function finish(){if(active&&active.end-active.start>=2*STEP){ranges.push(active);}active=null;}
 for(let i=0;i<=votes.length;i++){
  const v=votes[i]||null;
  if(!v){finish();continue;}
  if(active&&active.rootPc===v.rootPc&&active.quality===v.quality){
   active.end=(i+1)*STEP;active.score=Math.min(active.score,v.score);
  }else{
   finish();active={start:i*STEP,end:(i+1)*STEP,rootPc:v.rootPc,quality:v.quality,score:v.score};
  }
 }
 return ranges;
}
// Inspect the attack of a possible passing chord only near a change between
// two established chords. Moving bass notes alone should not create a change.
const shortTemplates=[...templates,...NAMES.map((_,rootPc)=>({rootPc,quality:'dim',pitches:[rootPc,(rootPc+3)%12,(rootPc+6)%12]}))];
function shortTriad(chroma){
 const total=chroma.reduce((sum,n)=>sum+n,0);
 if(total<.002)return null;
 let best=null,first=0,second=0;
 for(const triad of shortTemplates){
  const [a,b,c]=triad.pitches;
  const sum=chroma[a]+chroma[b]+chroma[c];
  if(sum>first){second=first;first=sum;best=triad;}
  else if(sum>second)second=sum;
 }
 if(!best||first<.72*total||first-second<.06*total)return null;
 return best.pitches.every(pc=>chroma[pc]>=.07*total)?best:null;
}
function passingAtBoundary(left,right,frameAt,duration){
 const first=Math.max(2,Math.floor((left.end-.5)/SHORT_STEP));
 const limit=Math.min(Math.floor(duration/SHORT_STEP),Math.ceil((right.start+.75)/SHORT_STEP));
 let candidate=null,start=first;
 function finish(end){
  const count=end-start;
  if(!candidate||count<MIN_SHORT_FRAMES||count>9)return null;
  // Require a fresh attack on at least two distinct chord tones.
  const rising=candidate.pitches.filter(pc=>{
   const before=Math.max(frameAt(start-2)[pc],frameAt(start-1)[pc]);
   const attack=Math.max(frameAt(start)[pc],frameAt(start+1)[pc],frameAt(start+2)[pc]);
   return attack>4*before+.1;
  });
  if(rising.length<2)return null;
  const from=start*SHORT_STEP,to=end*SHORT_STEP;
  if(from-left.start<2*STEP||right.end-to<2*STEP)return null;
  return {start:from,end:to,rootPc:candidate.rootPc,quality:candidate.quality,shortChange:true,score:.72};
 }
 for(let i=first;i<=limit;i++){
  let chord=i<limit?shortTriad(frameAt(i)):null;
  if(chord&&[left,right].some(n=>n.rootPc===chord.rootPc&&n.quality===chord.quality))chord=null;
  if(chord!==candidate){
   const found=finish(i);
   if(found)return found;
   candidate=chord;start=i;
  }
 }
 return null;
}
// Prefer the voicing heard at the attack over the wider, averaged chord.
function mergeHarmonicAttacks(ranges,attacks){
 const result=[];
 function append(chord,start,end){
  if(end<=start)return;
  const previous=result[result.length-1];
  if(previous&&previous.end===start&&previous.rootPc===chord.rootPc&&previous.quality===chord.quality&&(previous.bassPc??null)===(chord.bassPc??null)){
   previous.end=end;
   if(chord.shortChange)previous.shortChange=true;
   if(chord.clear)previous.clear=true;
  }else result.push({...chord,start,end});
 }
 let index=0,cursor=0;
 for(const attack of attacks){
  while(index<ranges.length&&ranges[index].start<attack.start){
   const chord=ranges[index];
   append(chord,Math.max(cursor,chord.start),Math.min(chord.end,attack.start));
   if(chord.end>attack.start)break;
   index++;
  }
  append(attack,attack.start,attack.end);
  cursor=attack.end;
  while(index<ranges.length&&ranges[index].end<=cursor)index++;
 }
 for(;index<ranges.length;index++)append(ranges[index],Math.max(cursor,ranges[index].start),ranges[index].end);
 for(const chord of result){
  if(chord.end-chord.start>9*SHORT_STEP)delete chord.shortChange;
 }
 return result;
}
async function harmonicAttacks(short,duration,stillCurrent,progress,soloFrames){
 const frames=Math.floor(duration/SHORT_STEP);
 const history=[new Float64Array(12),new Float64Array(12)],attacks=[];
 let candidate=null,start=0,freshAttack=false,uncertainFrames=0;
 for(let i=0;i<=frames;i++){
  if(!inWorker&&i%512===0){
   progress(92+Math.floor(7*i/frames));
   await new Promise(resolve=>setTimeout(resolve,0));
   if(!stillCurrent())throw Error('Song changed. No chords were added.');
  }
  const energy=short[i];
  if(i<frames)soloFrames[i]=energy.singlePitch?1:0;
  let chord=i===frames?null:shortTriad(energy);
  // A ringing chord may briefly lose its cleanest pitch as another instrument enters.
  if(!chord&&i<frames&&candidate&&uncertainFrames<2){
   const total=energy.reduce((sum,value)=>sum+value,0);
   const inside=candidate.pitches.reduce((sum,pc)=>sum+energy[pc],0);
   if(total>.01&&inside>.58*total&&candidate.pitches.every(pc=>energy[pc]>.033*total)){
    chord=candidate;uncertainFrames++;
   }else uncertainFrames=0;
  }else uncertainFrames=0;
  history.push(energy);
  if(history.length>5)history.shift();
  if(chord!==candidate){
   if(candidate&&freshAttack&&i-start>=3){
    attacks.push({start:start*SHORT_STEP,end:i*SHORT_STEP,rootPc:candidate.rootPc,quality:candidate.quality,
     shortChange:true,score:.76});
   }
   candidate=chord;start=i;freshAttack=false;
  }
  if(candidate&&i===start+2){
   const rising=candidate.pitches.filter(pc=>Math.max(history[2][pc],history[3][pc],history[4][pc])>
      4*Math.max(history[0][pc],history[1][pc])+.1);
   freshAttack=rising.length>=2;
  }
 }
 return attacks;
}
async function recoverShortChanges(ranges,short,duration,stillCurrent){
 const result=[];
 let boundaries=0;
 for(let i=0;i<ranges.length;i++){
  const left=ranges[i],right=ranges[i+1];result.push(left);
  if(!right||right.start-left.end>1||(left.rootPc===right.rootPc&&left.quality===right.quality))continue;
  if(!inWorker&&++boundaries%96===0)await new Promise(resolve=>setTimeout(resolve,0));
  if(!stillCurrent())throw Error('Song changed. No chords were added.');
  const frameAt=index=>short[index];
  const passing=passingAtBoundary(left,right,frameAt,duration);
  if(passing){
   left.end=Math.min(left.end,passing.start);right.start=Math.max(right.start,passing.end);
   result.push(passing);
  }
 }
 return result;
}
function addOnlyMissing(candidateRanges,savedChords,duration){
 // Saved chords, especially manually corrected ones, always take precedence.
 const old=(Array.isArray(savedChords)?savedChords:[]).filter(c=>c&&c.source!==SOURCE||c?.manual===true);
 const occupied=old.filter(c=>Number.isFinite(Number(c.start))&&Number.isFinite(Number(c.end))&&Number(c.end)>Number(c.start))
   .sort((a,b)=>Number(a.start)-Number(b.start));
 // Merge occupied spans once, then find the first possible conflict for
 // each candidate. Saved rows are never edited, even when they overlap.
 const blocked=[];
 for(const c of occupied){
  const a=Number(c.start),b=Number(c.end),last=blocked.at(-1);
  if(last&&a<=last.end)last.end=Math.max(last.end,b);
  else blocked.push({start:a,end:b});
 }
 const added=[];
 for(const candidate of candidateRanges){
  let lo=0,hi=blocked.length;
  while(lo<hi){const m=(lo+hi)>>>1;if(blocked[m].end<=candidate.start)lo=m+1;else hi=m;}
  const pieces=[],until=Math.min(duration,candidate.end);
  let cursor=candidate.start;
  for(let i=lo;i<blocked.length&&blocked[i].start<until;i++){
   const prior=blocked[i];
   if(prior.start>cursor)pieces.push({start:cursor,end:prior.start});
   cursor=Math.max(cursor,prior.end);
   if(cursor>=until)break;
  }
  if(cursor<until)pieces.push({start:cursor,end:until});
  for(const part of pieces){
   const minimum=candidate.shortChange===true?3*SHORT_STEP:2*STEP;
   if(part.end-part.start<minimum-.0005)continue;
   const {quality,rootPc,bassPc=null}=candidate;
   added.push({start:Number(part.start.toFixed(3)),end:Number(part.end.toFixed(3)),rootPc,quality,
     label:NAMES[rootPc]+(SUFFIX[quality]||'')+(bassPc==null?'':'/'+NAMES[bassPc]),confidence:Number(Math.min(.86,Math.max(.71,Number.isFinite(candidate.score)?.66+.6*candidate.score:Number(candidate.confidence)||.71)).toFixed(3)),
     ...(candidate.shortChange===true?{shortChange:true}:{}),evidenceVersion:'local-chord-v1',uncertain:true,manual:false,bassPc,source:SOURCE});
  }
 }
 return {added,old};
}
function guideRoots(evidence,low,windows){
 const guesses=windows.map(({start,end})=>{
  const a=Math.max(0,Math.floor((start+.02)/STEP)),b=Math.min(evidence.length,Math.ceil((end-.03)/STEP));
  const strength=new Float64Array(12),lowStrength=new Float64Array(12);
  for(let i=a;i<b;i++)for(let pc=0;pc<12;pc++){strength[pc]+=evidence[i][pc];lowStrength[pc]+=low[i][pc];}
  const total=strength.reduce((s,n)=>s+n,0),lowTotal=lowStrength.reduce((s,n)=>s+n,0);
  if(total<.2||lowTotal<.12)return null;
  const rank=Array.from(strength,(n,pc)=>({pc,score:.38*n/total+.62*lowStrength[pc]/lowTotal})).sort((a,b)=>b.score-a.score);
  const [first,second]=rank;
  const margin=first.score-second.score;
  if(first.score<.19||margin<.025||strength[first.pc]/total<.09)return null;
  return {start,end,rootPc:first.pc,rootOnly:true,uncertain:true,confidence:first.score,margin};
 });
 // Require a persistent pitch or an especially clear individual beat.
 return guesses.filter((g,i)=>g&&(g.confidence>=.34&&g.margin>=.1||
  guesses[i-1]?.rootPc===g.rootPc||guesses[i+1]?.rootPc===g.rootPc));
}
// A single worker handles one song, receiving only small overlapping slices.
// Keep pitch evidence, never a second full copy of the recording.
const workUrl=typeof document!=='undefined'&&document.currentScript?.src;

const batchSeconds=6;
const changed='Song changed. No chords were added.';
const samplingPlan=(sr,size)=>{
 const ratio=sr/SAMPLE_RATE;
 if(Number.isInteger(ratio)||sr%32)return null;
 // At 48 and 96 kHz all frame centres fall on source samples.
 const indices=new Int32Array(size),mix=new Float64Array(size);
 for(let i=0;i<size;i++){
  const position=(i-size/2)*ratio;
  indices[i]=Math.floor(position);mix[i]=position-indices[i];
 }
 return {indices,mix};
};
function analyseSlice(state,channels,offset,from,to){
 const {sr,duration,evidence,short,full,low,withRoots}=state;
 const ratio=sr/SAMPLE_RATE,frame=state.frame,brief=state.brief;
 const left=channels[0],right=channels[1];
 function read(target,centre,plan){
  const start=centre*sr-target.length*ratio/2;
  const first=Math.max(0,Math.ceil((offset-start)/ratio));
  const last=Math.min(target.length,Math.ceil((offset+left.length-1-start)/ratio));
  if(first>0)target.fill(0,0,first);
  if(last<target.length)target.fill(0,Math.max(0,last));
  if(Number.isInteger(ratio)){
   let i=Math.floor(start)-offset+first*ratio;
   const mix=start-Math.floor(start),keep=1-mix;
   if(!right){
    for(let j=first;j<last;j++,i+=ratio)target[j]=left[i]*keep+left[i+1]*mix;
   }else{
    for(let j=first;j<last;j++,i+=ratio)target[j]=((left[i]+right[i])*keep+(left[i+1]+right[i+1])*mix)*.5;
   }
  }else if(plan){
   const {indices,mix}=plan,base=Math.round(centre*sr)-offset;
   for(let j=first;j<last;j++){
    const i=base+indices[j],p=mix[j],a=left[i]*(1-p)+left[i+1]*p;
    target[j]=right?(a+right[i]*(1-p)+right[i+1]*p)*.5:a;
   }
  }else{
   for(let j=first;j<last;j++){
    const pos=start+j*ratio,whole=Math.floor(pos),i=whole-offset,p=pos-whole;
    const a=left[i]*(1-p)+left[i+1]*p;
    target[j]=right?(a+right[i]*(1-p)+right[i+1]*p)*.5:a;
   }
  }
 }
 // Sample on the global time grid, even across chunk boundaries.
 const end=Math.min(Math.ceil(duration/STEP),Math.ceil(to/STEP));
 for(let i=evidence.length;i<end;i++){
  read(frame,(i+.5)*STEP,state.wideMix);
  const b=withRoots?new Float64Array(12):undefined,f=withRoots?new Float64Array(12):undefined;
  evidence.push(extractChroma(frame,b,f,state.room));
  if(b){low.push(b);full.push(f);}
 }
 const endShort=to>=duration?Math.floor(duration/SHORT_STEP)+1:Math.ceil(to/SHORT_STEP);
 for(let i=short.length;i<endShort;i++){
  read(brief,(i+.5)*SHORT_STEP,state.shortMix);
  short.push(extractChroma(brief));
 }
}
function createScan(sr,duration,withRoots){
 return {sr,duration,withRoots,frame:new Float32Array(FFT_SIZE),brief:new Float32Array(SHORT_FFT),
  wideMix:samplingPlan(sr,FFT_SIZE),shortMix:samplingPlan(sr,SHORT_FFT),room:{hz:0,frames:0},short:[],evidence:[],low:[],full:[]};
}
// Continuous speech and mechanical hum can accidentally outline a triad.
// Check for a common tuning in the surrounding passage before filling a gap.
function tonalWindow(evidence,at,span){
 let x=0,y=0,n=0,hum=0;
 for(let j=Math.max(0,at-span);j<=Math.min(evidence.length-1,at+span);j++){
  const e=evidence[j];if(!Number.isFinite(e.x))continue;
  n++;x+=e.x;y+=e.y;hum+=e.hum||0;
 }
 return {focus:Math.hypot(x,y)/Math.max(n,1),hum:hum/Math.max(n,1),n};
}
function supported(piece,evidence){
 const at=Math.floor(.5*(piece.start+piece.end)/STEP);
 const wide=tonalWindow(evidence,at,32),near=tonalWindow(evidence,at,7);
 return near.n>=2&&wide.hum<.4&&(wide.focus>=.105&&near.focus>=.09||near.focus>=.32);
}
async function finishScan(state,stillCurrent,progress){
 const {duration,evidence,short,low,full}=state;
 if(!stillCurrent())throw Error(changed);
 const votes=classify(evidence);
 if(evidence.some(frame=>frame.bassPresent)){
  const line=bassAccompaniedVotes(evidence);
  for(let i=0;i<votes.length;i++){
   let count=0;
   for(let j=Math.max(0,i-8);j<Math.min(votes.length,i+9);j++)if(evidence[j].bassPresent)count++;
   if(count>=2&&line[i])votes[i]=line[i];
  }
 }
 const ranges=await recoverShortChanges(intervalsFromVotes(votes),short,duration,stillCurrent);
 const soloFrames=new Uint8Array(Math.floor(duration/SHORT_STEP));
 const attacks=await harmonicAttacks(short,duration,stillCurrent,progress,soloFrames);
 const broad=mergeHarmonicAttacks(ranges,attacks);
 const pieces=mergeHarmonicAttacks(broad,stableVoicings(evidence,duration)).filter(chord=>{
  if(!supported(chord,evidence))return false;
  if(chord.clear)return true;
  if(lacksHarmony(chord,evidence))return false;
  const first=Math.max(0,Math.floor((chord.start-.35)/SHORT_STEP));
  const end=Math.min(soloFrames.length,Math.ceil((chord.end+.35)/SHORT_STEP));
  let mono=0;for(let i=first;i<end;i++)mono+=soloFrames[i];
  return end-first<8||mono<(end-first)*.63;
 });
 if(!stillCurrent())throw Error(changed);
 return {pieces,roots:state.withRoots?guideRoots(full,low,state.windows):undefined};
}
if(inWorker){
 let state;
 self.onmessage=async({data})=>{
  try{
   if(data.from===0){
    state=createScan(data.sr,data.duration,data.windows.length>0);
    state.windows=data.windows;
   }
   analyseSlice(state,data.channels,data.offset,data.from,data.to);
   if(data.to<state.duration){self.postMessage({at:data.to});return;}
   const result=await finishScan(state,()=>true,()=>{});
   // Release all per-song evidence before signalling that the worker is free.
   state=null;
   for(const plan of [longPlan,shortPlan]){
    plan.real.fill(0);plan.imag.fill(0);plan.power.fill(0);plan.levels.fill(0);
   }
   self.postMessage({result});
  }catch(e){state=null;self.postMessage({error:e.message||'Chord analysis interrupted'});}
 };
}
// Reuse at most one idle worker between scans. Each concurrent scan has
// its own worker. Failed and interrupted runs are never reused.
let idleWorker=null,idleExpiry=null;
function takeWorker(){
 if(!idleWorker)return new Worker(workUrl);
 const worker=idleWorker;idleWorker=null;
 clearTimeout(idleExpiry);idleExpiry=null;
 return worker;
}
function releaseWorker(worker){
 worker.onmessage=worker.onerror=worker.onmessageerror=null;
 if(idleWorker){worker.terminate();return;}
 idleWorker=worker;
 const discard=()=>{
  if(idleWorker!==worker)return;
  clearTimeout(idleExpiry);idleExpiry=null;idleWorker=null;worker.terminate();
 };
 worker.onerror=discard;
 idleExpiry=setTimeout(discard,45000);
}
function workerScan(buffer,channels,windows,stillCurrent,progress){
 return new Promise((resolve,reject)=>{
  const worker=takeWorker(),sr=buffer.sampleRate,duration=buffer.duration;
  let finished=false,timer;
  function end(error,value){
   if(finished)return;
   finished=true;clearTimeout(timer);
   if(error){worker.terminate();reject(error);}
   else{releaseWorker(worker);resolve(value);}
  }
  function send(from){
   if(finished)return;
   try{
    if(!stillCurrent())throw Error(changed);
    const to=Math.min(duration,from+batchSeconds),offset=Math.max(0,Math.floor((from-.5)*sr));
    const stop=Math.min(buffer.length,Math.ceil((to+.6)*sr));
    const audio=channels.map(c=>c.slice(offset,stop));
    clearTimeout(timer);timer=setTimeout(()=>end(Error('Chord worker stalled')),30000);
    worker.postMessage({channels:audio,offset,sr,duration,from,to,windows:from?[]:windows},audio.map(c=>c.buffer));
   }catch(e){end(e);}
  }
  worker.onmessage=({data})=>{
   if(finished)return;
   if(!stillCurrent())return end(Error(changed));
   if(data.error)return end(Error(data.error));
   if(data.result)return end(null,data.result);
   progress(Math.floor(95*data.at/duration));send(data.at);
  };
  worker.onerror=e=>{e.preventDefault?.();end(Error('Local worker unavailable'));};
  worker.onmessageerror=()=>end(Error('Could not read chord result'));
  send(0);
 });
}
async function scan(buffer,{progress=()=>{},stillCurrent=()=>true,existing=[],rootWindows=[]}={}){
 if(!buffer||!Number.isFinite(buffer.duration)||buffer.duration<2||!Number.isFinite(buffer.sampleRate))throw Error('Open a saved song with audio first.');
 if(!stillCurrent())throw Error(changed);
 const sr=buffer.sampleRate,duration=buffer.duration,channels=analysisChannels(buffer);
 if(!channels.length)throw Error('No playable audio was found.');
 let raw,last=0;
 const notify=n=>{if(n>last){progress(n);last=n;}};
 if(workUrl&&typeof Worker==='function'&&(duration>=8||idleWorker)){
  try{raw=await workerScan(buffer,channels,rootWindows,stillCurrent,notify);}
  catch(error){if(error.message===changed||!stillCurrent())throw Error(changed);}
 }
 if(!raw){
  const state=createScan(sr,duration,rootWindows.length>0);state.windows=rootWindows;
  let previous=performance.now();
  for(let t=0;t<duration;t++){
   if(!stillCurrent())throw Error(changed);
   analyseSlice(state,channels,0,t,Math.min(duration,t+1));
   if(performance.now()-previous>=6){
    notify(Math.floor(t/duration*92));await new Promise(resolve=>setTimeout(resolve,0));previous=performance.now();
   }
  }
  raw=await finishScan(state,stillCurrent,notify);
 }
 if(!stillCurrent())throw Error(changed);
 const result=addOnlyMissing(raw.pieces,existing,duration);
 if(rootWindows.length)result.roots=raw.roots;
 progress(100);return result;
}
let hooks=null,timer=0,running=false,completedSession=null,queuedSession=null;
function queue(){
 const context=hooks?.getContext();
 if(!context?.buffer||context.buffer.duration<2||context.session===completedSession)return;
 queuedSession=context.session;
 clearTimeout(timer);timer=setTimeout(runAutomatic,1500);
}
async function runAutomatic(){
 const context=hooks?.getContext();
 if(!context?.buffer||context.session!==queuedSession||context.session===completedSession)return;
 if(context.busy||running){timer=setTimeout(runAutomatic,1200);return;}
 running=true;
 try{
  const result=await scan(context.buffer,{existing:context.chords,
   stillCurrent:()=>{const now=hooks?.getContext();return now?.session===context.session&&!now.busy;}});
  const now=hooks?.getContext();
  if(now?.session!==context.session)return;
  if(now.busy){queue();return;}
  if(result.added.length)await hooks.apply(context.session,result);
  const after=hooks?.getContext();
  if(after?.session===context.session){if(after.busy)queue();else completedSession=context.session;}
 }catch(error){
  const now=hooks?.getContext();
  if(now?.session===context.session&&now.busy)queue();
  else if(now?.session===context.session)console.warn('Automatic chord check unavailable',error);
 }finally{
  running=false;
  if(queuedSession!==context.session)queue();
 }
}
function init({getContext,apply}={}){
 if(typeof getContext!=='function'||typeof apply!=='function')return;
 hooks={getContext,apply};queue();
}
const api={init,queue,scan,addOnlyMissing,analysisChannels,keySpectrum};
if(typeof window!=='undefined')window.BassChordRecovery=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();
