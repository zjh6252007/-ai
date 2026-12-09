// Usage: node one-vs-seven.mjs OLD.json NEW.json REPORT_PREFIX [seedBlocks] [firstSeed] [workers] [pure|curve1|curve4]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {availableParallelism} from 'node:os';
import {createHash} from 'node:crypto';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {loadModel,EVAL_START} from './selfplay.mjs';
import {actor} from './learned-policy.mjs';
import {CURVE_ID,CURVE,curveBuyer} from './curve-buyer.mjs';
import {runGame} from './engine.mjs';
import {RULESET} from './rules.mjs';
import {drawTribes} from './lobby-sampling.mjs';
import {winnerRow} from './champion-audit.mjs';
import {assessTop4First} from './top4-objective.mjs';
const seats=Array.from({length:8},(_,i)=>i);
const modeCount={pure:0,curve1:1,curve4:4};
const fixedSeats=b=>b.ruleSeats??(b.ruleSeat?[b.ruleSeat]:[]);
function levelTurns(g,seat){
  return g.history.flatMap(h=>{const r=h.recruit.find(x=>x.seat===seat);
    return r?r.decisions.filter(x=>x.action==='level').map(()=>h.turn):[];});
}
const rankOK=rank=>assert.deepEqual([...rank].sort((a,b)=>a-b),seats);
function playBlocks({oldFile,newFile,start,end,base,mode}){
  const old=loadModel(oldFile),isRule=newFile===CURVE_ID,candidate=isRule?null:loadModel(newFile),blocks=[],champions=[];
  for(let seed=start;seed<end;seed++){
    const activeTribes=drawTribes(seed);
    assert.equal(new Set(activeTribes).size,5);assert(!activeTribes.includes('纳迦'));
    const fixed=Array.from({length:modeCount[mode]},(_,j)=>(seed-base+j)%8),rotation=seats.filter(i=>!fixed.includes(i));
    const play=(seat,record)=>runGame(seed,seats.map(i=>fixed.includes(i)||(i===seat&&isRule)?curveBuyer:actor(i===seat?candidate:old,false)),{activeTribes,record});
    // One all-old game supplies the old result for *every* corresponding seat. No need to replay it eight times.
    const control=play(-1,!isRule);rankOK(control.rank);
    const games=[];
    for(const [index,seat] of rotation.entries()){
      const g=play(seat,true);rankOK(g.rank);
      const id=(seed-base)*rotation.length+index+1;
      const {progression,...champion}=winnerRow(g,id);
      champions.push({...champion,newSeat:seat+1,championVersion:g.rank[0]===seat?'new':fixed.includes(g.rank[0])?'rule':'old'});
      const row={id,newSeat:seat+1,rankByFinish:g.rank.map(i=>i+1),rounds:g.turns,ending:g.end};
      if(isRule){
        const logs=g.history.map(h=>h.recruit.find(r=>r.seat===seat)).filter(Boolean);
        row.aliveThrough=logs.at(-1).start.turn;
        row.levelTurns=logs.flatMap(r=>r.decisions.filter(d=>d.action==='level').map(()=>r.start.turn));
        row.buyTriples=logs.reduce((n,r)=>n+r.decisions.filter(d=>d.action.startsWith('buy:')&&d.events.some(e=>e.type==='triple')).length,0);
      }else row.upgrades={control:levelTurns(control,seat),candidate:levelTurns(g,seat)};
      games.push(row);
    }
    const controlRank=control.rank.map(i=>i+1);
    blocks.push({seed,activeTribes,...(!fixed.length?{allOldRankByFinish:controlRank,allOldEnding:control.end}:
      {ruleSeats:fixed.map(s=>s+1),...(fixed.length===1?{ruleSeat:fixed[0]+1}:{}),controlRankByFinish:controlRank,controlEnding:control.end}),games});
  }
  return {blocks,champions};
}
const empty=()=>Array(8).fill(0);
function stats(h){
  const n=h.reduce((a,b)=>a+b,0),wins=h[0],top4=h.slice(0,4).reduce((a,b)=>a+b,0);
  return {entries:n,rankCounts:h,top4,top4Rate:top4/n,wins,winRate:wins/n,meanRank:h.reduce((s,v,i)=>s+v*(i+1),0)/n};
}
export function summarize(blocks){
  assert(blocks.length>=2);
  const hNew=empty(),hOld=empty(),hRef=empty(),hRule=empty(),diffs=[];
  let turnLimits=0;
  for(const b of blocks){
    const n=empty(),o=empty();
    const fixed=fixedSeats(b);assert.equal(new Set(fixed).size,fixed.length);
    assert.deepEqual(b.games.map(g=>g.newSeat).sort((a,b)=>a-b),seats.map(i=>i+1).filter(s=>!fixed.includes(s)));
    for(const g of b.games){
      const ix=g.rankByFinish.indexOf(g.newSeat),ref=(b.controlRankByFinish??b.allOldRankByFinish).indexOf(g.newSeat);
      assert(ix>=0&&ref>=0);n[ix]++;o[ref]++;hNew[ix]++;hRef[ref]++;
      g.rankByFinish.forEach((s,i)=>{if(fixed.includes(s))hRule[i]++;else if(s!==g.newSeat)hOld[i]++;});
      turnLimits+=Number(g.ending==='turn-limit');
    }
    const a=stats(n),b0=stats(o);
    diffs.push(Object.fromEntries(['top4Rate','winRate','meanRank'].map(k=>[k,a[k]-b0[k]])));
  }
  const n=diffs.length,differences={};
  for(const k of ['top4Rate','winRate','meanRank']){
    const delta=diffs.reduce((s,d)=>s+d[k],0)/n;
    const se=Math.sqrt(diffs.reduce((s,d)=>s+(d[k]-delta)**2,0)/(n*(n-1)));
    differences[k]={delta,approx95:[delta-1.96*se,delta+1.96*se]};
  }
  const nf=fixedSeats(blocks[0]).length;
  return {candidate:stats(hNew),...(nf?{[nf===1?'sixOldOpponents':'threeOldOpponents']:stats(hOld),fixedRule:stats(hRule),matchedControl:stats(hRef)}:{sevenOldOpponents:stats(hOld),allOldMatchedSeat:stats(hRef)}),differences,
    acceptance:assessTop4First(differences),turnLimitGames:turnLimits};
}
function runWorker(data){return new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:data});let value;
  w.once('message',v=>value=v);w.once('error',reject);
  w.once('exit',code=>code===0&&value?resolve(value):reject(Error('worker exit '+code)));
});}
function describe(file){if(file===CURVE_ID)return {policy:CURVE_ID,label:curveBuyer.name,curve:CURVE,fileSHA256:createHash('sha256').update(fs.readFileSync(new URL('./curve-buyer.mjs',import.meta.url))).digest('hex')};
  const m=loadModel(file);return {file:path.basename(file),games:m.games,trainRuleset:m.ruleset,latestTrainingLobby:m.trainLobby??'standard',
  rewardObjective:m.rewardObjective,trainingSeedRange:[m.seed,m.seed+m.games-1],weightHash:m.weightHash,fileSHA256:createHash('sha256').update(fs.readFileSync(file)).digest('hex')};}
async function main([oldFile,newFile,prefix,ns='512',ss='3777100000',ws='6',mode='pure']){
  assert(Object.hasOwn(modeCount,mode)&&!(modeCount[mode]>0&&newFile===CURVE_ID));
  const count=Number(ns),start=Number(ss),workers=Math.min(Number(ws),count,availableParallelism());
  assert(prefix&&Number.isSafeInteger(count)&&count>=2&&Number.isSafeInteger(start)&&start>=EVAL_START&&start+count<=2**32);
  assert(Number.isSafeInteger(workers)&&workers>0);
  const out=prefix+'.json',rosters=prefix+'-champions.jsonl';assert(!fs.existsSync(out)&&!fs.existsSync(rosters),'Choose a new prefix');
  const models=[oldFile,newFile].map(describe);assert.notEqual(models[0].weightHash,models[1].weightHash);
  const spar=modeCount[mode]?describe(CURVE_ID):null;
  const parts=await Promise.all(Array.from({length:workers},(_,i)=>runWorker({oldFile,newFile,base:start,mode,
      start:start+Math.floor(count*i/workers),end:start+Math.floor(count*(i+1)/workers)})));
  const blocks=parts.flatMap(p=>p.blocks),champions=parts.flatMap(p=>p.champions);
  assert.deepEqual([oldFile,newFile].map(describe),models);if(spar)assert.deepEqual(describe(CURVE_ID),spar);
  assert.equal(blocks.length,count);assert.equal(champions.length,count*(8-modeCount[mode]));
  const summary=summarize(blocks);
  const report={ruleset:RULESET,models:{old:models[0],new:models[1]},mode,spar,firstSeed:start,lastSeed:start+count-1,seedBlocks:count,mixedGames:champions.length,controlGames:count,
    design:'Five random non-Naga tribes. Rotate the frozen candidate through every eligible seat, replacing a frozen old actor. One control per seed. Fixed rule seats per table: '+modeCount[mode]+'. Their positions are matched between arms and rotated across seeds.',
    inference:'Candidate minus matched-seat control; approximate 95% confidence intervals use seed blocks as independent units. Top-4 non-inferiority margin is -1 percentage point. Roster snapshots are visible boards after final recruit and before combat.',
    rosters:path.basename(rosters),summary,blocks};
  fs.writeFileSync(rosters,champions.map(c=>JSON.stringify(c)).join('\n')+'\n',{flag:'wx'});
  fs.writeFileSync(out,JSON.stringify(report)+'\n',{flag:'wx'});
  console.log(JSON.stringify(summary,null,2));
}
if(!isMainThread)parentPort.postMessage(playBlocks(workerData));
else if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main(process.argv.slice(2));

