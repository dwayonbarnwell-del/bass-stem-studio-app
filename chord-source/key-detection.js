/* Key estimates use untransposed evidence only. Manual choices are applied by the player. */
globalThis.BassKeyDetection=(()=>{
  'use strict';
  const same=(a,b)=>!!a&&!!b&&a.rootPc===b.rootPc&&a.mode===b.mode;
  const pc=n=>(n%12+12)%12;
  const ordinary=k=>k&&['major','minor'].includes(k.mode);
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const major=[1,0,-1,0,-1,1,0,1,0,-1,0,2],minor=[-1,0,2,1,0,-1,0,1,1,0,1,0];
  function kind(value){
    const q=String(value||'').toLowerCase();
    if(q.includes('sus')||q==='5')return 0;
    if(q.includes('dim')||q==='min7b5')return 2;
    if(/^min|^m($|[0-9])/.test(q))return -1;
    return /^(maj|add|6|7|9|11|13|dom)/.test(q)?1:0;
  }
  function collect(chords,notes,sections,from,to){
    const bass=Array(12).fill(0),chroma=Array(12).fill(0),events=[];
    let bassTime=0,frames=0,weight=0,clear=0;
    for(const s of sections){
      if(!Array.isArray(s.chroma)||s.chroma.length!==12||!s.chroma.every(x=>Number.isFinite(x)&&x>=0))continue;
      const count=clamp(Number(s.frames)||0,0,30);
      for(let i=0;i<12;i++)chroma[i]+=s.chroma[i]*count;
      frames+=count;
    }
    for(const n of notes){
      const span=Math.min(to,n.end)-Math.max(from,n.start);
      if(!(span>=.1)||!Number.isFinite(n.midi))continue;
      const w=Math.min(2,span)*(n.manual?1:clamp(+n.confidence||.5,.15,1))*(n.isFill ? .25 : 1);
      bass[pc(Math.round(n.midi))]+=w;bassTime+=w;
    }
    for(const c of chords){
      const start=Math.max(from,c.start),end=Math.min(to,c.end);
      if(!(end-start>=.12)||!Number.isInteger(c.rootPc)||c.rootPc<0||c.rootPc>11)continue;
      const quality=kind(c.quality),certainty=c.manual?1:clamp(+c.confidence||.5,.12,1)*(c.uncertain ? .28 : 1);
      const w=Math.min(end-start,6)*certainty*(quality?1:.58);
      weight+=w;
      if(quality&&certainty>=.45)clear+=w;
      events.push({root:c.rootPc,quality,w,start,end,certainty,dominant:/^(7|9|11|13|dom)/.test(c.quality)});
    }
    return {bass,bassTime,chroma,frames,events,weight,clear,duration:to-from,to};
  }
  function estimate(e,scoreAudioKey){
    const {events,weight,clear,duration,bass,bassTime,frames,chroma}=e;
    // Ignore brief fragments, repeated guesses on one chord and predominantly uncertain evidence.
    const usable=clear>=Math.min(8,duration*.18)&&clear>=2.5&&weight>=duration*.08&&
      new Set(events.filter(c=>c.certainty>=.4).map(c=>c.root)).size>=3;
    const audio=frames>=6?scoreAudioKey(chroma,true):null;
    const candidates=[];
    for(const mode of ['major','minor'])for(let rootPc=0;rootPc<12;rootPc++){
      const isMinor=mode==='minor',degrees=isMinor?minor:major;
      let fit=0,tonic=0,resolutions=0,arrival=0,last=null,ending=0;
      for(const c of events){
        const d=pc(c.root-rootPc),target=degrees[d];
        const compatible=target&&(c.quality===target||!c.quality||(isMinor&&d===7&&c.quality===-1));
        const home=d===0&&compatible&&c.quality!==0;
        let value=compatible?(home?1.32:d===7||d===5 ? .93 : .73):target?-.52:-.9;
        if(c.dominant&&d===7)value+=.24;
        fit+=c.w*value;
        if(home){
          tonic+=c.w;
          if(c.certainty>=.4&&c.end>=e.to-Math.min(6,duration*.15))ending=.07;
          if(last&&c.start-last.end<2.5&&c.start>=last.end-.08&&last.certainty>=.35&&c.certainty>=.35){
            const previous=pc(last.root-rootPc);
            const strength=previous===7?1:previous===5 ? .68 : isMinor&&previous===10 ? .52 : 0;
            if(strength){arrival+=strength*Math.min(c.w,last.w);resolutions++;}
          }
        }else if(c.end>=e.to-2&&c.certainty>=.4)ending=0;
        if(c.certainty>=.35)last=c;
      }
      let bassFit=0,audioFit=0;
      for(let i=0;i<12;i++){
        const d=pc(i-rootPc),inScale=degrees[d]||(isMinor&&d===11);
        bassFit+=bass[i]*(d===0?1:inScale ? .18 : -.85);
        audioFit+=chroma[i]*(inScale?1:-1);
      }
      const spectral=audio?.find(a=>a.rootPc===rootPc&&a.mode===mode)?.score||0;
      const harmony=weight?(fit+Math.min(arrival*.78,weight*.21))/weight+ending:0;
      const bassScore=bassTime>=3?bassFit/bassTime:0;
      const sound=audio?spectral*.65+.35*audioFit/frames:0;
      const score=(usable?harmony:0)+(usable ? .24 : .14)*bassScore+(usable ? .28 : 1)*sound;
      candidates.push({rootPc,mode,score,resolutions,home:tonic/(weight||1),spectral,harmony});
    }
    candidates.sort((a,b)=>b.score-a.score);
    const top=candidates[0],margin=top.score-candidates[1].score;
    const strong=usable&&top.harmony>.5&&top.home>.075&&margin>=.075&&
      (top.resolutions>0||top.home>.19||top.spectral>.65);
    const audioOnly=!usable&&frames>=12&&top.spectral>=.63&&margin>=.065;
    return {key:top,margin,strong,audioOnly,usable,candidates};
  }
  // A short excerpt may have enough harmony for a clear cadence before
  // there is a useful long-term pitch histogram. Require both signals.
  function endingKey(e,decision){
    if(e.duration>30||e.frames<6||e.events.length<3||e.weight<e.duration*.09)return null;
    const [pre,dom,home]=e.events.slice(-3);
    // Local guesses retain their uncertainty. Only a sustained, close
    // sequence can resolve a tie, never a gap, an overlap or a single note.
    if([pre,dom,home].some(c=>c.certainty<.21||c.end-c.start<.5)||
       dom.start<pre.end-.08||home.start<dom.end-.08||
       dom.start-pre.end>.52||home.start-dom.end>.52||e.to-home.end>1.15||
       home.dominant||Math.abs(home.quality)!==1||dom.quality!==1||pc(dom.root-home.root)!==7)return null;
    const degree=pc(pre.root-home.root),minorHome=home.quality===-1;
    if(!((degree===5&&pre.quality===home.quality)||(degree===2&&pre.quality===(minorHome?2:-1))))return null;
    const top=decision.candidates[0],k=decision.candidates.find(v=>
      v.rootPc===home.root&&v.mode===(minorHome?'minor':'major'));
    if(!k||k.spectral<.70||k.harmony<.81||k.home<.095||top.score-k.score>.08)return null;
    if(k!==top&&(k!==decision.candidates[1]||k.harmony<top.harmony+.06))return null;
    return k;
  }
  function resolve({duration,prior,chords=[],notes=[],sections=[],parse,scoreAudioKey}){
    const result={song:prior,local:sections.map(()=>null)};
    if(!(duration>0)||!Number.isFinite(duration))return result;
    const raw=sections.map(s=>s.scale?parse(s.scale):null);
    const evidence=collect(chords,notes,sections,0,duration);
    const global=estimate(evidence,scoreAudioKey);
    // Explicit modal labels need separate evidence. Never force them into the major/minor model.
    if(prior&&!ordinary(prior))return result;
    const votes=new Map();
    for(let i=0;i<raw.length;i++)if(ordinary(raw[i])){
      const k=raw[i],id=k.rootPc+k.mode;
      const vote=votes.get(id)||{key:k,seconds:0};
      vote.seconds+=Math.max(0,sections[i].end-sections[i].start);votes.set(id,vote);
    }
    const majority=[...votes.values()].sort((a,b)=>b.seconds-a.seconds)[0];
    const best=global.key,second=global.candidates[1];
    // Relative keys share a scale. A small gap between them does not support a distant earlier guess.
    const signature=k=>pc(k.rootPc+(k.mode==='minor'?3:0));
    const old=prior&&global.candidates.find(k=>same(k,prior));
    const sharedScale=global.usable&&old&&best.home>.09&&best.harmony>.55&&
      signature(best)===signature(second)&&signature(best)!==signature(old)&&
      best.score-old.score>=.16&&best.score-global.candidates[2].score>=.1&&global.margin>=.025;
    // Repeated tentative chords can break a tie for a new song, never replace
    // a prior key. The pitch distribution and the chord fit must agree.
    const corroborated=!prior&&!global.usable&&evidence.frames>=12&&evidence.weight>=duration*.08&&
      evidence.events.length>=6&&new Set(evidence.events.map(c=>c.root)).size>=3&&
      best.spectral>=.72&&best.harmony>=.82&&best.home>.1&&
      global.candidates.every(c=>c===best||best.harmony-c.harmony>=.12)&&
      (global.margin>=.025||signature(best)===signature(second)&&best.score-global.candidates[2].score>=.08);
    // Short two-chord loops can fit several keys equally well.
    const sparse=duration<12&&evidence.events.length>=2&&
      new Set(evidence.events.map(c=>c.root)).size<3;
    const ending=!prior&&!global.usable?endingKey(evidence,global):null;
    if(ending)result.song=ending;
    else if(global.strong||sharedScale||corroborated||(global.audioOnly&&(!prior||global.margin>=.11||same(best,majority?.key))))result.song=best;
    else if(!global.usable&&!sparse&&majority&&majority.seconds>=duration*.6&&(!prior||majority.seconds>=45))result.song=majority.key;
    if(!sections.length||sparse||ending&&sections.length===1)return result;
    // Evaluate non-overlapping blocks independently. A held dominant or one borrowed chord is not a modulation.
    const local=sections.map((s,i)=>{
      if(!raw[i]||same(raw[i],result.song))return null;
      const e=collect(chords,notes,[s],s.start,s.end);
      const decision=estimate(e,scoreAudioKey);
      const supported=decision.strong&&same(decision.key,raw[i]);
      const solo=supported&&decision.margin>=.15&&decision.key.resolutions>=2&&e.duration>=15;
      const sustained=same(raw[i-1],raw[i])||same(raw[i+1],raw[i]);
      if(solo||(sustained&&supported))return raw[i];
      if(!e.frames&&!e.events.length&&!global.strong&&sustained&&s.score>=.72)return raw[i];
      if(!e.frames&&!e.events.length&&!result.song&&s.score>=.85)return raw[i];
      if(!decision.usable&&sustained&&decision.audioOnly&&same(raw[i],decision.key)&&decision.margin>=.09)return raw[i];
      return null;
    });
    result.local=local;
    return result;
  }
  return {resolve};
})();
