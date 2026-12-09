// Read-only replay of the paired evaluations. Observe the model seats, not the sparring bot.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {availableParallelism} from 'node:os';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {actor,actionFeatures,distribution} from './learned-policy.mjs';
import {loadModel} from './selfplay.mjs';
import {runGame} from './engine.mjs';
import {RULESET} from './rules.mjs';
import {curveBuyer} from './curve-buyer.mjs';

function observed(model,rec){
  const base=actor(model);
  return {...base,act(v,legal,rng){
    const choice=base.act(v,legal,rng);
    rec.lastTurn=v.turn;
    const i=legal.indexOf('level');
    if(v.tier===1&&i>=0){
      const key=v.turn===2?'turn2':v.cost===0?'firstFree':null;
      if(key&&!rec[key]){
        const {soft,p}=distribution(model.w,actionFeatures(v,legal));
        rec[key]={turn:v.turn,cost:v.cost,action:choice.action,prob:p[i],purePolicyProb:soft[i],top:soft[i]===Math.max(...soft)};
      }
    }
    if(choice.action==='level'){
      assert.equal(v.tier,rec.levels.length+1);assert(i>=0&&v.cost<=v.gold);
      rec.levels.push({turn:v.turn,from:v.tier,cost:v.cost});
    }
    return choice;
  }};
}
function replay({jobs,files}){
  const old=loadModel(files.old.file),fresh=loadModel(files.new.file),out=[];
  for(const {b,mode,verifyLogs} of jobs){
    const fixed=b.ruleSeats??(b.ruleSeat?[b.ruleSeat]:[]);
    const play=(newSeat,rank)=>{
      const logs=Array.from({length:8},()=>({levels:[],lastTurn:0}));
      const ps=logs.map((rec,i)=>{
        const seat=i+1;
        if(fixed.includes(seat))return curveBuyer;
        if(newSeat===0||seat===newSeat)return observed(seat===newSeat?fresh:old,rec);
        return actor(old);
      });
      const game=runGame(b.seed,ps,{record:verifyLogs,activeTribes:b.activeTribes});
      assert.deepEqual(game.rank.map(i=>i+1),rank);
      if(verifyLogs)for(const [i,rec] of logs.entries()){
        if(fixed.includes(i+1)||(newSeat&&i+1!==newSeat))continue;
        const rounds=game.history.flatMap(h=>h.recruit.filter(r=>r.seat===i));
        assert.equal(rounds.at(-1).end.tier,1+rec.levels.length);
        assert.deepEqual(rounds.flatMap(r=>r.decisions.filter(d=>d.action==='level').map(()=>r.start.turn)),rec.levels.map(e=>e.turn));
      }
      return logs;
    };
    const controls=play(0,b.controlRankByFinish??b.allOldRankByFinish);
    for(const g of b.games){
      const j=g.newSeat;assert(!fixed.includes(j));
      out.push({mode,seed:b.seed,seat:j,old:controls[j-1],new:play(j,g.rankByFinish)[j-1]});
    }
  }
  return out;
}
function summary(records){
  const n=records.length,levels=records.map(x=>x.levels),first=levels.flatMap(a=>a.slice(0,1)),turns=first.map(x=>x.turn).sort((a,b)=>a-b);
  const probes={};for(const k of ['turn2','firstFree']){
    const seen=records.map(r=>r[k]).filter(Boolean),sum=f=>seen.reduce((a,x)=>a+f(x),0);
    probes[k]={seen:seen.length,chosen:sum(x=>Number(x.action==='level')),top:sum(x=>Number(x.top)),avgSampleProb:seen.length?sum(x=>x.prob)/seen.length:null,
      avgPurePolicyProb:seen.length?sum(x=>x.purePolicyProb)/seen.length:null};
  }
  return {n,ever:first.length,never:n-first.length,firstNonfree:first.filter(x=>x.cost>0).length,firstFree:first.filter(x=>!x.cost).length,
    medianFirstTurn:turns.length?(turns[Math.floor((turns.length-1)/2)]+turns[Math.floor(turns.length/2)])/2:null,
    reached:[2,3,4,5,6].map(t=>levels.filter(a=>a.length>=t-1).length),byTurn9:levels.filter(a=>a[0]?.turn<=9).length,
    finalTier:[1,2,3,4,5,6].map(t=>levels.filter(a=>a.length===t-1).length),
    onFullCurve:levels.filter(a=>[2,5,7,9].every((t,j)=>a[j]?.turn===t)).length,
    atTurn2:first.filter(x=>x.turn===2).length,firstTurnHistogram:turns.reduce((a,t)=>(a[t]=(a[t]??0)+1,a),{}),probes};
}
if(!isMainThread){parentPort.postMessage(replay(workerData));}else{
  const [output,...archives]=process.argv.slice(2);assert(output&&archives.length>0&&!fs.existsSync(output),'Specify a new JSON path and existing paired reports');
  const reports=archives.map(f=>JSON.parse(fs.readFileSync(f))),files=reports[0].models;
  const check=()=>{for(const m of Object.values(files))assert.equal(createHash('sha256').update(fs.readFileSync(m.file)).digest('hex'),m.fileSHA256);};
  check();const jobs=reports.flatMap(d=>{assert.equal(d.ruleset,RULESET);assert.deepEqual(d.models,files);
    if(d.spar)assert.equal(createHash('sha256').update(fs.readFileSync(new URL('./curve-buyer.mjs',import.meta.url))).digest('hex'),d.spar.fileSHA256);
    return d.blocks.map((b,i)=>({mode:d.mode,b,verifyLogs:i===0}));});
  const w=Math.min(6,availableParallelism(),jobs.length);
  const chunks=await Promise.all(Array.from({length:w},(_,i)=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{files,jobs:jobs.filter((_,j)=>j%w===i)}});
    let rows;worker.once('message',v=>rows=v);worker.once('error',reject);worker.once('exit',c=>!c&&rows?resolve(rows):reject(Error('audit worker '+c)));
  })));check();
  const rows=chunks.flat().sort((a,b)=>a.mode.localeCompare(b.mode)||a.seed-b.seed||a.seat-b.seat),groups={};
  for(const d of reports){const rs=rows.filter(r=>r.mode===d.mode);assert.equal(rs.length,d.mixedGames);groups[d.mode]=Object.fromEntries(['old','new'].map(k=>[k,summary(rs.map(x=>x[k]))]));}
  fs.writeFileSync(output,JSON.stringify({ruleset:RULESET,archives,files,groups,rows})+'\n',{flag:'wx'});console.log(JSON.stringify(groups));
}
