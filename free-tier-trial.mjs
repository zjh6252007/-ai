// Paired diagnostic, not training: one legal, zero-cost tier 1 -> 2 decision.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {availableParallelism} from 'node:os';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {actor} from './learned-policy.mjs';
import {loadModel,EVAL_START} from './selfplay.mjs';
import {runGame} from './engine.mjs';
import {drawTribes} from './lobby-sampling.mjs';
import {winnerRow} from './champion-audit.mjs';
import {RULESET} from './rules.mjs';
import {assessTop4First} from './top4-objective.mjs';
const digest=b=>createHash('sha256').update(b).digest('hex');
const files={focal:'model-v13-top4-2816-no-naga.json',opponent:'model-v13-top4-2560-no-naga.json'};
export function onceFree(policy,force){
  const state={opportunity:null,overrides:0,boughtHigher:0};
  return {state,policy:{name:policy.name,hero:policy.hero,order:policy.order,act(v,allowed,r){
    // Sample the normal action in BOTH arms to consume identical policy RNG at the fork.
    const choice=policy.act(v,allowed,r);let action=choice.action;
    if(!state.opportunity&&v.tier===1&&v.cost===0&&allowed.includes('level')){
      state.opportunity={turn:v.turn,atMs:v.clock.nextAtMs,natural:choice.action,hp:v.hp,gold:v.gold,
        stateHash:digest(JSON.stringify([v,allowed]))};
      if(force&&action!=='level'){state.overrides++;action='level';}
    }
    if(state.opportunity&&action.startsWith('buy:')){
      const c=v.shop[+action.split(':')[1]];if(c&&c.kind!=='spell'&&c.kind!=='chest'&&c.tier>=2)state.boughtHigher++;
    }
    return action===choice.action?choice:{...choice,action,reason:'试验：首次合法且免费的升二星'};
  }}};
}
function play(seed,seat,focal,opp,activeTribes,force,id){
  const wrapped=onceFree(actor(focal,false),force),ps=Array.from({length:8},(_,i)=>i===seat?wrapped.policy:actor(opp,false));
  const g=runGame(seed,ps,{record:true,activeTribes}),logs=g.history.map(h=>h.recruit.find(e=>e.seat===seat)).filter(Boolean);
  const {opportunity,overrides,boughtHigher}=wrapped.state;assert(overrides<=1);
  if(force&&opportunity){
    const d=logs.find(e=>e.start.turn===opportunity.turn)?.decisions.find(d=>d.atMs===opportunity.atMs);
    assert.equal(d?.action,'level');assert.equal(d.goldBefore,d.goldAfter);assert(logs.find(e=>e.start.turn===opportunity.turn).end.tier>=2);
  }
  const {progression,...champion}=winnerRow(g,id);
  return {opportunity,overrides,result:{rank:g.rank.indexOf(seat)+1,rankByFinish:g.rank.map(x=>x+1),ending:g.end,
    finalTier:logs.at(-1).end.tier,firstLevelTurn:logs.find(e=>e.decisions.some(d=>d.action==='level'))?.start.turn??null,
    higherTierMinionBuysAfterOpportunity:boughtHigher},champion};
}
function playRange({base,lo,hi}){
  const focal=loadModel(files.focal),opp=loadModel(files.opponent),pairs=[],rosters=[];
  for(let seed=lo;seed<hi;seed++){
    const id=seed-base+1,seat=(id-1)%8,activeTribes=drawTribes(seed);
    assert.equal(new Set(activeTribes).size,5);assert(!activeTribes.includes('纳迦'));
    const a=play(seed,seat,focal,opp,activeTribes,false,id),b=play(seed,seat,focal,opp,activeTribes,true,id);
    assert.deepEqual(a.opportunity,b.opportunity);assert.equal(a.overrides,0);
    const changed=!!a.opportunity&&a.opportunity.natural!=='level';assert.equal(b.overrides,Number(changed));
    if(!changed){assert.deepEqual(a.result,b.result);assert.deepEqual(a.champion,b.champion);}
    pairs.push({id,seed,seat:seat+1,activeTribes,opportunity:a.opportunity,changed,control:a.result,forced:b.result});
    rosters.push({id,seed,control:a.champion,forced:b.champion});
  }
  return {pairs,rosters};
}
const keys={top4Rate:r=>Number(r<=4),winRate:r=>Number(r===1),meanRank:r=>r};
export function summary(pairs){
  const n=pairs.length;if(!n)return null;
  const metrics={};for(const [k,score] of Object.entries(keys)){
    let a=0,b=0,sq=0,up=0,down=0;
    for(const p of pairs){const x=score(p.control.rank),y=score(p.forced.rank),d=y-x;a+=x;b+=y;sq+=d*d;up+=Number(d>0);down+=Number(d<0);}
    const delta=(b-a)/n,se=n<2?null:Math.sqrt(Math.max(0,sq-n*delta**2)/(n*(n-1)));
    metrics[k]={control:a/n,forced:b/n,delta,approx95:se===null?null:[delta-1.96*se,delta+1.96*se],increasedPairs:up,decreasedPairs:down};
  }
  return {pairs:n,metrics,...(n>1?{acceptance:assessTop4First(metrics)}:{}),
    boughtAnyHigher:Object.fromEntries(['control','forced'].map(k=>[k,pairs.filter(p=>p[k].higherTierMinionBuysAfterOpportunity>0).length]))};
}
function worker(data){return new Promise((res,rej)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:data});let result;
  w.once('message',v=>result=v);w.once('error',rej);w.once('exit',code=>code===0&&result?res(result):rej(Error('worker exit '+code)));
});}
async function main([prefix,ns='2048',ss='3777110000',ws='6']){
  const n=Number(ns),start=Number(ss),w=Math.min(Number(ws),availableParallelism(),n);
  assert(prefix&&Number.isSafeInteger(n)&&n>=2&&Number.isSafeInteger(start)&&start>=EVAL_START&&start+n<=2**32);
  assert(Number.isSafeInteger(w)&&w>=1);
  const out=prefix+'.json',boards=prefix+'-champions.jsonl';assert(!fs.existsSync(out)&&!fs.existsSync(boards),'Choose a new output prefix');
  const hashes=()=>Object.fromEntries(Object.entries(files).map(([k,f])=>[k,digest(fs.readFileSync(f))]));
  const before=hashes(),chunks=await Promise.all(Array.from({length:w},(_,i)=>worker({base:start,lo:start+Math.floor(i*n/w),hi:start+Math.floor((i+1)*n/w)})));
  assert.deepEqual(hashes(),before);
  const pairs=chunks.flatMap(x=>x.pairs),rosters=chunks.flatMap(x=>x.rosters);assert.equal(new Set(pairs.map(p=>p.seed)).size,n);
  const opportunities=pairs.filter(p=>p.opportunity),changed=pairs.filter(p=>p.changed);
  const results={totalPairs:n,games:2*n,opportunities:opportunities.length,naturalAtFork:opportunities.length-changed.length,notReached:n-opportunities.length,
    all:summary(pairs),reached:summary(opportunities),changed:summary(changed)};
  const data={ruleset:RULESET,startSeed:start,endSeed:start+n-1,files,checkpointSHA256:before,training:false,results,
    design:'Same focal 2816 model, same seven 2560 opponents, same seed and seat across arms. Seats rotate across different seeds. No Naga among five lobby tribes. Sample the natural action in both arms; replace only the first legal free tier 1 upgrade opportunity in treatment. All later actions follow the original model.',
    stats:'Differences = forced minus control, normal approximate 95% CI using within-seed paired differences. Pre-intervention state hashes and natural decisions checked identical. Main endpoint top four in all pairs; secondary first place. Changed-only group based on the natural pre-intervention choice.',
    boards:path.basename(boards),pairs};
  fs.writeFileSync(boards,rosters.map(x=>JSON.stringify(x)).join('\n')+'\n',{flag:'wx'});fs.writeFileSync(out,JSON.stringify(data)+'\n',{flag:'wx'});
  console.log(JSON.stringify(results));
}
if(!isMainThread)parentPort.postMessage(playRange(workerData));
else if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main(process.argv.slice(2));

