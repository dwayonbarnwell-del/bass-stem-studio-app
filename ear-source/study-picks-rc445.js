/* Original bass studies. Times are in twelfths of a beat, pitches follow the chord.
   Keep the identities and the order of the stored repertoire independent of menu rank. */
window.BassStudyPicks=(()=>{
 'use strict';
 const P=window.BassPracticeCore,F=window.BassFillCore,Q=window.BassCuratedStudies,
  D=window.BassPracticeCatalogue,G=window.BassStudyGroups,H=window.BassRehearsalHarmony,
  B=window.BassSuppliedDrums,L=window.BassCommonLines,R=window.BassRegister;
 const pc=n=>(n%12+12)%12,bass=c=>Number.isInteger(c.bassPc)?c.bassPc:c.rootPc;
 const voice=L.voice;
 const names={slide:'Slide & land',ghost:'Ghost pickup',reply:'High reply',hold:'Late reply',
  skip:'Broken thirds',fall:'Five note fall',turn:'Triplet turn',wrap:'Enclosure',
  walk:'Walk home',space:'Leave space',bounce:'Offbeat lift',answer:'Call & reply'};
 // Each style has a written bass rhythm, a second bar, two short fills and two runs.
 // x is a muted pluck, a is a neighbouring note of the destination, / is a slide.
 const styles={
  worship: ['0r 24f 33r','0r 18t 24f 36a','hold slide','fall skip','1564'],
  gospel:  ['0r 9r 18f 24o 32f','0r 15t 21f 30r 40a','slide ghost','turn wrap','6251'],
  rnb:     ['0r 15x 18f 27r','0r 9r 21/t 30f 39a','slide ghost','fall wrap','1625'],
  soul:    ['0r 9x 12t 18f 30r','0r 18/t 24f 33t 42a','ghost reply','fall skip','6415'],
  funk:    ['0r 6x 9o 18f 24r 33x','0r 9x 15f 21o 30r 42a','ghost reply','skip wrap','1625'],
  jazz:    ['0r 12t 24f 36a','0r 12f 24t 36a','hold slide','wrap skip','1625'],
  blues:   ['0r 8r 12t 24f 32t','0r 12t 20f 24r 36a','slide hold','turn wrap','1451'],
  highlife:['0r 9t 15f 24o 33f','0r 6f 15t 21r 30f 42a','reply ghost','skip fall','1451'],
  praise:  ['0r 9f 18r 24o 33f','0r 6r 15t 24f 30o 42a','reply slide','turn skip','1625'],
  afrobeat:['0r 9x 15f 21r 30t','0r 9f 18r 27o 36f 42a','ghost hold','skip fall','1451'],
  nigerian68:['0r 8f 12r 20t 24f 32r','0r 8t 16f 24o 32f 40a','reply hold','turn fall','1451'],
  woro:    ['0r 8f 16r 24o 32t','0r 12f 20t 24r 32f 44a','hold reply','turn skip','2514'],
  ariaria: ['0r 8r 12f 20r 24t 32f','0r 8f 16t 24o 32f 40a','reply slide','turn fall','1451'],
  makossa: ['0r 6o 15f 21t 30r','0r 9f 18o 24t 33f 42a','ghost slide','fall skip','6415'],
  seben:   ['0r 6f 12o 21f 27t 33r','0r 9o 15f 21t 30r 39a','reply ghost','skip fall','1451'],
  soukous: ['0r 6t 12f 18o 27f 33t','0r 12f 18r 27t 33f 39a','slide reply','fall skip','1564'],
  zouk:    ['0r 9f 18r 30o','0r 9r 18f 27t 42a','hold slide','fall wrap','6415'],
  sungura: ['0r 6t 15f 21t 27o 33f','0r 6f 15t 24o 33f 39a','ghost reply','skip fall','1451'],
  mbalax:  ['0r 9f 15t 24r 33o','0r 9r 15f 21x 27o 39a','ghost hold','turn skip','1564'],
  mbaqanga:['0r 6t 18f 24r 30t','0r 9t 18f 24o 36f 42a','reply slide','skip fall','1451']
 };
 const stylesForBand={funk:'fusion',seben:'soukous'};
 const triplet=new Set(['woro','ariaria','nigerian68','blues']);
 const phrases=new Map();
 function parse(s){
  if(!phrases.has(s))phrases.set(s,s.split(' ').map(t=>{
   const [,at,slide,code]=/^(\d+)(\/?)(.)$/.exec(t);
   return {at:+at,code,slide:!!slide};
  }));
  return phrases.get(s);
 }
 function chord(degree,key,scale){
  const root=scale[degree-1],third=pc(scale[(degree+1)%7]-root),fifth=pc(scale[(degree+3)%7]-root);
  return {rootPc:pc(key+root),quality:fifth===6?'dim':third===3?'min':'maj'};
 }
 function shape(c,key){
  const root=voice(c.rootPc),tones=H.chordTones({...c,bassPc:c.rootPc}),q=String(c.quality||'maj').toLowerCase();
  const has=n=>tones.has(pc(root+n)),inside=n=>!key||key.scale.includes(pc(root+n-key.tonic));
  const third=/sus2/.test(q)?2:/sus/.test(q)?5:/^5$|power/.test(q)?7:has(3)?3:4;
  const fifth=has(6)&&/dim|b5|♭5/.test(q)?6:/aug/.test(q)?8:7;
  const extra=third===3?10:9;
  return {r:voice(bass(c)),o:voice(bass(c))+12,t:root+third,f:root+fifth,
   e:root+(inside(extra)&&fifth===7?extra:fifth),d:root+(inside(2)?2:inside(1)?1:third),u:root+12};
 }
 function steps(target,start,key){
  const inside=n=>!key||key.scale.includes(pc(n-key.tonic));
  const lower=target-(inside(target-1)?1:2),upper=target+(inside(target+1)?1:2);
  const approach=start<=target&&lower>=35?lower:upper;
  return {a:approach,l:target-1,h:target+1,b:lower,v:upper};
 }
 function phrase(pick,c,next,key,bar=0,decorate=true){
  const {style,kind,move}=pick,[call,answer]=styles[style],swing=triplet.has(style);
  const pitches=shape(c,key),target=voice(bass(next||c));
  Object.assign(pitches,steps(target,pitches.r,key));
  const rising=target>pitches.r,close=Math.abs(target-pitches.r)<=2;
  const chordTones=H.chordTones(c),trip=move==='turn'||swing;

  let events,fillFrom=48;
  const prefix=(until)=>parse(call).filter(n=>n.at<until);
  if(kind==='basslines'){
   events=parse(bar%2?answer:call);
   if(decorate&&move==='walk'){
    // A chord-tone pulse followed by a short walk into the actual next bass.
    events=bar%2===0?parse('0r 12t 24f 36a'):parse(swing?'0r 12f 24t 36v 44l':'0r 12f 24t 36v 42l');
    if(style!=='jazz'&&bar%2===0)events=prefix(24).concat(parse(prefix(24).at(-1).code==='f'?'24t 36a':'24f 36a'));
   }else if(move==='answer'&&bar%2===1&&decorate){
    events=prefix(18).concat(parse(swing?'20t 24f 32e 36f 44a':'18/t 24f 33e 36f 42a'));
   }else if(move==='bounce'){
    events=bar%2?parse(answer):prefix(24).concat(parse(swing?'24o 32f 40r':'24o 33f 42r'));
   }else if(move==='space'){
    events=bar%2?parse(answer):prefix(25).filter(n=>n.code!=='x').slice(0,3);
   }
   if(!decorate)events=events.filter(n=>!['a','b','v','h','l'].includes(n.code));
  }else if(!decorate){
   events=parse('0r 24r');
  }else{
   const tail={
    slide: rising&&!close?(target-pitches.t===1?(swing?'28e 36f 40/t':'27e 36f 42/t'):
      (swing?'28e 32/f 40t 44a':'27e 33/f 39t 45a')):
      (swing?'28o 36/f 40t 44a':'27o 33/f 39t 45a'),
    ghost:swing?'28x 32t 40f 44a':'27x 30t 36f 42a',
    reply:swing?'24o 32e 36f 44a':'24o 33e 36f 42a',
    hold:swing?'32t 40f 44a':'33t 39f 45a',
    skip:swing?'16r 20t 24d 28f 32t 36e 40f 44a':'15r 18t 24d 27f 30t 36e 39f 45a',
    turn:rising?'16t 20f 24o 28e 32f 36t 40d 44a':'16f 20o 24e 28f 32t 36r 40d 44a',
    fall:swing?'16/u 20e 24f 28t 32d 36r 44a':'15/u 21e 24f 30t 33d 36r 42a',
    wrap:rising?'12t 18f 24o 30f 36t 42v 45l':'12f 18o 24e 30f 36t 42b 45h'
   }[move];
   const end=parse(tail);
   fillFrom=end[0].at;
   events=prefix(Math.min(fillFrom-(trip?3:2),kind==='runs'?12:22)).concat(end);
  }
  const out=[];
  for(const [i,n] of events.entries()){
   const ghost=n.code==='x',gap=((events[i+1]?.at??48)-n.at)/12;
   let midi=ghost?pitches.r:pitches[n.code];
   // Approach from above at the bottom of the five-string practice range.
   if(midi<35)midi=target+(n.code==='l'?1:2);
   const previous=out.at(-1);
   if(!ghost&&n.code==='a'&&previous?.midi===midi)midi=midi>target&&target>35?target-1:target+1;
   if(!ghost&&n.code==='e'&&midi===pitches.f)midi=pitches.u;
   if(n.code==='v'&&target===35)midi=37;
   if(n.code==='b'&&target===35)midi=37;
   const bright=['funk','praise','afrobeat','ariaria','highlife','soukous','seben','sungura','mbalax','mbaqanga'].includes(style);
   const held=style==='worship'||style==='soul'||style==='rnb';
   const accent=n.at%12===0,link=gap<=.5&&n.at>=fillFrom;
   const gate=ghost?.19:link?.88:n.slide?.92:bright?(accent?.71:.51):held?.9:accent?.83:.7;
   const length=ghost?Math.min(gap*.74,.14):gap*gate;
   const slide=n.slide&&!ghost;
   out.push({beat:n.at/12,length,midi,velocity:ghost?47:i===0?99:n.at===fillFrom?91:accent?88:link?76:80,
    role:ghost?'muted':n.at>=fillFrom?kind==='runs'?'run':'fill':!i?'landing':chordTones.has(pc(midi))?'chord':'passing',
    articulation:ghost?'muted':link?'legato':bright?'detached':'held',
    ...ghost?{ghost:true}:{},...slide?{slideFrom:midi-(midi>36?2:1),slideSeconds:.055}:{}});
  }
  return connect(out,target,decorate,chordTones);
 }
 // Choose octaves for the whole gesture. Keep the downbeat fixed, protect the
 // last approach, and leave enough time for an intentional octave movement.
 function connect(events,target,decorate,chordTones){
  const notes=events.filter(n=>!n.ghost);
  if(notes.length<2)return events;
  const end=notes.at(-1);
  const goal=decorate?target:null;
  let paths=[{midi:notes[0].midi,cost:0}];
  function jump(d,gap){
   const steep=gap<.39?5:gap<.74?8:12;
   return .035*d+Math.max(0,d-steep)**2*.68+Math.max(0,d-12)*9;
  }
  for(let i=1;i<notes.length;i++){
   const n=notes[i],prev=notes[i-1],gap=n.beat-prev.beat;
   const pitches=[n.midi];
   if(!(n===end&&goal!==null&&Math.abs(n.midi-goal)<=2)){
    for(const offset of [-12,12])if(n.midi+offset>=35&&n.midi+offset<=59)pitches.push(n.midi+offset);
   }
   paths=pitches.map(midi=>{
    const score=p=>p.cost+jump(Math.abs(p.midi-midi),gap)+(p.midi===midi&&prev.midi!==n.midi?8:0);
    const parent=paths.reduce((a,b)=>score(a)<=score(b)?a:b);
    const cost=score(parent)+(midi===n.midi?0:1.5)+(n===end&&goal!==null?jump(Math.abs(midi-goal),4-n.beat):0);
    return {parent,midi,cost};
   });
  }
  let path=paths.reduce((a,b)=>a.cost<=b.cost?a:b);
  for(let i=notes.length-1;i>0;i--){
   const n=notes[i];
   if(n.slideFrom!=null)n.slideFrom+=path.midi-n.midi;
   n.midi=path.midi;path=path.parent;
  }
  // On a fast run, bridge a wide leap with a nearby chord tone.
  // Neither the destination nor the final approach can move.
  for(let i=notes.length-1;i>=2;i--){
   const a=notes[i-2],b=notes[i-1],c=notes[i];
   if(c.beat-b.beat>=.39||Math.abs(c.midi-b.midi)<=7||b.slideFrom!=null)continue;
   const candidates=[];
   for(let m=Math.max(35,c.midi-7);m<=Math.min(59,c.midi+7);m++){
    if(m===c.midi||!chordTones.has(pc(m))||Math.abs(m-a.midi)>(b.beat-a.beat<.39?7:12))continue;
    candidates.push({m,cost:Math.abs(m-b.midi)+Math.abs(m-c.midi)*.5+(m===a.midi?10:0)});
   }
   if(candidates.length){b.midi=candidates.sort((x,y)=>x.cost-y.cost)[0].m;b.role='chord';}
   else if(c!==end&&c.slideFrom==null){
    const d=notes[i+1];
    for(let m=Math.max(35,b.midi-7);m<=Math.min(59,b.midi+7);m++){
     if(m===d.midi||m===b.midi||!chordTones.has(pc(m))||Math.abs(m-d.midi)>7)continue;
     c.midi=m;c.role='chord';break;
    }
   }
  }
  return events;
 }
 const specs=[],beds=new Map();
 function install(style,kind,move,degrees){
  const code=degrees||move,id=['study445',style,kind,code].join('-');
  const title=degrees?degrees.split('').join(' ')+' · '+names[move]:names[move];
  const pick={id,kind,style,move,title,degrees:degrees?.split('').map(Number)},practiceStyle=style;
  if(degrees){
   pick.index=P.lines.length;
   P.lines.push({id,name:title,practiceStyle,degrees:pick.degrees,mode:'major',pick});
  }else{
   const entry=Q.register({id,kind,title,mode:'major',practiceStyle,culturalStyle:style,genre:style,notes:[],pick,rank:0,tier:0});
   pick.index=entry.index;
  }
  specs.push(pick);
 }
 for(const [style,[,,fills,runs,progression]] of Object.entries(styles)){
  install(style,'basslines','walk','251');
  install(style,'basslines','answer','4536');
  install(style,'basslines',style==='worship'||style==='rnb'||style==='soul'?'space':'bounce',progression);
  for(const move of fills.split(' '))install(style,'fills',move);
  for(const move of runs.split(' '))install(style,'runs',move);
 }
 const spec=(kind,i)=>kind==='basslines'?P.lines[Number(i)]?.pick:Q.get(kind,i)?.pick;
 function build(pick,opts){
  const mode=opts.mode==='minor'?'minor':'major',key=pc(Math.round(Number(opts.key)||0)),scale=F.scales[mode];
  const from=Number(opts.from)||1,to=Number(opts.to)||4,degrees=pick.degrees||[from,to];
  const bpm=Math.max(40,Math.min(220,Number(opts.bpm)||90)),bass=[],chords=[];
  const list=degrees.map(d=>chord(d,key,scale)),style=stylesForBand[pick.style]||pick.style;
  if(!beds.has(style))beds.set(style,B.byStyle(style).filter(l=>!l.vocal));
  const pool=beds.get(style);
  const loop=pool[({basslines:0,fills:1,runs:2}[pick.kind])%Math.max(1,pool.length)];
  const label=c=>F.names[c.rootPc]+(c.quality==='min'?'m':c.quality==='dim'?'dim':'');
  list.forEach((c,i)=>{
   const beat=i*4,d=degrees[i]-1;
   for(const j of (style==='jazz'?[0,2,4,6]:[0,2,4]))chords.push({midi:48+key+scale[(d+j)%7]+12*Math.floor((d+j)/7),beat,length:3.76,velocity:47,role:'chord'});
   if(!pick.degrees&&i===1){
    bass.push({midi:voice(c.rootPc),beat,length:2.75,role:'landing',velocity:100});return;
   }
   for(const n of phrase(pick,c,list[(i+1)%list.length],{tonic:key,scale},i))bass.push({...n,beat:beat+n.beat});
  });
  return {kind:pick.kind,idea:pick.index,key,mode,bpm,beats:list.length*4,bass,chords,title:pick.title,practiceStyle:style,seriesDrum:loop?.id,
   ...pick.degrees?{degrees,part:0}:{from,to,source:voice(list[0].rootPc),target:voice(list[1].rootPc),fromChord:label(list[0]),toChord:label(list[1]),curated:Q.get(pick.kind,pick.index)},
   heading:degrees.join(' → '),pick};
 }
 for(const core of [P,Q]){
  const previous=core.make;
  core.make=function(kind,opts={}){
   const entry=spec(kind,opts.idea);
   return entry?build(entry,opts):previous(kind,opts);
  };
 }
 // Rank the emitted music, including octave placement and rhythm. No popularity data.
 // Cache small summaries only. Menu membership is rebuilt from the current visible items.
 const cache=new Map();
 const changes=['251','1564','6415','1625','4536','6251','1451','1645','3625','1454','4561','1465'];
 function features(plan,kind,tempo=100){
  const line=kind==='basslines',clip=kind==='uploaded';
  const ns=plan.bass.filter(n=>!n.ghost&&Number.isFinite(n.midi));
  const bars=window.BassStudyDisplay.segments(plan);
  if(!ns.length||(!bars.length&&!clip))return {score:-200,shape:''};
  let score=0,arrivals=0,steps=0,chordHits=0,anchors=0,hops=0,rapid=0,overlap=0,slides=0,ghost=0;
  const ticks=[],pitches=[],ns0=ns[0];
  const limit=clip?Math.min(8,plan.beats):plan.beats;
  const sample=ns.filter(n=>n.beat<limit-.0001),count=sample.length;
  if(!count)return {score:-200,shape:''};
  // Most recorded excerpts have pitches but no verified chord chart. Rank
  // their playability and confidence without inventing a chord underneath.
  const changes=clip?[]:bars.filter(b=>b.beat<limit);
  for(const b of changes){
   const on=sample.find(n=>Math.abs(n.beat-b.beat)<.055);
   if(on&&pc(on.midi)===b.rootPc)arrivals++;
   const before=sample.findLast(n=>n.beat<b.beat-.055)||(line?sample.at(-1):null);
   if(before&&on&&Math.abs(on.midi-before.midi)<=2&&on.midi!==before.midi)steps++;
   const tones=new Set(plan.chords.filter(n=>n.beat===b.beat).map(n=>pc(n.midi)));
   for(const n of sample)if(n.beat>=b.beat&&n.beat<b.end&&Math.abs(n.beat-Math.round(n.beat))<.05){
    anchors++;if(tones.has(pc(n.midi)))chordHits++;
   }
  }
  for(const [i,n] of sample.entries()){
   if(n.slideFrom!=null)slides++;
   const prev=sample[i-1];
   if(prev){
    const gap=n.beat-prev.beat,interval=Math.abs(n.midi-prev.midi),seconds=gap*60/tempo;
    if(interval>12||(interval>7&&seconds<.19))hops++;
    if(seconds<.095)rapid++;
    if(gap<prev.length-.036||gap<=0)overlap++;
   }
   if(n.beat<4){ticks.push(Math.round(n.beat*12));pitches.push(n.midi-ns0.midi);}
  }
  ghost=plan.bass.some(n=>n.ghost);
  const density=line||clip?count*4/limit:ticks.length;
  const ideal=kind==='runs'?8:kind==='fills'?5:5.5;
  const lead=sample.findLast(n=>n.beat<3.99);
  const landing=sample.find(n=>Math.abs(n.beat-4)<.04);
  const distance=lead&&landing?Math.abs(lead.midi-landing.midi):null;
  if(clip){
   const confidence=sample.reduce((s,n)=>s+(n.confidence??.5),0)/count;
   const spaced=sample.filter((n,i)=>i===0||n.beat-sample[i-1].beat>=.2).length/count;
   score+=14+10*confidence+4*spaced;
   if(plan.keyUncertain)score-=2;
  }else score+=12*arrivals/Math.max(1,changes.length)+9*chordHits/Math.max(1,anchors)+7*steps/Math.max(1,changes.length-(line?0:1));
  score+=Math.max(-8,7-Math.abs(density-ideal)*2);
  score-=Math.min(16,hops*(line?3:6)+rapid*4+overlap*9);
  score+=slides?2:0;score+=ghost?2:0;
  score-=sample.filter(n=>n.review).length*8/count;
  if(!line&&!clip){
   if(distance===1||distance===2)score+=5;
   if(distance===0||distance>7)score-=7;
   if(lead?.beat>=3.25)score+=3;
   if(kind==='fills'&&ticks.length>1&&ticks[1]>=15)score+=2;
   if(kind==='runs'&&new Set(pitches).size>=5)score+=3;
  }
  const offbeat=ticks.some(t=>t%12>=3&&t%12<=9);
  const technique=ghost?'Ghost note':slides?'Slide':ticks.filter(t=>t%12===4||t%12===8).length>=2?'Triplets':
   pitches.some((n,i)=>i>0&&Math.abs(n-pitches[i-1])===12)?'Octaves':
   distance===1?'Half step':distance===2?'Whole step':offbeat?'Offbeat':'Chord tones';
  return {score,technique,shape:ticks.join('.')+'/'+pitches.join('.'),ticks:ticks.join('.'),offbeat,steps,hops};
 }
 function assess(kind,value,from,to,key,bpm){
  const clip=value.startsWith('clip:'),line=kind==='basslines';
  const [index,section='0']=value.replace(/^clip:/,'').split('/'),idea=+index,part=+section;
  const pick=clip?null:spec(kind,idea),entry=!line&&Q.get(kind,idea);
  const cacheKey=[kind,value,line?0:from,line?0:to,clip?0:key,clip?0:bpm].join(':');
  if(cache.has(cacheKey))return cache.get(cacheKey);
  let plan;
  if(clip)plan=window.BassUploadedCore.practicePlan(index,'phrase-'+part);
  else{
   const mode=line?P.lines[idea]?.mode||'major':'major';
   plan=P.make(kind,{key,mode,from,to,bpm,idea,part:line?part:null});
   if(!pick)plan=R.plan(plan);
  }
  const tempo=clip?plan.bpm:bpm||plan.recordedStudy?.nativeBpm||window.BassAccompaniment.resolve(plan).loop.bpm;
  const f=features(plan,clip?'uploaded':kind,tempo);
  const progression=line?(plan.degrees||[]).join(''):'';
  const genre=pick?.style||(!line?G.groupOf(kind,idea):clip?'':window.BassAccompaniment.category(P.lines[idea]));
  if(entry?.recordedStudy&&window.BassCulturalStudies.nativeMatch(entry,from,to))f.score+=5;
  if(genre==='nigerian68'&&f.technique==='Triplets')f.score+=4;
  if(f.offbeat&&['funk','rnb','highlife','afrobeat','praise','soul','makossa'].includes(genre))f.score+=3;
  if(line&&changes.includes(progression))f.score+=5;
  if(!line&&plan.mode!=='major')f.score-=2;
  if(pick){
   const interval=pc(F.scales.major[to-1]-F.scales.major[from-1]);
   if(line)f.score+=pick.move==='walk'?3:2;
   else if([5,7].includes(interval))f.score+=['turn','slide','wrap'].includes(pick.move)?4:0;
   else if([1,2,10,11].includes(interval))f.score+=['hold','ghost','skip'].includes(pick.move)?4:0;
   else f.score+=['reply','fall','wrap'].includes(pick.move)?3:0;
  }
  const result={...f,pick,progression,clip};
  if(cache.size>=600)cache.delete(cache.keys().next().value);
  cache.set(cacheKey,result);
  return result;
 }
 // Rank distinct musical ideas. Leave the rest in their familiar numbered order.
 function choose(features,limit,line){
  const top=[],pool=[...features].filter(r=>Number.isFinite(r.score)&&r.score>0);
  const adjusted=r=>r.score-top.reduce((loss,a)=>loss+
    (r.shape&&r.shape===a.shape?80:r.ticks&&r.ticks===a.ticks?6:0)+
    (line&&r.progression&&a.progression===r.progression?16:0)+
    (r.technique&&r.technique===a.technique?4:0),0);
  while(pool.length&&top.length<limit){
   pool.sort((a,b)=>adjusted(b)-adjusted(a)||a.order-b.order);
   const i=pool.findIndex(r=>adjusted(r)>0&&(!r.pick||top.filter(t=>t.pick).length<2));
   if(i<0)break;
   top.push(pool.splice(i,1)[0]);
  }
  return top;
 }
 function promote(select,picks,label){
  if(!picks.length)return;
  const group=document.createElement('optgroup');group.label=label;
  for(const {option} of picks)group.append(option);
  select.prepend(group);
  for(const g of [...select.children])if(g.tagName==='OPTGROUP'&&!g.children.length)g.remove();
 }
 function menu(select,kind,from,to,key,bpm,filter){
  const line=kind==='basslines',candidates=[];
  for(const [order,option] of Array.from(select.options).entries()){
   try{
    const r=assess(kind,option.value,from,to,key,bpm);
    candidates.push({...r,order,option});
    if(r.pick)option.textContent=names[r.pick.move];
    option.dataset.cue=r.pick?'':r.technique||'';
   }catch{/* Keep an unavailable recording in its original section. */}
  }
  let matched=candidates;
  filter.hidden=true;
  if(line){
   const codes=[...new Set(candidates.filter(c=>!c.clip&&/^[1-7]{2,4}$/.test(c.progression)).map(c=>c.progression))];
   const previous=filter.value;
   const order=d=>changes.includes(d)?changes.indexOf(d):changes.length;
   codes.sort((a,b)=>order(a)-order(b)||a.localeCompare(b));
   filter.replaceChildren(new Option('All progressions',''),...codes.map(d=>new Option(d.split('').join(' → '),d)));
   filter.hidden=codes.length<2;
   filter.value=!filter.hidden&&codes.includes(previous)?previous:'';
   if(filter.value){
    matched=candidates.filter(c=>!c.clip&&c.progression===filter.value);
    const keep=new Set(matched.map(c=>c.option));
    for(const o of [...select.options])if(!keep.has(o))o.remove();
   }
  }
  const best=choose(matched,5,line);
  promote(select,best,line?'Top picks':'Top picks · '+from+' → '+to);
 }
 function rehearsal(style,context){
  const genre=style==='fusion'?'funk':style;
  if(!styles[genre]||!context?.grid?.points?.length)return [];
  const meter=context.grid.meter||4;
  const fullChanges=H.changes(context).filter(t=>{
   if(t.from.signature===t.to.signature||meter<3.95)return false;
   const span=H.beat(context,t.at)-H.beat(context,t.from.start);
   if(span<3.95||(span%meter>.015&&span%meter<3.95))return false;
   return !(context.quiet||[]).some(q=>q.start<t.at&&H.beat(context,q.end)>H.beat(context,t.at)-meter);
  });
  if(!fullChanges.length)return [];
  const rows=[],key=H.prepare(context).key;
  // A few bars suffice for scoring. Playback always uses the complete chart.
  const changes=fullChanges.slice(0,8);
  for(const pick of specs.filter(s=>s.style===genre)){
   if(!D.visible(pick.kind,pick.id)||pick.kind==='basslines'&&!D.visible(pick.kind,pick.id+'/0'))continue;
   if(pick.kind==='basslines'&&pick.move==='walk'&&genre!=='jazz')continue;
   const bars=changes.map((t,i)=>phrase(pick,t.from,t.to,key,i));
   const score=bars.slice(0,2).reduce((s,bar)=>s+window.BassRehearsalCore.patternScore(context.grid,context.rhythm,bar),0)/Math.min(bars.length,2);
   const fit=changes.reduce((s,t,i)=>{
    const notes=bars[i].filter(n=>!n.ghost),last=notes.at(-1),distance=Math.abs(last.midi-voice(bass(t.to)));
    const smooth=notes.every((n,j)=>!j||(n.beat-notes[j-1].beat)*60/(context.grid.bpm||100)>=.09);
    const move=pick.move,interval=t.interval;
    const match=[5,7].includes(interval)?['turn','slide','wrap','walk'].includes(move):
     [1,2,10,11].includes(interval)?['hold','ghost','skip','space'].includes(move):['reply','fall','wrap','answer'].includes(move);
    return s+(distance===1||distance===2?.25:0)+(match?.4:0)-(smooth?0:.5);
   },0)/changes.length;
   rows.push({pick,kind:pick.kind,id:pick.id,label:names[pick.move],style,shape:bars[0],score:score+.58+fit,family:'Practice studies'});
  }
  return rows;
 }
 function rehearseMenu(picker,featured,context){
  const options=new Map([...picker.options].map((o,i)=>[o.value,{option:o,order:i}]));
  const shown=new Set(),selected=[],seen=new Set();
  const shape=r=>r.shape.map(n=>[Math.round(n.beat*24),n.ghost?'x':n.semitones??n.midi]).join('/');
  const remember=r=>{selected.push(r);shown.add(r.id);seen.add(shape(r));};
  // Keep the actual song bass available and prefer choices that can be performed
  // over a real change. RehearsalIdeas already scores rhythm and harmony together.
  const available=featured.filter(row=>options.has(row.id)).sort((a,b)=>b.score-a.score);
  const playable=row=>!row.entry||!context||H.canPlace(row.entry,context);
  for(const kind of ['basslines','fills','runs']){
   const list=available.filter(r=>r.kind===kind);
   const first=list.find(playable);
   if(first)remember(first);
  }
  for(const row of available){
   if(selected.length>=5)break;
   if(!shown.has(row.id)&&!seen.has(shape(row))&&playable(row))remember(row);
  }
  for(const r of selected)options.get(r.id).option.textContent=({basslines:'Line',fills:'Fill',runs:'Run'})[r.kind]+' · '+r.label;
  promote(picker,selected.map(row=>options.get(row.id)),'Top picks');
  const original=options.get('song-bass')?.option;
  if(original)picker.prepend(original);
  return selected[0]?.id;
 }
 return {specs,spec,phrase,features,assess,choose,menu,rehearsal,rehearseMenu};
})();
