// Frozen end-of-round benchmark. Each game contains ONE model and seven rule opponents.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {actor,rankReward,weightHash} from './learned-policy.mjs';
import {loadModel} from './selfplay.mjs';
import {makeProfile,PROFILE_VERSION} from './rule-profiles.mjs';
import {runGame} from './engine.mjs';
import {samplerFor} from './lobby-sampling.mjs';
import {NO_HERO_RULESET,startingHealth} from './rules.mjs';

const opponents=Object.freeze(['balanced','standard','aggressive','balanced','rush','standard','balanced']);
export const EVAL_SEED=3912000000,EVAL_GAMES=256;
export function tableAt(i){
 assert(Number.isSafeInteger(i)&&i>=0);
 const seat=i%8,offset=Math.floor(i/8)%7;
 return Array.from({length:8},(_,s)=>{
  const distance=(s-seat+8)%8;
  return distance===0?'model':opponents[(offset+distance-1)%7];
 });
}
function summary(ranks){
 const games=ranks.length;
 return {games,meanRank:ranks.reduce((s,x)=>s+x,0)/games,meanPoints:ranks.reduce((s,x)=>s+rankReward(x),0)/games,
  top4:ranks.filter(x=>x<=4).length,wins:ranks.filter(x=>x===1).length};
}
export function pairedCheck(before,after,start=EVAL_SEED,count=EVAL_GAMES,version=PROFILE_VERSION,lobby='five-no-naga'){
 const draw=samplerFor(lobby);
 assert(Number.isSafeInteger(start)&&start>=2**31&&Number.isSafeInteger(count)&&count>0&&start+count<=2**32);
 for(const m of [before,after])assert(!m.demonstrations?.some(d=>start<=d.lastSeed&&start+count-1>=d.firstSeed),'evaluation overlaps demonstrations');
 const rows=[];
 for(let i=0;i<count;i++){
  const seed=start+i,table=tableAt(i),seat=table.indexOf('model'),activeTribes=draw(seed);
  const [oldFinish,newFinish]=[before,after].map(model=>{
   const ps=table.map(id=>id==='model'?actor(model):makeProfile(id,{},version));
   const g=runGame(seed,ps,{heroes:false,record:false,activeTribes,auditStock:true});
   assert.deepEqual(g.activeTribes,activeTribes);assert(g.seats.every(s=>s.initialHealth===startingHealth()&&s.initialArmor===0&&!s.hero&&!s.offer));
   assert.equal(g.ruleset,NO_HERO_RULESET);assert.equal(g.end,'last-standing');
   return g.rank.map(s=>s+1);
  });
  rows.push({seed,seat:seat+1,table,activeTribes,before:oldFinish.indexOf(seat+1)+1,after:newFinish.indexOf(seat+1)+1,oldFinish,newFinish});
 }
 return {protocol:'fixed-seven-v1',policyVersion:version,ruleset:NO_HERO_RULESET,heroes:false,startingHealth:startingHealth(),startingArmor:0,tribes:lobby,start,count,
  opponentCounts:Object.fromEntries([...new Set(opponents)].map(id=>[id,opponents.filter(x=>x===id).length])),
  beforeHash:weightHash(before),afterHash:weightHash(after),
  before:summary(rows.map(r=>r.before)),after:summary(rows.map(r=>r.after)),rows};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [base,candidate,output,seed=EVAL_SEED,count=EVAL_GAMES,version=PROFILE_VERSION,lobby='five-no-naga']=process.argv.slice(2);
  if(!base||!candidate||!output)throw Error('Usage: node fixed-seven-eval.mjs BASE.json CANDIDATE.json NEW_REPORT.json [SEED] [GAMES] [PROFILE_VERSION] [LOBBY]');
  if(fs.existsSync(output))throw Error('Output already exists: '+output);
  const result={baseFile:path.basename(base),candidateFile:path.basename(candidate),...pairedCheck(loadModel(base),loadModel(candidate),Number(seed),Number(count),version,lobby)};
  fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({protocol:result.protocol,opponents:result.opponentCounts,games:result.count,before:result.before,after:result.after}));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
