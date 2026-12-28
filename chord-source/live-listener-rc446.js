/* Local, causal live analysis. Pitch, simultaneous harmony and the longer
   tonal context are independent. No recording or network access here. */
globalThis.BassLiveListener=(()=>{
 'use strict';
 const wrap=n=>(n%12+12)%12,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const flat='C Db D Eb E F Gb G Ab A Bb B'.split(' '),sharp='C C# D D# E F F# G G# A A# B'.split(' ');
 const major=[0,2,4,5,7,9,11],minor=[0,2,3,5,7,8,10],zero=()=>new Float64Array(12);
 const sum=a=>a.reduce((x,v)=>x+v,0);
 const logPitch=f=>69+12*Math.log2(f/440);
 function label(p,k){
  const pc=wrap(p),signature=k?wrap(k.root+(k.mode==='minor'?3:0)):null;
  if(signature===6&&pc===5)return 'E#';
  return (k?[1,3,5,8,10].includes(signature):[1,3,8,10].includes(pc))?flat[pc]:sharp[pc];
 }
 const note=(m,k)=>Number.isFinite(m)?label(m,k)+(Math.floor(m/12)-1):'';
 function key(root,mode){
  const k={root:wrap(root),mode,steps:mode==='minor'?minor:major};
  k.label=label(root,k)+' '+mode;
  return k;
 }
 function degree(m,k,relative=false){
  if(!k||!Number.isFinite(m))return '';
  if(relative&&k.mode==='minor')k=key(k.root+3,'major');
  const d=wrap(m-k.root),i=k.steps.indexOf(d);
  if(i>=0)return String(i+1);
  return '♯'+(k.steps.indexOf(d-1)+1);
 }
 function scale(k){
  if(!k)return [];
  return k.steps.map(v=>label(k.root+v,k));
 }
 function level(x,rate){
  let s=0,clip=0,near=0;
  const n=Math.min(x.length,Math.ceil(rate*.084));
  for(let i=x.length-n;i<x.length;i++){
   const v=x[i];s+=v*v;
   if(Math.abs(v)>.994){near++;if(Math.abs(v-x[i-1])<.00003)clip++;}
  }
  return {rms:Math.sqrt(s/n)||0,warning:near/n>.015,severe:clip/n>.025&&near/n>.08};
 }
 // First reliable minimum of the cumulative mean normalised difference.
 // Use the most recent samples, rather than the longer chord window.
 function pitch(x,rate,mode,scratch={}){
  const low=mode==='bass',single=mode==='solo',keys=mode==='keys';
  const floor=low?28:single?66:keys?52:36,ceiling=low?268:single?1000:keys?1580:1120;
  // High pitches need finer lag spacing. Thin out the comparisons rather
  // than rounding the period to a handful of samples per cycle.
  const stride=Math.max(1,Math.floor(rate/(keys||single?20000:5400))),sr=rate/stride;
  const hop=keys||single?Math.max(1,Math.floor(sr/4700)):1;
  const high=Math.ceil(sr/floor),min=Math.max(2,Math.floor(sr/ceiling));
  const size=Math.min(Math.floor(x.length/stride)-high,Math.ceil(sr*(low?.041:single?.034:keys?.030:.053)));
  if(size<high)return null;
  if(scratch.y?.length!==size+high)scratch.y=new Float32Array(size+high);
  if(scratch.d?.length!==high+1)scratch.d=new Float64Array(high+1);
  const {y,d}=scratch;
  let at=x.length-y.length*stride,mean=0;
  for(let i=0;i<y.length;i++){
   let v=0;for(let j=0;j<stride;j++)v+=x[at++];
   y[i]=v/stride;mean+=y[i];
  }
  mean/=y.length;
  let power=0;for(let i=0;i<y.length;i++){y[i]-=mean;power+=y[i]*y[i];}
  if(!(power/y.length>1.4e-8))return null;
  d[0]=1;let run=0,tau=0,least=1;
  for(let lag=1;lag<=high;lag++){
   let s=0;for(let i=0;i<size;i+=hop){const a=y[i+high]-y[i+high-lag];s+=a*a;}
   run+=s;d[lag]=run>1e-12?s*lag/run:1;
   const t=lag-1;
   if(t>=min&&d[t]<d[t-1]&&d[t]<=d[lag]&&d[t]<least){
    tau=t;least=d[t];
    if(least<(low?.13:.16))break;
   }
  }
  if(!tau||least>(single?.36:low?.32:.265))return null;
  const a=d[tau-1],b=d[tau],c=d[tau+1];
  const hz=sr/(tau+clamp(.5*(a-c)/(a-2*b+c||1),-.5,.5));
  if(hz<floor||hz>ceiling)return null;
  const exact=logPitch(hz),midi=Math.round(exact);
  return {midi,exact,hz,confidence:1-least,cents:Math.round((exact-midi)*100)};
 }
 // Background-relative, interpolated spectral peaks. The low octave is kept
 // separate so an inversion, a passing bass or a loud kick cannot set the key.
 const onLine=(hz,f)=>hz>=f-1&&hz<=6*f+1&&Math.abs(hz-f*Math.round(hz/f))<.92;
 function spectrum(db,rate,nfft,tune=0,hum=0,adaptive=false){
  const step=rate/nfft,lo=Math.max(2,Math.floor(28/step)),hi=Math.min(db.length-2,Math.ceil(2250/step));
  const peaks=[];
  let top=-Infinity;
  for(let i=lo;i<=hi;i++)if(db[i]>top)top=db[i];
  for(let i=lo;i<=hi;i++){
   const b=db[i],a=db[i-1],c=db[i+1];if(!Number.isFinite(b)||b<top-41||b< -119||b<=a||b<c)continue;
   const off=Number.isFinite(a+c)?clamp(.5*(a-c)/(a-2*b+c||1),-.5,.5):0;
   const hz=(i+off)*step,m=logPitch(hz);
   if(m<22.45||m>96.55)continue;
   let floor=0,n=0;
   for(let j=-13;j<=13;j++)if(Math.abs(j)>=4&&i+j>0&&i+j<db.length){
    floor+=Math.max(-140,db[i+j]);n++;
   }
   const prominence=b-floor/n;
   if(prominence<6)continue;
   const raw=Math.pow(10,(b-top)/36)*clamp((prominence-4)/14,.1,1);
   if(raw<.049)continue;
   peaks.push({hz,m,raw,db:b,prominence,partial:0});
  }
  if(peaks.length>48){peaks.sort((a,b)=>b.raw-a.raw);peaks.length=48;peaks.sort((a,b)=>a.hz-b.hz);}
  // Only reject mains hum after a sustained family of precisely spaced
  // peaks. Never permanently notch musical notes close to 50 or 60 Hz.
  let mains=0;
  for(const f of [50,60]){
   const near=peaks.filter(p=>onLine(p.hz,f)&&p.raw>.112&&p.prominence>13);
   if(near.length>=2&&near.some(p=>p.hz<2*f+1&&p.raw>.24)){mains=f;break;}
  }
  if(hum)for(let i=peaks.length-1;i>=0;i--)if(onLine(peaks[i].hz,hum))peaks.splice(i,1);
  let power=0,co=0,si=0,w=0,base=null;
  const chroma=zero(),low=zero(),tones=[];
  for(const p of peaks){
   const v=p.raw*p.raw;power+=v;
   if(p.m>=38&&p.m<85){co+=Math.cos(2*Math.PI*p.m)*v;si+=Math.sin(2*Math.PI*p.m)*v;w+=v;}
  }
  const concentration=Math.hypot(co,si)/(w||1),offset=Math.atan2(si,co)/(2*Math.PI);
  // Respond to a clean, coherent change in tuning before rounding the
  // individual pitches. Keep the slower estimate for uncertain mixtures.
  if(adaptive&&concentration>.66&&Math.abs(offset)<.43&&peaks.length>=3&&
     (Math.abs(offset-tune)>.38||Math.abs(offset)>.285))tune=offset;
  let mono=0;
  for(let i=0;i<peaks.length;i++){
   const p=peaks[i];
   // Each ordered pair gives both the lower tone's harmonic support
   // and the upper tone's partial. Preserve the separate tolerances.
   const partial=p.partial;
   let harm=0,matched=p.raw*p.raw,second=0;
   for(let j=i+1;j<peaks.length;j++){
    const q=peaks[j],ratio=q.hz/p.hz,h=Math.round(ratio);
    if(h<2)continue;
    if(h>12)break;
    const deviation=Math.abs(ratio/h-1);
    if(deviation<=(q.m<35?.017:.012))q.partial=Math.max(q.partial,p.raw*(h===2?.68:h===3?.50:h<=5?.44:.38));
    if(deviation>(p.m<35?.017:.012))continue;
    matched+=q.raw*q.raw;
    if(h<=6)harm+=q.raw/Math.sqrt(h);
    if(h===2)second=q.raw;
   }
   if(p.raw>.145)mono=Math.max(mono,matched/(power||1));
   const exact=p.m-tune,midi=Math.round(exact),pc=wrap(midi),dist=Math.abs(exact-midi);
   const align=clamp(1.16-1.64*dist,.18,1);
   const value=Math.sqrt(Math.max(.001*p.raw*p.raw,p.raw*p.raw-partial*partial))*align;
   if(value<.054)continue;
   const strength=value*(1+Math.min(.27,harm*.45));
   tones.push({midi,strength,hz:p.hz,exact:p.m,dist,harm,prominence:p.prominence});
   if(midi>=36)chroma[pc]=Math.max(chroma[pc],strength*(midi>=83?.64:1));
   if(midi<=47){
    const v=strength*(midi<29?.82:1);
    low[pc]=Math.max(low[pc],v);
    if(dist<=.365&&p.prominence>10&&p.raw>.13){
     const score=v+.31*harm+.08*second;
     if(!base||score>base.score)base={midi,score,harm,exact:p.m,hz:p.hz,confidence:clamp(score,.1,1)};
    }
   }
  }
  tones.sort((a,b)=>b.strength-a.strength);
  for(let i=0;i<12;i++)chroma[i]=Math.max(chroma[i],low[i]*.72);
  return {chroma,low,base,tones,mains,mono,concentration,offset,top};
 }
 // Require notes sounding together. Extensions must justify the extra note
 // against their parent triad. A bare root and fifth has no third to classify.
 const forms=[
  ['',[0,4,7]],['m',[0,3,7]],['dim',[0,3,6]],['aug',[0,4,8]],
  ['sus4',[0,5,7]],['sus2',[0,2,7]],['7',[0,4,7,10]],
  ['maj7',[0,4,7,11]],['m7',[0,3,7,10]],['m7b5',[0,3,6,10]]
 ];
 const templates=[];
 for(let root=0;root<12;root++)for(const [quality,steps] of forms){
  templates.push({root,quality,steps,pcs:steps.map(n=>wrap(n+root))});
 }
 function rank(input,base,prior){
  const high=Math.max(...input);if(!(high>.09))return null;
  const v=zero();
  for(let i=0;i<12;i++){const x=input[i]/high;v[i]=x>=.115?Math.pow(x,.77):0;}
  const total=sum(v);if(total<1.34)return null;
  let best=null,next=0;
  for(const t of templates){
   const [r,a,b,c]=t.pcs,ext=c!==undefined;
   const floor=Math.min(v[r],v[a],v[b],ext?v[c]:1);
   if(floor<(ext?.274:.195))continue;
   const share=(v[r]+v[a]+v[b]+(ext?v[c]:0))/total;
   if(share<(ext?.644:.535))continue;
   const bassScore=base===r?.088:base===a||base===b?.021:0;
   const score=share+.11*floor+bassScore+.028*v[r]-(ext?.126:t.quality.startsWith('sus')?.043:t.quality?.025:0)+(prior===r?.02:0);
   if(!best||score>best.score){next=best?.score||0;best={...t,score,share,floor};}
   else if(score>next)next=score;
  }
  if(!best)return null;
  const margin=best.score-next;
  if(margin<.023||best.score<.664)return null;
  return {...best,margin,confidence:clamp(best.share*.68+best.floor*.18+Math.min(.17,margin*1.5),0,1)};
 }
 function modelFrame(d,recent){
  if(!d?.values||d.frames<5||d.pitches<12||d.values.length<d.frames*d.pitches)return null;
  const chroma=zero(),hist=zero(),p=new Float64Array(d.pitches),votes=new Map();
  const start=Math.max(0,d.frames-29);
  let valid=0;
  for(let i=start;i<d.frames;i++){
   const row=d.values.subarray(i*d.pitches,(i+1)*d.pitches);
   let max=0;for(const a of row)max=Math.max(max,a);
   if(max<.19)continue;
   valid++;chroma.fill(0);
   for(let j=2;j<row.length;j++){
    if(row[j]<Math.max(.115,max*.225))continue;
    const m=j+21,pc=wrap(m);
    chroma[pc]=Math.max(chroma[pc],row[j]);p[j]+=row[j];
   }
   for(let j=0;j<12;j++)hist[j]+=chroma[j];
   const q=rank(chroma,null,null);
   if(q){const id=q.root+':'+q.quality,old=votes.get(id)||{sum:0,n:0,q};old.sum+=q.confidence;old.n++;votes.set(id,old);}
  }
  if(valid<5)return null;
  for(let j=0;j<12;j++)hist[j]/=valid;
  let bass=null,upper=null;
  for(let j=2;j<p.length;j++){
   const midi=j+21,conf=p[j]/valid;
   if(midi<=47&&conf>.16&&(!bass||conf>bass.confidence))bass={midi,confidence:conf};
   if(midi>=48&&midi<=92&&conf>.2&&(!upper||conf>upper.confidence))upper={midi,confidence:conf};
  }
  const [one,two]=[...votes.values()].sort((a,b)=>b.sum-a.sum);
  const chord=one&&one.n>=Math.max(4,valid*.34)&&one.sum>(two?.sum||0)*1.16?one.q:null;
  // A concurrent triad from the original network is useful where a
  // singer dominates the room microphone. Keep it as supporting evidence.
  const basic=recent?.confidence>=.63&&templates.find(t=>t.steps.length===3&&
    (sharp[t.root]+t.quality===recent.chord||flat[t.root]+t.quality===recent.chord));
  return {chroma:hist,bass,lead:recent?.lead||upper,chord,basic};
 }
 const scales=[];
 for(let r=0;r<12;r++)for(const mode of ['major','minor']){
  const k=key(r,mode),min=mode==='minor';
  const profile=min?[1,0,.42,.76,0,.54,0,.8,.49,0,.55,.08]:[1,0,.48,0,.69,.53,0,.85,0,.49,0,.32];
  const diatonic=min?[-1,0,2,1,0,-1,0,-1,1,0,1,0]:[1,0,-1,0,-1,1,0,1,0,-1,0,2];
  const mean=sum(profile)/12;
  const norm=Math.sqrt(profile.reduce((s,v)=>s+(v-mean)**2,0));
  scales.push({...k,profile:profile.map(v=>(v-mean)/norm),diatonic});
 }
 const qualityOf=q=>q==='dim'||q==='m7b5'?2:q==='m'||q==='m7'?-1:q.startsWith('sus')?0:1;
 // Score a rolling span of sustained notes and actual chord changes. A single
 // note, a drone, or the loudest chord alone cannot establish a scale.
 function estimate(rows,mono){
  const hist=zero(),bass=zero(),roots=zero(),mel=zero(),hits=[];
  let co=0,si=0,stable=0,voiced=0,last=-1,changing=0,mxPitch=0,myPitch=0,long=0;
  for(let i=0;i<rows.length;i++){
   const e=rows[i],w=.58+.42*i/rows.length;
   if(!e.sound)continue;
   if(e.held!=null){
    const p=wrap(e.held);
    mel[p]+=w;stable++;mxPitch+=Math.cos(e.phase);myPitch+=Math.sin(e.phase);if(e.long)long++;if(last!==p){changing++;last=p;}
   }
   if(!mono&&e.v){
    for(let j=0;j<12;j++)hist[j]+=e.v[j]*w;
    voiced++;co+=e.co;si+=e.si;
    if(e.bass!=null)bass[wrap(e.bass)]+=w;
    if(e.c){
     const root=e.c.root;
     roots[root]+=w;
     const prev=hits.at(-1);
     if(prev&&prev.root===root&&i-prev.i<=5){prev.i=i;prev.w+=w;}
     else hits.push({i,root,q:qualityOf(e.c.quality),w});
    }
   }
  }
  const chorded=sum(roots),mc=Math.max(...mel),tonal=Math.hypot(co,si)/Math.max(1,voiced);
  const melodic=stable>=21&&changing>=4&&mel.filter(x=>x>=Math.max(1.05,mc*.067)).length>=4&&
   (Math.hypot(mxPitch,myPitch)/stable>.36||long>=9&&long/stable>.3);
  const harmony=!mono&&voiced>=33&&tonal>=.145&&
   (chorded>=7||tonal>=.32&&voiced>=55);
  if(!harmony&&!melodic)return null;
  if(!harmony)hist.set(mel);
  else if(melodic&&tonal<.28)for(let j=0;j<12;j++)hist[j]+=.24*mel[j];
  const mx=Math.max(...hist),total=sum(hist);
  if(!total||mx/total>.61||hist.filter(n=>n>mx*(harmony?.119:.067)).length<4)return null;
  const variance=Math.sqrt(hist.reduce((s,v)=>s+(v-total/12)**2,0));
  if(variance<total*.095)return null;
  const base=sum(bass),strongRoots=roots.filter(v=>v>2).length;
  const byChord=harmony&&strongRoots>=2?Math.min(.33,chorded/85):0;
  const ranked=[];
  for(const k of scales){
   let audio=0,inside=0,harm=0,home=0,resolve=0,previous=null;
   for(let j=0;j<12;j++){
    const d=wrap(j-k.root);
    audio+=hist[j]*k.profile[d];
    if(k.diatonic[d])inside+=hist[j];
    else if(k.mode==='minor'&&d===11)inside+=hist[j]*.55;
   }
   audio/=variance;inside/=total;
   if(byChord)for(const h of hits){
    const d=wrap(h.root-k.root),target=k.diatonic[d],weight=Math.min(h.w,32);
    const fits=target&&(!h.q||target===h.q||k.mode==='minor'&&d===7&&h.q===1);
    harm+=weight*(fits?(d===0?1:d===5||d===7?.79:.49):target?-.34:-.78);
    if(fits&&d===0&&h.q){
     home+=weight;
     if(previous&&h.i-previous.i<36){
      const from=wrap(previous.root-k.root);
      resolve+=Math.min(weight,previous.w)*(from===7?1:from===5?.61:k.mode==='minor'&&from===10?.45:0);
     }
    }
    previous=h;
   }
   const rootSupport=base>=10&&bass[k.root]/base<.72?bass[k.root]/base:0;
   const harmonic=byChord?(harm+.48*resolve+.18*home)/(chorded||1):0;
   const score=.67*audio+1.06*(inside-.65)+byChord*harmonic+.105*rootSupport;
   ranked.push({k,score,audio,inside,home,resolve});
  }
  ranked.sort((a,b)=>b.score-a.score);
  const [one,two]=ranked,gap=one.score-two.score;
  if(one.inside<(harmony?.688:.88)||one.audio<(harmony?.53:.61))return null;
  if(!harmony&&stable/rows.length<.215)return null;
  if(harmony&&!byChord&&(one.audio<.64||one.inside<.71||tonal<.295))return null;
  if(harmony&&tonal<.225&&(one.audio<.73||strongRoots<2))return null;
  const related=wrap(one.k.root+(one.k.mode==='minor'?3:0))===wrap(two.k.root+(two.k.mode==='minor'?3:0));
  if(gap<.036&&!related)return null;
  if(!harmony&&mel.filter(x=>x>mc*.09).length<5&&gap<.085&&!related)return null;
  return {key:one.k,alternative:gap<.078&&related?two.k:null,gap,certain:gap>=.11&&one.audio>=.68,
   scores:ranked,tonal};
 }
 function tracker(){
  let active=null,last=-Infinity,pending=null,at=0;
  function clear(){active=null;last=-Infinity;pending=null;at=0;}
  function update(v,t,delay,expiry){
   if(v){
    if(v.id===active?.id){active=v;pending=null;last=t;}
    else{
     if(v.id!==pending){pending=v.id;at=t;}
     if(t-at>=delay-1e-3){active=v;pending=null;last=t;}
    }
   }else pending=null;
   if(t-last>expiry)active=null;
   return {value:active,age:t-last};
  }
  return {update,clear};
 }
 function create(mode='auto'){
  const mono=mode==='solo'||mode==='bass',pitchScratch={};
  const chordTracker=tracker(),noteTracker=tracker(),lowTracker=tracker(),inversion=tracker();
  let hint=null,lastTime=-Infinity,lastSound=-Infinity,lastTone=-Infinity,startSilent=-Infinity,lastScan=-Infinity;
  let pitchAt=-Infinity,priorNote=null,priorExact=null,home=null,homeAlt=null,sure=false,nextHome='',since=0,homeSeen=0;
  let lastChord=null,tuneX=0,tuneY=0,tuning=0,lastHist=-Infinity,rows=[],noise=.00013,streak=0;
  let hum=0,line=0,mainsTime=0;
  function reset(){
   for(const tr of [chordTracker,noteTracker,lowTracker,inversion])tr.clear();
   hint=null;lastTime=lastSound=lastTone=lastScan=pitchAt=lastHist=-Infinity;startSilent=-Infinity;
   priorNote=priorExact=home=homeAlt=lastChord=null;sure=false;nextHome='';since=homeSeen=0;
   hum=line=mainsTime=0;tuneX=tuneY=tuning=streak=0;rows=[];noise=.00013;
  }
  function model(d,now,recent){
   if(mono||!Number.isFinite(d?.end)||now-d.end>.76||now<d.end-.04||hint&&d.end<=hint.end||d.end<=startSilent)return;
   const read=modelFrame(d,recent);
   if(read)hint={...read,end:d.end};
  }
  function feed(r,t){
   if(t-lastHist<.089)return;
   lastHist=t;rows.push({...r,t});
   while(rows.length&&t-rows[0].t>29)rows.shift();
   if(t-lastScan<.47)return;
   lastScan=t;
   // A new tonal centre needs its own progression. Adapt earlier when a
   // full cadence contradicts the older key, never on a lone borrowed chord.
   let est=estimate(rows,mono);
   if(home&&!mono&&rows.length>136){
    const fresh=estimate(rows.slice(-104),false);
    if(fresh?.certain&&fresh.gap>.15&&fresh.scores[0].home>4){
     const best=fresh.scores[0],prior=fresh.scores.find(x=>x.k===home);
     const relative=wrap(home.root+(home.mode==='minor'?3:0))===wrap(fresh.key.root+(fresh.key.mode==='minor'?3:0));
     const cadence=relative&&best.resolve>=5&&best.home>14;
     if((fresh.key===home||best.score-prior.score>(cadence?.17:.34))&&
       new Set(rows.slice(-104).filter(e=>e.c).map(e=>e.c.root)).size>=3)est=fresh;
    }
   }
   if(!est){
    nextHome='';
    if(t-homeSeen>7){home=homeAlt=null;sure=false;}
    return;
   }
   const id=est.key.label;
   if(id===home?.label){
    homeSeen=t;sure=est.certain;homeAlt=est.alternative;nextHome='';return;
   }
   if(home){
    const old=est.scores.find(q=>q.k===home);
    const family=wrap(home.root+(home.mode==='minor'?3:0))===wrap(est.key.root+(est.key.mode==='minor'?3:0));
    if(old&&est.scores[0].score-old.score<(family?.115:.082)){
     homeSeen=t;nextHome='';sure=false;
     homeAlt=family?est.key:null;
     return;
    }
   }
   if(nextHome!==id){nextHome=id;since=t;return;}
   if(t-since>=(home?est.gap>.18?1.42:3.3:est.certain?.45:.95)){
    home=est.key;homeAlt=est.alternative;homeSeen=t;sure=est.certain;nextHome='';
   }
  }
  function process(wave,db,rate,nfft,t){
   if(t-lastTime>1.4||t<lastTime-.01)reset();
   const dt=clamp(t-lastTime,0,.1);lastTime=t;
   const q=level(wave,rate);
   // Do not let a sustained quiet singer raise the noise gate over their own voice.
   if(q.rms<noise||t-lastTone>.5)noise+=(q.rms<noise?.12:.001)*(Math.min(q.rms,.0013)-noise);
   const sound=q.rms>=Math.max(.00019,Math.min(.0012,noise*1.34))&&!q.severe;
   if(!sound){
    if(t-lastSound>.24){
     noteTracker.clear();lowTracker.clear();priorNote=priorExact=null;hint=null;startSilent=t;
    }
    if(t-lastSound>.48){lastChord=null;chordTracker.clear();inversion.clear();}
    if(t-lastSound>6&&rows.length)reset();
    return {...q,quiet:true,note:null,bass:null,chord:null,key:home,alternative:homeAlt,certain:sure};
   }
   lastSound=t;
   const spec=spectrum(db,rate,nfft,tuning,hum,true);
   if(spec.mains&&(!mainsTime||spec.mains===line)){
    line=spec.mains;mainsTime=Math.min(2,mainsTime+dt);
   }else mainsTime=Math.max(0,mainsTime-dt*.42);
   if(mainsTime>1&&!hum){
    hum=line;tuneX=tuneY=tuning=0;chordTracker.clear();lowTracker.clear();
    noteTracker.clear();lastChord=null;rows=[];hint=null;
   }else if(!mainsTime)hum=0;
   let pure=pitch(wave,rate,mode,pitchScratch);
   if(hum&&pure&&onLine(pure.hz,hum))pure=null;
   const ai=hint&&t-hint.end<.81?hint:null;
   const {tones,base,mono:single,chroma}=spec;
   if(spec.concentration>.16&&tones.length&&single<.9){
    const rad=2*Math.PI*spec.offset;
    tuneX=tuneX*.961+spec.concentration*Math.cos(rad);tuneY=tuneY*.961+spec.concentration*Math.sin(rad);
    const strength=Math.hypot(tuneX,tuneY);
    if(strength>1.8){
     const offset=Math.atan2(tuneY,tuneX)/(2*Math.PI);
     if(Math.abs(offset)<.225||strength>4.7)tuning=clamp(offset,-.39,.39);
    }
   }
   const match=m=>tones.find(p=>p.midi===m&&p.strength>.115);

   const angle=spec.offset*Math.PI*2;
   const co=Math.cos(angle)*spec.concentration,si=Math.sin(angle)*spec.concentration;
   // Speech sweeps through note boundaries. Check sustained tuning before
   // promoting several transient peaks to a chord.
   const prominent=tones.filter(x=>x.midi>=36&&x.midi<88&&x.strength>.17).slice(0,7);
   const layered=new Set(prominent.filter(n=>n.strength>.35&&n.dist<.35).map(n=>wrap(n.midi))).size>=3;
   const oneNote=single>.932||(!layered&&pure&&pure.confidence>.95&&single>.81&&!!match(pure.midi));
   let ax=0,ay=0,mass=0;
   for(const n of prominent){
    const w=Math.sqrt(n.strength);
    ax+=w*Math.cos(2*Math.PI*n.exact);ay+=w*Math.sin(2*Math.PI*n.exact);mass+=w;
   }
   let sx=ax,sy=ay,wx=co,wy=si,count=1,total=mass;
   for(let i=rows.length-1;i>=0&&t-rows[i].t<1.95;i--){
    const a=rows[i];sx+=a.ax;sy+=a.ay;total+=a.mass;wx+=a.co;wy+=a.si;count++;
   }
   const focus=Math.hypot(sx,sy)/(total||1),harmonyCoherence=Math.hypot(wx,wy)/count;
   const tuned=focus>=.422&&harmonyCoherence>=.245||harmonyCoherence>=.445&&focus>.31;
   const tonal=tuned&&prominent.length>=2&&prominent.some(q=>q.prominence>=14);
   const periodic=pure?.confidence>.76||prominent.some(q=>q.prominence>=16);
   if(pure?.confidence>.76||prominent.some(q=>q.prominence>=18)||periodic&&tuned)lastTone=t;
   if(t-lastTone>3.4&&rows.length&&(home||!hum||rows.length>40)){
    const activeHum=hum,age=mainsTime;
    reset();lastTime=lastSound=t;
    if(activeHum){line=hum=activeHum;mainsTime=age;}
   }
   let low=base&&base.score>.32&&(base.harm>.145||base.score>.68)&&tones.some(q=>q.midi===base.midi&&q.prominence>14)?base:null;
   if(ai?.bass&&match(ai.bass.midi)&&(!low||ai.bass.confidence>.36))low=match(ai.bass.midi);
   // The combined waveform of a triad often repeats an octave below
   // the bass. Use the measured low peak when several notes are present.
   const mixed=prominent.length>=2&&single<.92&&pure&&prominent.some(n=>
    n.strength>.27&&Math.abs(n.hz/pure.hz-Math.round(n.hz/pure.hz))>.09);
   // A clean new bass attack may already be periodic while the longer
   // spectrum still contains the previous note. Reject phantom lower octaves.
   const attack=mode==='bass'&&pure?.confidence>.935&&(!layered||!low||pure.midi>=low.midi||!!match(pure.midi));
   if(pure&&(mode==='bass'?(attack||!low||!!match(pure.midi)&&!mixed||single>.94):
      pure.midi<=45&&single>.79&&match(pure.midi)&&!mixed))low=pure;
   if(mode==='solo'||mode==='keys'&&pure&&single>.88&&!mixed)low=null;
   if(mode!=='bass'&&low&&(!tuned&&low!==pure&&!(ai?.bass?.confidence>.38&&low.harm>.16)||oneNote&&pure&&Math.abs(pure.midi-low.midi)>1))low=null;
   const bass=lowTracker.update(low&&{id:low.midi,p:low},t,mode==='bass'?.042:.092,.185);
   let lead=null;
   if(mode==='bass')lead=bass.value?.p;
   else if(mode==='solo'||mode==='keys'&&pure&&pure.confidence>.95&&(!layered||!low||pure.midi>=48))lead=pure;
   else if(pure&&(!layered||single>.932)&&(pure.midi>=46||mode==='keys'&&(single>.91||!!match(pure.midi)))&&(!mixed||pure.confidence>.965&&match(pure.midi))&&
     (single>.68||pure.confidence>.862))lead=pure;
   else{
    const high=tones.filter(n=>n.prominence>14&&n.midi>=48&&n.midi<=(mode==='keys'?94:88));
    const strong=high[0]?.strength||0;
    // Follow the highest well supported keyboard tone. A much weaker
    // high peak is usually an overtone of a lower note.
    if((mode==='keys'||mode==='harmony'||layered&&tonal&&!ai?.lead)&&strong>.212&&high.length>=2){
     for(const h of high)if(h.strength>=strong*(mode==='keys'?.70:.78)&&h.dist<.39&&(!lead||h.midi>lead.midi))lead=h;
    }
    if(ai?.lead&&!lead){
     const heard=high.find(n=>n.midi===ai.lead.midi&&n.strength>=Math.max(.096,strong*.23));
     if(heard&&ai.lead.confidence>=.32)lead=heard;
    }
    if(!lead&&(mode==='keys'||tuned||high[0]?.prominence>23)&&strong>.212&&(mode==='keys'||high[0].harm>.08||strong>=(high[1]?.strength||0)*1.43))lead=high[0];
    if(!lead&&pure&&pure.midi>=45)lead=pure;
   }
   const voiced=lead&&Number.isFinite(lead.midi);
   const nt=mode==='bass'?bass:noteTracker.update(voiced?{id:lead.midi,p:lead}:null,t,pure===lead?.042:.086,.16);
   const note=nt.value?.p;
   if(!voiced||lead.midi!==priorNote||Math.abs(priorExact-lead.exact)>.36){pitchAt=t;streak=0;}
   priorNote=lead?.midi;priorExact=lead?.exact;streak++;
   const steady=voiced&&t-pitchAt>=(mono?.094:.157)&&streak>=3&&Math.abs(lead.midi-lead.exact)<.40;
   const v=zero(),peak=Math.max(...chroma);
   let harmonic=null;
   const supported=ai?.chord&&ai.chord.pcs.every(j=>chroma[j]>.13);
   const corroborated=supported&&harmonyCoherence>.24&&focus>.32;
   if(!mono&&peak>.095&&!oneNote&&(tonal||corroborated)){
    for(let j=0;j<12;j++){
     const specVal=chroma[j]/peak;
     const neural=ai?ai.chroma[j]:0;
     v[j]=specVal+(neural>.08&&specVal>.052?Math.min(.5,neural*.91):0);
    }
    const bottom=bass.value?.id??(base&&base.score>.35?base.midi:null);
    const root=bottom==null?null:wrap(bottom);
    harmonic=rank(v,root,lastChord?.root);
    const suggestion=ai?.chord;
    if(suggestion&&suggestion.pcs.every(i=>v[i]>.094)&&suggestion.pcs.filter(i=>v[i]>.27).length>=2){
     if(!harmonic||harmonic.root!==suggestion.root&&harmonic.confidence<.68)
      harmonic={...suggestion,confidence:Math.min(.84,suggestion.confidence)};
     else if(harmonic.root===suggestion.root&&harmonic.quality===suggestion.quality)harmonic.confidence+=.09;
    }
    if(harmonic){
     const agree=supported&&ai.chord.root===harmonic.root&&ai.chord.quality===harmonic.quality;
     const direct=harmonic.pcs.filter(pc=>prominent.some(q=>wrap(q.midi)===pc&&q.dist<.34&&q.prominence>10)).length;
     if(mass&&prominent[0]?.strength>2.9*(prominent[1]?.strength||0)&&single>.78||harmonic.confidence<.555||direct<2||!agree&&direct<3&&(focus<.55||harmonic.quality.startsWith('sus')))harmonic=null;
    }
   }
   if(!mono&&!harmonic&&!oneNote&&peak>.125){
    const evidence=ai?.chord||ai?.basic;
    // When the band is quieter than the singer, let independent concurrent
    // model frames confirm a chord that can still be heard in this window.
    if(evidence&&harmonyCoherence>.2&&focus>.32&&count>=5){
     const active=evidence.pcs.filter(i=>chroma[i]/peak>.112).length;
     const centres=evidence.pcs.filter(i=>tones.some(n=>wrap(n.midi)===i&&n.strength>.14&&n.dist<.35)).length;
     if(active>=2&&centres>=2&&(ai?.chord||centres>=3)&&(active===evidence.pcs.length||focus>.46&&bass.value&&evidence.pcs.includes(wrap(bass.value.id))))
      harmonic={...evidence,confidence:.705};
    }
   }
   const changeQuality=harmonic&&harmonic.root===lastChord?.root&&harmonic.quality!==lastChord.quality;
   let settle=.28;
   const anchored=harmonic&&base&&!harmonic.quality.startsWith('sus')&&harmonic.root===base.midi%12&&base.confidence>.45&&
     harmonic.confidence>.8&&spec.concentration>.62&&harmonic.pcs.every(j=>chroma[j]>.13*peak);
   if(changeQuality)settle=anchored&&harmonic.confidence>.85?.19:.29;
   else if(harmonic&&(layered||anchored)){
    if(layered&&!harmonic.quality.startsWith('sus')&&harmonic.confidence>.89&&focus>.72&&spec.concentration>.74)settle=.095;
    else if(harmonic.confidence>.82&&focus>.68)settle=.14;
    else if(harmonic.confidence>.68&&focus>.5)settle=.19;
   }
   const current=chordTracker.update(harmonic&&{...harmonic,id:harmonic.root+':'+harmonic.quality},
     t,settle,oneNote?.48:1.16);
   lastChord=current.value;
   const b=bass.value?.id,bc=b==null?null:wrap(b);
   const inv=inversion.update(lastChord&&bc!=null&&bc!==lastChord.root&&lastChord.pcs.includes(bc)?{id:lastChord.id+'/'+bc,pc:bc}:null,t,.37,.14).value;
   const valid=lastChord&&current.age<.285;
   const vec=zero();
   if(!mono&&peak>.1&&periodic){
    for(let i=0;i<12;i++){
     const power=chroma[i]/peak;
     vec[i]=power>.12?Math.pow(power,1.42):0;
     if(ai&&ai.chroma[i]>.12&&power>.066)vec[i]+=.48*ai.chroma[i];
    }
    const total=sum(vec);if(total)for(let i=0;i<12;i++)vec[i]/=total;
   }
   feed({sound:true,ax,ay,mass,v:!mono&&peak>.1&&periodic?vec:null,held:steady?lead.midi:null,phase:steady?lead.exact*2*Math.PI:0,long:t-pitchAt>.29,
    c:valid?lastChord:null,bass:bass.age<.11?b:null,co,si},t);
   return {...q,quiet:false,note:note?.midi??null,bass:b??null,hz:note?.hz,cents:note?Math.round(100*(note.exact-note.midi)):null,
    key:home,alternative:homeAlt,certain:sure,root:lastChord?.root,quality:lastChord?.quality,
    inversion:inv&&lastChord?.pcs.includes(inv.pc)&&inv.pc!==lastChord.root?inv.pc:null,
    chord:lastChord?label(lastChord.root,home)+lastChord.quality:null,
    held:!!lastChord&&current.age>.36,confidence:lastChord?.confidence||0,tuning};
  }
  return {process,reset,model};
 }
 return Object.freeze({create,pitch,level,spectrum,rank,key,note,degree,scale,label,estimate,modelFrame});
})();
