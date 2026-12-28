/* RC254: automatic, on-device missing-chord suggestions. Never contacts RunPod. */
(()=>{
'use strict';
const FFT_SIZE=8192, SAMPLE_RATE=11025, STEP=.25, NEARBY_FRAMES=2, SOURCE='on-device-chord-recovery-v1';
const NAMES=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const SHORT_FFT=2048, SHORT_STEP=STEP/4, MIN_SHORT_FRAMES=4;
function transformPlan(size){
 const bits=Math.log2(size);
 const bitReversed=new Uint16Array(size),windowValues=new Float64Array(size);
 for(let i=0;i<size;i++){
  let value=i,reversed=0;
  for(let bit=0;bit<bits;bit++){reversed=(reversed<<1)|(value&1);value>>=1;}
  bitReversed[i]=reversed;
  windowValues[i]=.5-.5*Math.cos(2*Math.PI*i/(size-1));
 }
 return {bitReversed,windowValues,real:new Float64Array(size),imag:new Float64Array(size)};
}
const longPlan=transformPlan(FFT_SIZE),shortPlan=transformPlan(SHORT_FFT);
function fft(real,imag,bitReversed){
 const length=real.length;
 for(let i=0;i<length;i++){
  const j=bitReversed[i];
  if(j>i){const value=real[i];real[i]=real[j];real[j]=value;}
 }
 for(let size=2;size<=length;size*=2){
  const half=size/2,angle=-2*Math.PI/size,cos=Math.cos(angle),sin=Math.sin(angle);
  for(let base=0;base<length;base+=size){
   let wr=1,wi=0;
   for(let j=0;j<half;j++){
    const a=base+j,b=a+half,tr=wr*real[b]-wi*imag[b],ti=wr*imag[b]+wi*real[b];
    real[b]=real[a]-tr;imag[b]=imag[a]-ti;real[a]+=tr;imag[a]+=ti;
    const next=wr*cos-wi*sin;wi=wr*sin+wi*cos;wr=next;
   }
  }
 }
}
function extractChroma(samples,lowChroma,fullChroma){
 const size=samples.length,short=size===SHORT_FFT;
 const {bitReversed,windowValues,real,imag}=short?shortPlan:longPlan;
 imag.fill(0);const chroma=new Float64Array(12);
 for(let i=0;i<size;i++)real[i]=samples[i]*windowValues[i];
 fft(real,imag,bitReversed);
 const peakRows=[];let strongest=0,x=0,y=0,totalWeight=0,hum=0;
 const minBin=Math.ceil((short?42:60)*size/SAMPLE_RATE),maxBin=Math.floor((short?1530:1250)*size/SAMPLE_RATE);
 for(let bin=minBin;bin<=maxBin;bin++){
  const magnitude=real[bin]*real[bin]+imag[bin]*imag[bin];
  if(magnitude>strongest)strongest=magnitude;
 }
 if(strongest<1e-6)return chroma;
 if(!short){
  let bassPower=0;
  for(let k=Math.ceil(28*size/SAMPLE_RATE);k<=Math.floor(108*size/SAMPLE_RATE);k++)bassPower=Math.max(bassPower,real[k]*real[k]+imag[k]*imag[k]);
  chroma.bassPresent=bassPower>strongest*.08;
 }
 for(let bin=minBin;bin<=maxBin;bin++){
  const power=real[bin]*real[bin]+imag[bin]*imag[bin];
  if(power<strongest*(short?.0016:.006) || power<real[bin-1]**2+imag[bin-1]**2 || power<real[bin+1]**2+imag[bin+1]**2)continue;
  const left=Math.log(real[bin-1]**2+imag[bin-1]**2+1e-12);
  const right=Math.log(real[bin+1]**2+imag[bin+1]**2+1e-12);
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
 if(totalWeight){chroma.x=x/totalWeight;chroma.y=y/totalWeight;chroma.hum=hum/totalWeight;}
 // A single bass note and its overtones can outline a major chord. Apply
 // the bass reduction only when a separate pitch is present in the frame.
 const bass=short?null:peakRows.find(peak=>peak.midi<55&&peak.weight>.22);
 const independentVoices=!short&&(!bass||peakRows.some(peak=>{
  if(peak.midi<48||peak.weight<.04)return false;
  const ratio=peak.frequency/bass.frequency,harmonic=Math.max(1,Math.round(ratio));
  return Math.abs(12*Math.log2(ratio/harmonic))>.38;
 }));
 // A low string can produce the root, third and fifth as overtones. A
 // separate piano voice must add energy beyond that single harmonic series.
 let fundamental=null;
 for(let k=Math.ceil(27*size/SAMPLE_RATE);short&&k<=Math.floor(1530*size/SAMPLE_RATE);k++){
  const power=real[k]*real[k]+imag[k]*imag[k];
  if(power<strongest*.08||power<=real[k-1]**2+imag[k-1]**2||power<real[k+1]**2+imag[k+1]**2)continue;
  const l=Math.log(real[k-1]**2+imag[k-1]**2+1e-12),c=Math.log(power),r=Math.log(real[k+1]**2+imag[k+1]**2+1e-12);
  const offset=Math.max(-.5,Math.min(.5,.5*(l-r)/(l+r-2*c||1)));
  fundamental={hz:(k+offset)*SAMPLE_RATE/size,level:Math.sqrt(short?power:power/strongest)};
  break;
 }
 if(fundamental&&peakRows.length>=1){
  let total=0,unexplained=0;
  for(const row of peakRows){
   const ratio=row.frequency/fundamental.hz,h=Math.max(1,Math.round(ratio));
   const fits=h<=24&&Math.abs(12*Math.log2(ratio/h))<.32;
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
   if(n>=2&&n<=9&&Math.abs(12*Math.log2(ratio/n))<.3)overtone=Math.max(overtone,lower.weight/n);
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
   const inside=template.pitches.reduce((sum,p)=>sum+values[p],0);
   const lowest=Math.min(...template.pitches.map(p=>values[p]));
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
  if(previous&&previous.end===start&&previous.rootPc===chord.rootPc&&previous.quality===chord.quality){
   previous.end=end;
   if(chord.shortChange)previous.shortChange=true;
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
 const occupied=old.filter(c=>Number.isFinite(Number(c.start))&&Number.isFinite(Number(c.end))&&c.end>c.start)
   .sort((a,b)=>Number(a.start)-Number(b.start));
 const added=[];
 for(const candidate of candidateRanges){
  let pieces=[{start:candidate.start,end:Math.min(duration,candidate.end)}];
  for(const prior of occupied){
   if(Number(prior.start)>=candidate.end)break;
   if(Number(prior.end)<=candidate.start)continue;
   const next=[];
   for(const part of pieces){
    if(Number(prior.end)<=part.start||Number(prior.start)>=part.end){next.push(part);continue;}
    if(Number(prior.start)>part.start)next.push({start:part.start,end:Number(prior.start)});
    if(Number(prior.end)<part.end)next.push({start:Number(prior.end),end:part.end});
   }
   pieces=next;
   if(!pieces.length)break;
  }
  for(const part of pieces){
   const minimum=candidate.shortChange===true?3*SHORT_STEP:2*STEP;
   if(part.end-part.start<minimum-.0005)continue;
   const quality=candidate.quality,rootPc=candidate.rootPc;
   added.push({start:Number(part.start.toFixed(3)),end:Number(part.end.toFixed(3)),rootPc,quality,
     label:NAMES[rootPc]+(quality==='min'?'m':quality==='dim'?'dim':''),confidence:Number(Math.min(.86,Math.max(.71,Number.isFinite(candidate.score)?.66+.6*candidate.score:Number(candidate.confidence)||.71)).toFixed(3)),
     ...(candidate.shortChange===true?{shortChange:true}:{}),evidenceVersion:'local-chord-v1',uncertain:true,manual:false,bassPc:null,source:SOURCE});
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
const inWorker=typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope;
const batchSeconds=6;
const changed='Song changed. No chords were added.';
function analyseSlice(state,channels,offset,from,to){
 const {sr,duration,evidence,short,full,low,withRoots}=state;
 const ratio=sr/SAMPLE_RATE,frame=new Float32Array(FFT_SIZE),brief=new Float32Array(SHORT_FFT);
 function read(target,centre){
  const start=centre*sr-target.length*ratio/2;
  for(let n=0;n<target.length;n++){
   const pos=start+n*ratio,absolute=Math.floor(pos),index=absolute-offset,fraction=pos-absolute;
   if(index<0||index+1>=channels[0].length){target[n]=0;continue;}
   let value=0;
   for(let c=0;c<channels.length;c++)value+=channels[c][index]*(1-fraction)+channels[c][index+1]*fraction;
   target[n]=value/channels.length;
  }
 }
 // Sample on the global time grid, even across chunk boundaries.
 const end=Math.min(Math.ceil(duration/STEP),Math.ceil(to/STEP));
 for(let i=evidence.length;i<end;i++){
  read(frame,(i+.5)*STEP);
  const b=withRoots?new Float64Array(12):undefined,f=withRoots?new Float64Array(12):undefined;
  evidence.push(extractChroma(frame,b,f));
  if(b){low.push(b);full.push(f);}
 }
 const endShort=to>=duration?Math.floor(duration/SHORT_STEP)+1:Math.ceil(to/SHORT_STEP);
 for(let i=short.length;i<endShort;i++){
  read(brief,(i+.5)*SHORT_STEP);
  short.push(extractChroma(brief));
 }
}
function createScan(sr,duration,withRoots){
 return {sr,duration,withRoots,short:[],evidence:[],low:[],full:[]};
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
 const pieces=mergeHarmonicAttacks(ranges,attacks).filter(chord=>{
  if(!supported(chord,evidence))return false;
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
   self.postMessage({result});
  }catch(e){self.postMessage({error:e.message||'Chord analysis interrupted'});}
 };
}
function workerScan(buffer,channels,windows,stillCurrent,progress){
 return new Promise((resolve,reject)=>{
  const worker=new Worker(workUrl),sr=buffer.sampleRate,duration=buffer.duration;
  let finished=false,timer;
  function end(error,value){
   if(finished)return;
   finished=true;clearTimeout(timer);worker.terminate();
   if(error)reject(error);else resolve(value);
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
 const sr=buffer.sampleRate,duration=buffer.duration,channels=[];
 for(let i=0;i<Math.min(2,buffer.numberOfChannels);i++)channels.push(buffer.getChannelData(i));
 if(!channels.length)throw Error('No playable audio was found.');
 let raw,last=0;
 const notify=n=>{if(n>last){progress(n);last=n;}};
 if(workUrl&&typeof Worker==='function'&&duration>=8){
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
const api={init,queue,scan,addOnlyMissing};
if(typeof window!=='undefined')window.BassChordRecovery=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();
