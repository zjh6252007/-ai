import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {availableParallelism} from 'node:os';
import {createHash} from 'node:crypto';
import {RULESET} from './rules.mjs';
import {summary} from './free-tier-trial.mjs';
const [archive='free-tier2-v13-2816-paired-2048.json',out='turn24-v13-2816-paired-2048',workers='6']=process.argv.slice(2);
const old=JSON.parse(fs.readFileSync(archive)),{files,checkpointSHA256,pairs,ruleset}=old,n=pairs.length;
assert.equal(ruleset,RULESET);assert.equal(n,old.results.totalPairs);assert.equal(new Set(pairs.map(p=>p.seed)).size,n);
for(const [i,p] of pairs.entries()){assert.equal(p.id,i+1);assert.equal(p.seed,old.startSeed+i);assert.equal(p.seat,1+i%8);}
const check=()=>{for(const [k,f] of Object.entries(files))assert.equal(createHash('sha256').update(fs.readFileSync(f)).digest('hex'),checkpointSHA256[k]);};
check();
const boards=out+'-champions.jsonl';for(const f of [out+'.json',boards])assert(!fs.existsSync(f),'Output exists: '+f);
const w=Math.min(+workers,availableParallelism(),n);assert(Number.isInteger(w)&&w>=1);
const chunks=await Promise.all(Array.from({length:w},(_,i)=>new Promise((res,rej)=>{
  const jobs=pairs.slice(Math.floor(i*n/w),Math.floor((i+1)*n/w));
  const worker=new Worker(new URL('./turn24-worker.mjs',import.meta.url),{workerData:{files,jobs}});
  let rows;worker.on('message',r=>rows=r);worker.once('error',rej);
  worker.once('exit',code=>code===0&&rows?.length===jobs.length?res(rows):rej(Error('Incomplete worker '+i+', exit '+code)));
})));
check();
const rows=chunks.flat(),results=rows.map((r,i)=>{const p=pairs[i];assert.equal(r.id,p.id);return {id:p.id,seed:p.seed,seat:p.seat,activeTribes:p.activeTribes,control:p.control.rank,free:p.forced.rank,scheduled:r.scheduled};});
const compare=key=>{const {metrics,acceptance}=summary(results.map(p=>({control:{rank:p[key]},forced:p.scheduled})));return {metrics,acceptance};};
const timing=[2,4].map((turn,j)=>{const ts=results.map(p=>p.scheduled.turns[j]),es=ts.flatMap(t=>t.event?[t.event]:[]);
  return {turn,target:j+2,reached:ts.filter(t=>t.endTier>=j+2).length,upgrades:es.length,overrides:es.filter(e=>e.natural!=='level').length,
    costs:es.reduce((h,e)=>(h[e.cost]=(h[e.cost]??0)+1,h),{})};});
const outcome={n,ruleset,startSeed:old.startSeed,endSeed:old.endSeed,training:false,files,checkpointSHA256,
  previousTrial:path.basename(archive),sanityReplays:rows.filter(r=>r.replayed).length,
  design:'同种子、同座位、同五族（不抽纳迦）；只在实验席第2回合从1升2、第4回合从2升3，按实际费用结算。其余决策由冻结模型采样。自由决策和首次免费升本成绩取自上一轮配对记录。',
  timing,vsControl:compare('control'),vsFree:compare('free'),boards:path.basename(boards),pairs:results};
fs.writeFileSync(boards,rows.map(r=>JSON.stringify(r.champion)).join('\n')+'\n',{flag:'wx'});
fs.writeFileSync(out+'.json',JSON.stringify(outcome)+'\n',{flag:'wx'});
console.log(JSON.stringify({n,timing,vsControl:outcome.vsControl,vsFree:outcome.vsFree}));
