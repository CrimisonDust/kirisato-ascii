// The cast of a world, rolled from its seed: Crim's Cat Maker mock
// (kirisato-cat-maker-mock-4.html, 6 December 2026), copied as it is, apart from
// its demo saves and drawing. This is the planned 0.17 roll, not what :8444 does
// yet: Crim asked for "the ability to start with a few cats like in the cat
// generator". Mugi keeps her :8444 traits (data/cats/authored.json).
window.KA = window.KA || {};

KA.cast = (() => {
'use strict';
const COLORS={black:'#2c2a2f',gray:'#7f8894',orange:'#d98a40',cream:'#ecd3a6',white:'#f5f2ea',brown:'#9b7552',silver:'#b8bdc3',
  seal:'#4a3428',bluepoint:'#677487',flame:'#d27a3a',lilac:'#9a8c91'};
const POINT_BASE={seal:'#efe2c8',bluepoint:'#e8eaec',flame:'#f4e6cf',lilac:'#f1ece8'};
const STRIPE={brown:'#4a3626',silver:'#4f565e',orange:'#a5561f',cream:'#c49d6c',gray:'#4d5764'};
const COLOR_LABEL={black:'Black',gray:'Blue-gray',orange:'Orange',cream:'Cream',white:'White',brown:'Brown',silver:'Silver',seal:'Seal',bluepoint:'Blue',flame:'Flame',lilac:'Lilac'};
const EYES={gold:'#d9a826',green:'#86b04e',copper:'#c4692a',hazel:'#a8913f',blue:'#5f9fd6'};
const EYE_LABEL={gold:'Gold',green:'Green',copper:'Copper',hazel:'Hazel',blue:'Blue'};
const PATTERNS={
  solid:{label:'Solid',weight:20,sets:[['black'],['gray'],['orange'],['cream']],reserved:[{set:['white'],why:"Pure white is Tama's"}],eyes:['gold','green','copper','hazel']},
  tabby:{label:'Tabby',weight:30,sets:[['brown'],['silver'],['orange'],['cream'],['gray']],eyes:['gold','green','copper','hazel']},
  bicolor:{label:'Bicolor',weight:20,sets:[['black','white'],['gray','white'],['orange','white'],['cream','white']],eyes:['gold','green','copper','hazel','blue']},
  tuxedo:{label:'Tuxedo',weight:10,sets:[['black','white'],['gray','white']],eyes:['gold','green','copper','hazel','blue']},
  tortoiseshell:{label:'Tortoiseshell',weight:10,forces:'she',sets:[['black','orange'],['gray','cream']],eyes:['gold','green','copper','hazel']},
  calico:{label:'Calico',weight:10,forces:'she',sets:[['black','orange','white'],['gray','cream','white']],eyes:['gold','green','copper','hazel','blue']},
  colorpoint:{label:'Colorpoint',weight:10,sets:[['seal'],['bluepoint'],['flame'],['lilac']],eyes:['blue']}
};
const BREEDS={
  dsh:{label:'Domestic shorthair',painted:true,weight:60,patterns:['solid','tabby','bicolor','tuxedo','tortoiseshell','calico']},
  bobtail:{label:'Japanese bobtail',painted:false,weight:15,patterns:['solid','tabby','bicolor','tortoiseshell','calico']},
  longhair:{label:'Domestic longhair',painted:false,weight:20,patterns:['solid','tabby','bicolor','tuxedo','tortoiseshell','calico']},
  pointed:{label:'Siamese-type',painted:false,weight:5,patterns:['colorpoint']}
};
const JOBS=['hearthkeeper','forager','miner','courier','pathfinder'];
const JOB_LABEL={hearthkeeper:'Hearthkeeper',forager:'Forager',miner:'Miner',courier:'Courier',pathfinder:'Pathfinder'};
const JOB_COLOR={hearthkeeper:'#b5562f',forager:'#4f7d4a',miner:'#5f6670',courier:'#8a6a2c',pathfinder:'#3f6a86'};
const DOUBLE={hearthkeeper:'offer_food',forager:'offer_food',miner:'observe',pathfinder:'observe',courier:'approach'};
const OPT_LABEL={observe:'Observe',approach:'Approach',offer_food:'Food'};
const SPIRIT_NAMES=['tama','tora','kon','homura','mike','keneō','keneo','yumemi','kawatarō','kawataro','datsue-ba','odori','futamata','kura','koma'];
const NAME_POOL=['Mochi','Hana','Kinako','Azuki','Sumi','Yomogi','Kabu','Nori','Ume','Momo','Kiku','Chibi','Haru','Natsu','Aki','Fuyu','Kuri','Sakura','Shiro','Goma','Daifuku','Ponzu','Miso','Kaki','Ringo','Nashi','Biwa','Yuki','Hoshi','Tsuki','Sora','Kumo','Kaze','Ame','Niji','Hotaru','Suzu','Fuku','Maru','Koro','Pochi','Tofu','Udon','Soba','Wasabi','Shiso','Matcha','Hojicha','Anko','Dango','Senbei','Tanuki','Kitsune','Usagi','Hibari','Tsubame','Kaede','Momiji','Ichigo','Mikan','Yuzu','Kuro','Chai','Tenten','Pippi','Nyanta','Botan','Fuji','Mame','Hinata','Kohaku','Shinju','Sango','Ruri','Hisui','Ginger','Pepper','Biscuit','Toast','Clover'];
const REGIONS=[
  {id:'shrine_hollow',label:'Shrine Hollow',batches:{0:5,1:3}},
  {id:'cedar_whisperwood',label:'Cedar Whisperwood',batches:{1:6,2:4}},
  {id:'kawa_footpaths',label:'Kawa Footpaths',batches:{2:6,3:4}}
];
const NAMED=[
  {id:'mugi',category:'first',name:'Mugi',pronoun:'she',breed:'dsh',painted:true,coat:{pattern:'tabby',colors:['brown']},eyes:'gold',traits:{bravery:'brave',sociability:'sociable',work:'hardworking'},job:'hearthkeeper',region:'shrine_hollow',level:0},
  {id:'kuro',category:'named',name:'Kuro',pronoun:'he',breed:'dsh',coat:{pattern:'solid',colors:['black']},eyes:'copper',traits:{bravery:'cautious',sociability:'reclusive',work:'lazy'},job:'pathfinder',region:'cedar_whisperwood',level:1}
];
const MEM1=[['There was a sunny windowsill that was mine from ten until two. Everyone knew it.','lazy'],['I slept in the laundry basket whenever the laundry was warm. Sometimes when it wasn\'t.','any'],['A paper bag on the kitchen floor was the best room in the house.','reclusive'],['Someone dragged a ribbon across the floor for me every evening. I always won.','brave'],['I could hear the treat tin open from three rooms away. Even when I was asleep.','hearthkeeper'],['The top of the bookshelf was my lookout. Nobody else could get up there.','pathfinder cautious'],['A little red dot lived on the wall. I never caught it. I came very close.','hardworking'],['The mat by the stove stayed warm after the rice was cooked. That was my spot.','hearthkeeper'],['I carried a sock around the house for a whole summer. It wasn\'t mine to begin with.','courier'],['When it rained I watched drops race down the glass, and I always picked the winner.','cautious']];
const MEM3=[['Every morning someone said my name before they said anything else.','sociable'],['I slept on a lap that always got up too early. I forgave it every time.','lazy'],['A small hand once shared half a fish cake with me. We kept it a secret.','any'],['I waited by the door at the same time every evening. The footsteps always came.','sociable courier'],['Someone built me a cardboard castle with two doors. I used both.','brave'],['There was a stone lantern in the garden. I slept beside it because it stayed warm after sundown.','reclusive miner'],['My person hummed while folding clothes. I sat on whatever they were folding.','any'],['I chased fireflies in the long grass one night. I caught none. It was the best night.','brave forager'],['When my person had a cold, I slept on their chest all day. I think I helped.','hardworking']];
function poolLine(pool,cat,r){const keys=[cat.job,cat.traits.bravery,cat.traits.sociability,cat.traits.work];const fit=pool.filter(([t,f])=>f.split(' ').some(k=>keys.includes(k)));return pick(r,fit.length?fit:pool.filter(x=>x[1]==='any'))[0]}


/* ---------------- seeded random ---------------- */
function hash(str){let h=1779033703^str.length;for(let i=0;i<str.length;i++){h=Math.imul(h^str.charCodeAt(i),3432918353);h=h<<13|h>>>19}h=Math.imul(h^h>>>16,2246822507);h=Math.imul(h^h>>>13,3266489909);return (h^=h>>>16)>>>0}
function rng(seed,key){let a=hash(seed+'|'+key);return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const pick=(r,a)=>a[Math.floor(r()*a.length)];
function shuffle(r,a){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function weighted(r,entries){const tot=entries.reduce((s,e)=>s+e[1],0);let x=r()*tot;for(const e of entries){x-=e[1];if(x<0)return e[0]}return entries[entries.length-1][0]}

/* ---------------- taming rules ---------------- */
function failOf(t){if(t.bravery==='cautious')return 'approach';return t.sociability==='sociable'?'observe':'offer_food'}
function validFor(job){const out=[];for(const b of['brave','cautious'])for(const s of['sociable','reclusive'])for(const w of['hardworking','lazy']){const t={bravery:b,sociability:s,work:w};if(failOf(t)!==DOUBLE[job])out.push(t)}return out}
function invalidPair(b,s,job){if(job==='roll'||b==='roll')return false;if(b==='cautious')return DOUBLE[job]==='approach';if(s==='roll')return false;return failOf({bravery:b,sociability:s})===DOUBLE[job]}
function completions(tr,job){const out=[];for(const j of(job==='roll'?JOBS:[job]))for(const t of validFor(j)){if(['bravery','sociability','work'].every(k=>tr[k]==='roll'||tr[k]===t[k]))out.push({t,j})}return out}
function taming(t,job){const f=failOf(t),d=DOUBLE[job];const s=['observe','approach','offer_food'].find(o=>o!==f&&o!==d);return{fail:f,double:d,success:s}}
const cap=s=>s[0].toUpperCase()+s.slice(1);
const traitText=t=>[cap(t.bravery),cap(t.sociability),t.work==='hardworking'?'Hardworking':'Lazy'].join(' · ');

/* ---------------- cast builder ---------------- */
const roundOf=i=>i===0?0:i<=4?1:1+Math.ceil((i-4)/5);
function buildCast(seed,selected,opts){
  const batches=[];REGIONS.forEach((reg,ri)=>Object.entries(reg.batches).forEach(([lvl,n])=>batches.push({region:reg,level:+lvl,n,ri})));
  batches.sort((a,b)=>a.level-b.level||a.ri-b.ri);
  const slots=[];
  for(const b of batches){const named=NAMED.filter(c=>c.region===b.region.id&&c.level===b.level);
    for(let i=0;i<b.n;i++)slots.push({region:b.region,level:b.level,named:named[i]||null})}
  slots.forEach((s,i)=>{if(s.named)s.fixed=s.named.job});
  // place your cats first: a chosen job only goes to a round that doesn't have it yet
  const rp=rng(seed,'placement');const sel=shuffle(rp,selected);
  const roundJobs={};const addJob=(i,j)=>{const r=roundOf(i);(roundJobs[r]=roundJobs[r]||new Set()).add(j)};
  slots.forEach((s,i)=>{if(s.fixed)addJob(i,s.fixed)});
  (roundJobs[1]=roundJobs[1]||new Set()).add('hearthkeeper');
  const isOpen=i=>i>0&&!slots[i].named&&!slots[i].custom;
  const win=1+Math.max(8,2*sel.length);
  const fits=(i,c)=>c.job==='roll'||(!(i>4&&roundOf(i)!==roundOf(i-1))&&(roundJobs[roundOf(i)]||new Set()).size<(roundOf(i)===1?4:3)&&!(roundJobs[roundOf(i)]||new Set()).has(c.job)&&(slots[i-1]||{}).fixed!==c.job&&(slots[i+1]||{}).fixed!==c.job);
  for(const c of sel){
    let cands=slots.map((s,i)=>i).filter(i=>isOpen(i)&&i+1<=win&&fits(i,c));
    let idx=cands.length?cands[Math.floor(rp()*cands.length)]:slots.map((s,i)=>i).find(i=>isOpen(i)&&i+1>win&&fits(i,c));
    if(idx===undefined)continue;
    slots[idx].custom=c;if(c.job!=='roll'){slots[idx].fixed=c.job;addJob(idx,c.job)}
  }
  // job deal: rounds; fixed jobs count as draws and are held back for their slot
  const rj=rng(seed,'jobs');const jobs=new Array(slots.length);const rounds=[[{job:'hearthkeeper',named:true}]];
  jobs[0]='hearthkeeper';let remaining=JOBS.filter(j=>j!=='hearthkeeper');let cur=[];let last='hearthkeeper';
  for(let i=1;i<slots.length;i++){
    if(!remaining.length){remaining=JOBS.slice();rounds.push(cur);cur=[]}
    const s=slots[i];
    if(s.fixed){const j=s.fixed;remaining=remaining.filter(x=>x!==j);jobs[i]=j;cur.push({job:j,named:true});last=j;continue}
    const reserved=new Set();let left=remaining.length;
    for(let k=i+1;k<slots.length&&left>1;k++){left--;if(slots[k].fixed&&remaining.includes(slots[k].fixed))reserved.add(slots[k].fixed)}
    let cand=remaining.filter(j=>!reserved.has(j));
    if(remaining.length===JOBS.length&&cand.length>1)cand=cand.filter(j=>j!==last);
    const nextFixed=(slots[i+1]||{}).fixed;if(nextFixed&&cand.length>1)cand=cand.filter(j=>j!==nextFixed);
    if(!cand.length)cand=remaining.slice();
    const j=pick(rj,cand);remaining=remaining.filter(x=>x!==j);jobs[i]=j;cur.push({job:j});last=j;
  }
  if(cur.length)rounds.push(cur);
  const taken=new Set(NAMED.map(n=>n.name.toLowerCase()).concat(sel.map(c=>c.name.toLowerCase())));
  const pool=shuffle(rng(seed,'names'),NAME_POOL);
  const breedPool=Object.entries(BREEDS).filter(([k,b])=>b.painted||opts.mockBreeds).map(([k,b])=>[k,b.weight]);
  return {rounds,cast:slots.map((s,i)=>{
    const rt=rng(seed,'traits:'+i),rc=rng(seed,'coat:'+i),re=rng(seed,'eyes:'+i),rpn=rng(seed,'pronoun:'+i),rb=rng(seed,'breed:'+i),rm=rng(seed,'mem:'+i);
    let cat;
    if(s.named){cat=JSON.parse(JSON.stringify(s.named));
      if(cat.id==='mugi'&&opts.mugiRandom){const pat=weighted(rc,BREEDS.dsh.patterns.map(k=>[k,PATTERNS[k].weight]));cat.coat={pattern:pat,colors:pick(rc,PATTERNS[pat].sets)};cat.painted=false}
    }else{
      const job=jobs[i],c=s.custom;let coat,name,breed,pron,eyes,category,traits;
      if(c){category='custom';name=c.name;breed=c.breed;coat={pattern:c.coat.pattern,colors:c.coat.colors==='roll'?pick(rc,PATTERNS[c.coat.pattern].sets):c.coat.colors};pron=c.pronoun;eyes=c.eyes;
        const ok=validFor(job).filter(t=>['bravery','sociability','work'].every(k=>!c.traits||c.traits[k]==='roll'||c.traits[k]===t[k]));traits=pick(rt,ok.length?ok:validFor(job))}
      else{category='generated';breed=weighted(rb,breedPool);const pat=weighted(rc,BREEDS[breed].patterns.map(k=>[k,PATTERNS[k].weight]));coat={pattern:pat,colors:pick(rc,PATTERNS[pat].sets)};
        do{name=pool.shift()||('Cat '+i)}while(taken.has(name.toLowerCase()));pron='roll';eyes='roll';traits=pick(rt,validFor(job))}
      taken.add(name.toLowerCase());
      const forced=PATTERNS[coat.pattern].forces;
      const pronoun=forced||(pron&&pron!=='roll'?pron:(rpn()<.5?'she':'he'));
      const okEyes=PATTERNS[coat.pattern].eyes;
      cat={id:'c'+i,category,name,breed,coat,pronoun,eyes:eyes&&eyes!=='roll'&&okEyes.includes(eyes)?eyes:pick(re,okEyes),traits,job,chosen:c?{traits:c.traits,job:c.job}:null};
      const w=c?(c.memories||[]):[];cat.mem=[w[0]&&w[0].trim()?{text:w[0],written:true}:{text:poolLine(MEM1,cat,rm)},w[1]&&w[1].trim()?{text:w[1],written:true}:{text:poolLine(MEM3,cat,rm)}];
    }
    cat.slot=i+1;cat.regionLabel=s.region.label;cat.level=s.level;return cat;
  })};
}


function coatTones(coat){const p=coat.pattern,c=coat.colors;
  if(p==='tabby')return{base:COLORS[c[0]],stripe:STRIPE[c[0]]};
  if(p==='solid')return{base:COLORS[c[0]]};
  if(p==='bicolor'||p==='tuxedo')return{base:COLORS[c[0]],white:COLORS.white};
  if(p==='tortoiseshell')return{base:COLORS[c[0]],patch:COLORS[c[1]]};
  if(p==='calico')return{base:COLORS.white,patch:COLORS[c[1]],patch2:COLORS[c[0]]};
  if(p==='colorpoint')return{base:POINT_BASE[c[0]],point:COLORS[c[0]]};
  return{base:'#ddd'}}

function coatLabel(coat){const P=PATTERNS[coat.pattern];if(coat.colors==='roll')return P.label+' · colors rolled';const cs=coat.colors.filter(c=>!(c==='white'&&coat.pattern!=='solid'));return P.label+' · '+cs.map(c=>COLOR_LABEL[c]).join(' & ')}

return { COLORS, POINT_BASE, STRIPE, COLOR_LABEL, EYES, EYE_LABEL, PATTERNS, BREEDS, JOBS, JOB_LABEL, JOB_COLOR, OPT_LABEL, NAMED,
  REGIONS, buildCast, taming, traitText, coatTones, coatLabel, cap, hash };
})();
