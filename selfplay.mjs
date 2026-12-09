import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runGame} from './engine.mjs';
import {planner} from './agents.mjs';
import {curveBuyer} from './curve-buyer.mjs';
import {SCHEMA,DIM,newModel,actor,update,weightHash} from './learned-policy.mjs';
import {RULESET} from './rules.mjs';
import {OBJECTIVE} from './top4-objective.mjs';
import {drawTribes} from './lobby-sampling.mjs';
export const TRAIN_END=2**31,EVAL_START=TRAIN_END;
function integer(n,lo,hi){if(!Number.isSafeInteger(n)||n<lo||n>hi)throw Error('integer outside '+lo+'..'+hi+': '+n);return n;}
function rate(n){if(!Number.isFinite(n)||n<=0||n>1)throw Error('learning rate must be in (0,1]');return n;}
export function loadModel(file){const c=JSON.parse(fs.readFileSync(file,'utf8'));
 // The v7 feature indices did not move; its published weights can seed the expanded lobby.
 if(c.schema!==SCHEMA||![RULESET,'mini-tavern-v13-dragons-37.2','mini-tavern-v12-beasts-37.2','mini-tavern-v11-mechs-37.2','mini-tavern-v10-elementals-37.2','mini-tavern-v9-spells-37.2','mini-tavern-v8-demons-37.2','mini-tavern-v7-quilboars-37.2'].includes(c.ruleset))throw Error('incompatible model schema or ruleset');
 integer(c.seed,0,TRAIN_END-1);integer(c.games,0,TRAIN_END-c.seed);rate(c.lr);integer(c.choices??0,0,Number.MAX_SAFE_INTEGER);
 integer(c.trainCurveSeats??0,0,7);integer(c.curveTrainingGames??0,0,c.games);
 if(c.rewardObjective!==undefined || c.rewardFromGame!==undefined){
  if(c.rewardObjective!==OBJECTIVE)throw Error('unknown training reward objective');
  integer(c.rewardFromGame,1,c.games);
 }
 for(const k of ['w','m','v']){if(!Array.isArray(c[k])||c[k].length!==DIM||c[k].some(x=>!Number.isFinite(x)||(k==='v'&&x<0)))throw Error('invalid checkpoint '+k);c[k]=Float64Array.from(c[k]);}
 if(weightHash(c)!==c.weightHash)throw Error('model weight hash mismatch');return c;
}
function atomic(file,data){const tmp=file+'.tmp-'+process.pid;fs.writeFileSync(tmp,JSON.stringify(data)+'\n','utf8');try{fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}}
export function saveModel(file,c){atomic(file,{schema:c.schema,ruleset:c.ruleset,trainLobby:c.trainLobby,trainCurveSeats:c.trainCurveSeats,curveTrainingGames:c.curveTrainingGames,seed:c.seed,lr:c.lr,games:c.games,choices:c.choices??0,rewardObjective:c.rewardObjective,rewardFromGame:c.rewardFromGame,weightHash:weightHash(c),w:[...c.w],m:[...c.m],v:[...c.v]});}
export function train(c,games,onGame=()=>{},{lobby=c.trainLobby??'standard',curveSeats=c.trainCurveSeats??0}={}){
 if(!['standard','five-no-naga'].includes(lobby))throw Error('unknown training lobby: '+lobby);
 integer(curveSeats,0,7);
 integer(c.seed,0,TRAIN_END-1);integer(games,1,TRAIN_END-c.seed-c.games);
 for(let i=0;i<games;i++){const seed=c.seed+c.games,ruleSeats=Array.from({length:curveSeats},(_,j)=>(c.games+j)%8);
  const learningSeats=Array.from({length:8},(_,s)=>s).filter(s=>!ruleSeats.includes(s));
  const ps=Array.from({length:8},(_,s)=>ruleSeats.includes(s)?curveBuyer:actor(c,true));
  const activeTribes=lobby==='five-no-naga'?drawTribes(seed):undefined;
  const match=runGame(seed,ps,{record:false,activeTribes}); // No rewards, weights, or hidden opponent data are exposed to the actors during the game.
  const grad=update(c,match.rank,ps,learningSeats);c.ruleset=RULESET;c.trainLobby=lobby;c.trainCurveSeats=curveSeats;
  c.curveTrainingGames=(c.curveTrainingGames??0)+Number(curveSeats>0);
  c.choices=(c.choices??0)+learningSeats.reduce((n,s)=>n+ps[s].choices,0);
  onGame({seed,games:c.games,grad,turns:match.turns,activeTribes:match.activeTribes,ruleSeats,rank:match.rank});}
 return c;
}
const summary=xs=>({games:xs.length,mean:xs.reduce((s,x)=>s+x,0)/xs.length,top4:xs.filter(x=>x<=4).length,wins:xs.filter(x=>x===1).length});
export function evaluate(c,games=64,seed=3000000000){
 integer(games,1,10000);integer(seed,EVAL_START,2**32-games);
 const init=newModel(c.seed,c.lr),out={ruleset:RULESET,model:weightHash(c),trainedGames:c.games,trainStart:c.seed,evalStart:seed,games,comparisons:{}};
 for(const opponent of ['initial','v7-planner']){const before=[],after=[];for(let i=0;i<games;i++){const seat=i%8;
   for(const [candidate,res] of [[init,before],[c,after]]){const ps=Array.from({length:8},(_,j)=>j===seat?actor(candidate):opponent==='initial'?actor(init):planner);
    const g=runGame(seed+i,ps,{record:false});res.push(1+g.rank.indexOf(seat));}}
  const delta=before.map((x,i)=>x-after[i]),avg=delta.reduce((x,y)=>x+y)/games;
  out.comparisons[opponent]={before:summary(before),after:summary(after),meanImprovement:avg,
   pairedSE:games>1?Math.sqrt(delta.reduce((s,x)=>s+(x-avg)**2,0)/(games*(games-1))):null,beforeRanks:before,afterRanks:after};
 }return out;
}
function options(args,accepted){const opts={};for(let i=0;i<args.length;i+=2){const key=args[i]?.slice(2),v=args[i+1];
 if(!args[i].startsWith('--')||!accepted.includes(key)||opts[key]!==undefined||!v||v.startsWith('--'))throw Error('invalid option: '+args[i]);opts[key]=v;}return opts;}
export function main(args){const [cmd,...rest]=args;
 if(cmd==='train'){const o=options(rest,['games','seed','lr','out','resume','save-every','lobby','curve-seats']),file=o.out??o.resume??'selfplay-local.json';
  if(o.resume&&(o.seed!==undefined||o.lr!==undefined))throw Error('resume uses the seed and optimizer settings in the checkpoint');
  if(fs.existsSync(file)&&(!o.resume||path.resolve(o.resume)!==path.resolve(file)))throw Error('file exists; use --resume, or choose a new --out file');
  const c=o.resume?loadModel(o.resume):newModel(integer(Number(o.seed??1000),0,TRAIN_END-1),rate(Number(o.lr??.012)));
  const every=integer(Number(o['save-every']??64),1,1000000),games=Number(o.games??256),prior=weightHash(c);let last=0;
  train(c,games,x=>{if(x.games%every===0){saveModel(file,c);last=x.games;console.log('已保存：'+x.games+' 局，'+c.choices+' 次采样决策');}},{lobby:o.lobby,curveSeats:o['curve-seats']===undefined?undefined:Number(o['curve-seats'])});
  if(c.games!==last)saveModel(file,c);console.log('训练完成：新增 '+games+' 局，累计 '+c.games+' 局。模型 '+file+'；权重 '+prior.slice(0,12)+' → '+weightHash(c).slice(0,12));
 }else if(cmd==='eval'){const o=options(rest,['model','games','seed','out']);
  const c=loadModel(o.model??fileURLToPath(new URL('./trained-model.json',import.meta.url)));
  if(o.out&&fs.existsSync(o.out))throw Error('evaluation output exists; choose another file');
  const out=evaluate(c,Number(o.games??64),Number(o.seed??3000000000));
  for(const [k,x] of Object.entries(out.comparisons))console.log('对手 '+k+' ×7｜未训练 '+x.before.mean.toFixed(3)+' → 已训练 '+x.after.mean.toFixed(3)+'｜前四 '+x.after.top4+'/'+out.games);
  if(o.out)atomic(o.out,out);
 }else throw Error('用法：node selfplay.mjs train --games 256 --out model.json；续训：train --resume model.json --games 256；评估：eval --model model.json --games 64');}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=1;}}
