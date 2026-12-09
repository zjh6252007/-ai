import fs from 'node:fs';
import {defaultModelURL} from './default-model.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runGame} from './engine.mjs';
import {planner} from './agents.mjs';
import {IDS,makeProfile,compileRules,defaultRules} from './rule-profiles.mjs';
import {curveBuyer} from './curve-buyer.mjs';
import {ATTENTION,BOARD_ATTENTION,STATE_ATTENTION} from './attention-policy.mjs';
import {SCHEMA,policySize,newModel,newAttentionModel,newBoardModel,newStateModel,actor,update,weightHash} from './learned-policy.mjs';
import {RULESET,NO_HERO_RULESET,LEGACY_HERO_30,LEGACY_NO_HERO_30,isNoHeroRuleset} from './rules.mjs';
import {OBJECTIVE,TOP4_OBJECTIVE,rankReward} from './top4-objective.mjs';
import {samplerFor} from './lobby-sampling.mjs';
export const TRAIN_END=2**31,EVAL_START=TRAIN_END;
function integer(n,lo,hi){if(!Number.isSafeInteger(n)||n<lo||n>hi)throw Error('integer outside '+lo+'..'+hi+': '+n);return n;}
function rate(n){if(!Number.isFinite(n)||n<=0||n>1)throw Error('learning rate must be in (0,1]');return n;}
function checkRoster(ids){if(!Array.isArray(ids)||ids.length<1||ids.length>7||ids.some(id=>!IDS.includes(id)))throw Error('固定 AI 名单应包含 1 到 7 个：'+IDS.join(','));}
export function loadModel(file){const c=JSON.parse(fs.readFileSync(file,'utf8'));
 // The v7 feature indices did not move; its published weights can seed the expanded lobby.
 const dim=policySize(c.schema);
 if(![RULESET,NO_HERO_RULESET,LEGACY_HERO_30,LEGACY_NO_HERO_30,'mini-tavern-v15-no-heroes-45hp','mini-tavern-v14-capped-damage-45hp','mini-tavern-v13-dragons-37.2','mini-tavern-v12-beasts-37.2','mini-tavern-v11-mechs-37.2','mini-tavern-v10-elementals-37.2','mini-tavern-v9-spells-37.2','mini-tavern-v8-demons-37.2','mini-tavern-v7-quilboars-37.2'].includes(c.ruleset))throw Error('incompatible model schema or ruleset');
 integer(c.seed,0,TRAIN_END-1);integer(c.games,0,TRAIN_END-c.seed);rate(c.lr);integer(c.choices??0,0,Number.MAX_SAFE_INTEGER);
 integer(c.trainCurveSeats??0,0,7);integer(c.curveTrainingGames??0,0,c.games);
 if(c.rewardObjective!==undefined || c.rewardFromGame!==undefined){
  if(c.rewardObjective!==OBJECTIVE && c.rewardObjective!==TOP4_OBJECTIVE)throw Error('unknown training reward objective');
  integer(c.rewardFromGame,1,c.games);
 }
 for(const k of ['w','m','v']){if(!Array.isArray(c[k])||c[k].length!==dim||c[k].some(x=>!Number.isFinite(x)||(k==='v'&&x<0)))throw Error('invalid checkpoint '+k);c[k]=Float64Array.from(c[k]);}
 if(c.trainRulePolicies!==undefined){checkRoster(c.trainRulePolicies);if(c.trainRulePolicies.length!==c.trainCurveSeats)throw Error('训练陪练数量不匹配');}
 if(c.trainTribeRules!==undefined){if(!c.trainRulePolicies?.includes('balanced'))throw Error('综合 AI 配置没有对应陪练');compileRules(c.trainTribeRules);}
 if(c.demonstrations!==undefined){
  if(!Array.isArray(c.demonstrations))throw Error('invalid offline training history');
  for(const d of c.demonstrations){
   if(!isNoHeroRuleset(d?.ruleset)||d.epochs!==1||!['datasetSha256','sourceWeightHash'].every(k=>/^[a-f0-9]{64}$/.test(d[k])))throw Error('invalid demonstration provenance');
   integer(d.firstSeed,0,2**32-1);integer(d.lastSeed,d.firstSeed,2**32-1);integer(d.games,1,2**32);integer(d.decisions,1,Number.MAX_SAFE_INTEGER);
   if(d.games!==d.lastSeed-d.firstSeed+1)throw Error('invalid demonstration seed range');
  }
 }
 if(c.parent!==undefined){
  const expected=c.schema===STATE_ATTENTION?BOARD_ATTENTION:c.schema===BOARD_ATTENTION?ATTENTION:c.schema===ATTENTION?SCHEMA:null;
  if(!expected||c.parent?.schema!==expected||!Number.isSafeInteger(c.parent.games)||c.parent.games<0||!/^[a-f0-9]{64}$/.test(c.parent.weightHash))throw Error('invalid warm-start lineage');
 }
 if(weightHash(c)!==c.weightHash)throw Error('model weight hash mismatch');return c;
}
function atomic(file,data){const tmp=file+'.tmp-'+process.pid;fs.writeFileSync(tmp,JSON.stringify(data)+'\n','utf8');try{fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}}
export function saveModel(file,c){atomic(file,{schema:c.schema,parent:c.parent,ruleset:c.ruleset,demonstrations:c.demonstrations,trainLobby:c.trainLobby,trainRulePolicies:c.trainRulePolicies,trainTribeRules:c.trainTribeRules,trainCurveSeats:c.trainCurveSeats,curveTrainingGames:c.curveTrainingGames,seed:c.seed,lr:c.lr,games:c.games,choices:c.choices??0,rewardObjective:c.rewardObjective,rewardFromGame:c.rewardFromGame,weightHash:weightHash(c),w:[...c.w],m:[...c.m],v:[...c.v]});}
export function train(c,games,onGame=()=>{},opts={}){
 const lobby=opts.lobby??c.trainLobby??'standard';
 const heroes=opts.heroes??!isNoHeroRuleset(c.ruleset);
 if(opts.curveSeats!==undefined&&opts.rulePolicies!==undefined)throw Error('请只指定 --curve-seats 或 --rule-policies');
 const ids=opts.rulePolicies??(opts.curveSeats===undefined?c.trainRulePolicies:undefined);
 if(ids!==undefined)checkRoster(ids);
 const curveSeats=ids?.length??opts.curveSeats??c.trainCurveSeats??0;
 const hasBalanced=ids?.includes('balanced');
 if(opts.tribeRules!==undefined&&!hasBalanced)throw Error('--tribe-rules 需要综合 AI 陪练');
 const rules=hasBalanced?(opts.tribeRules??c.trainTribeRules??defaultRules):undefined;
 const presets=ids?.map(id=>makeProfile(id,rules));
 const draw=lobby==='standard'?null:samplerFor(lobby);
 integer(curveSeats,0,7);
 integer(c.seed,0,TRAIN_END-1);integer(games,1,TRAIN_END-c.seed-c.games);
 for(let i=0;i<games;i++){const seed=c.seed+c.games,ruleSeats=Array.from({length:curveSeats},(_,j)=>(c.games+j)%8);
  const learningSeats=Array.from({length:8},(_,s)=>s).filter(s=>!ruleSeats.includes(s));
  const ps=Array.from({length:8},(_,s)=>ruleSeats.includes(s)?(presets?.[ruleSeats.indexOf(s)]??curveBuyer):actor(c,true));
  const activeTribes=draw?.(seed);
  const match=runGame(seed,ps,{record:false,activeTribes,heroes}); // No rewards, weights, or hidden opponent data are exposed to the actors during the game.
  const grad=update(c,match.rank,ps,learningSeats);c.ruleset=match.ruleset;c.trainLobby=lobby;c.trainCurveSeats=curveSeats;c.trainRulePolicies=ids?.slice();c.trainTribeRules=rules===undefined?undefined:structuredClone(rules);
  c.curveTrainingGames=(c.curveTrainingGames??0)+Number(curveSeats>0);
  c.choices=(c.choices??0)+learningSeats.reduce((n,s)=>n+ps[s].choices,0);
  onGame({seed,ruleset:match.ruleset,games:c.games,grad,turns:match.turns,activeTribes:match.activeTribes,ruleSeats,rulePolicies:ids,rank:match.rank});}
 return c;
}
const summary=xs=>({games:xs.length,mean:xs.reduce((s,x)=>s+x,0)/xs.length,meanPoints:xs.reduce((s,x)=>s+rankReward(x),0)/xs.length,top4:xs.filter(x=>x<=4).length,wins:xs.filter(x=>x===1).length});
export function evaluate(c,games=64,seed=3000000000){
 integer(games,1,10000);integer(seed,EVAL_START,2**32-games);
 const heroes=!isNoHeroRuleset(c.ruleset);
 if(c.demonstrations?.some(d=>seed<=d.lastSeed&&seed+games-1>=d.firstSeed))throw Error('Evaluation seeds overlap offline demonstrations');
 const init=c.schema===STATE_ATTENTION?newStateModel(c.seed,c.lr):c.schema===BOARD_ATTENTION?newBoardModel(c.seed,c.lr):c.schema===ATTENTION?newAttentionModel(c.seed,c.lr):newModel(c.seed,c.lr),out={ruleset:heroes?RULESET:NO_HERO_RULESET,schema:c.schema,model:weightHash(c),trainedGames:c.games,trainStart:c.seed,evalStart:seed,games,comparisons:{}};
 for(const opponent of ['initial','v7-planner']){const before=[],after=[];for(let i=0;i<games;i++){const seat=i%8;
   for(const [candidate,res] of [[init,before],[c,after]]){const ps=Array.from({length:8},(_,j)=>j===seat?actor(candidate):opponent==='initial'?actor(init):planner);
    const g=runGame(seed+i,ps,{record:false,heroes,activeTribes:!heroes&&c.trainLobby&&c.trainLobby!=='standard'?samplerFor(c.trainLobby)(seed+i):undefined});res.push(1+g.rank.indexOf(seat));}}
  const delta=before.map((x,i)=>x-after[i]),avg=delta.reduce((x,y)=>x+y)/games;
  out.comparisons[opponent]={before:summary(before),after:summary(after),meanImprovement:avg,
   pairedSE:games>1?Math.sqrt(delta.reduce((s,x)=>s+(x-avg)**2,0)/(games*(games-1))):null,beforeRanks:before,afterRanks:after};
 }return out;
}
function options(args,accepted){const opts={};for(let i=0;i<args.length;i+=2){const key=args[i]?.slice(2),v=args[i+1];
 if(!args[i].startsWith('--')||!accepted.includes(key)||opts[key]!==undefined||!v||v.startsWith('--'))throw Error('invalid option: '+args[i]);opts[key]=v;}return opts;}
export function main(args){const [cmd,...rest]=args;
 if(cmd==='train'){const o=options(rest,['games','seed','lr','out','resume','save-every','lobby','curve-seats','rule-policies','tribe-rules','arch','init-linear','init-attention','init-board']),file=o.out??o.resume??'selfplay-local.json';
  if(o.resume&&['seed','lr','arch','init-linear','init-attention','init-board'].some(k=>o[k]!==undefined))throw Error('resume uses the architecture, seed and optimizer in the checkpoint');
  const arch=o.arch??(o['init-linear']?'attention':o['init-attention']?'board-attention':'state-attention');
  if(!['state-attention','board-attention','attention','linear'].includes(arch)||o['init-linear']&&arch!=='attention'||o['init-attention']&&arch!=='board-attention'||o['init-board']&&arch!=='state-attention')throw Error('--arch: state-attention, board-attention, attention or linear; --init-board requires state-attention; --init-linear requires attention, --init-attention requires board-attention');
  if(fs.existsSync(file)&&(!o.resume||path.resolve(o.resume)!==path.resolve(file)))throw Error('file exists; use --resume, or choose a new --out file');
  const source=o['init-linear']??o['init-attention']??o['init-board'],parent=source?loadModel(source):null;
  const seed=integer(Number(o.seed??(parent?parent.seed+parent.games:1000)),0,TRAIN_END-1),lr=rate(Number(o.lr??(arch==='linear' ? .012 : .002)));
  const c=o.resume?loadModel(o.resume):arch==='state-attention'?newStateModel(seed,lr,parent):arch==='board-attention'?newBoardModel(seed,lr,parent):arch==='attention'?newAttentionModel(seed,lr,parent):newModel(seed,lr);
  const every=integer(Number(o['save-every']??64),1,1000000),games=Number(o.games??256),prior=weightHash(c);let last=0;
  train(c,games,x=>{if(x.games%every===0){saveModel(file,c);last=x.games;console.log('已保存：'+x.games+' 局，'+c.choices+' 次采样决策');}},{lobby:o.lobby,curveSeats:o['curve-seats']===undefined?undefined:Number(o['curve-seats']),rulePolicies:o['rule-policies']?.split(',').map(s=>s.trim()),tribeRules:o['tribe-rules']?JSON.parse(fs.readFileSync(o['tribe-rules'],'utf8')):undefined});
  if(c.games!==last)saveModel(file,c);console.log('训练完成：新增 '+games+' 局，累计 '+c.games+' 局。模型 '+file+'；权重 '+prior.slice(0,12)+' → '+weightHash(c).slice(0,12));
 }else if(cmd==='eval'){const o=options(rest,['model','games','seed','out']);
  const c=loadModel(o.model??fileURLToPath(defaultModelURL()));
  if(o.out&&fs.existsSync(o.out))throw Error('evaluation output exists; choose another file');
  const out=evaluate(c,Number(o.games??64),Number(o.seed??3000000000));
  for(const [k,x] of Object.entries(out.comparisons))console.log('对手 '+k+' ×7｜未训练 '+x.before.mean.toFixed(3)+' → 已训练 '+x.after.mean.toFixed(3)+'｜前四 '+x.after.top4+'/'+out.games+'｜场均积分 '+x.before.meanPoints.toFixed(3)+' → '+x.after.meanPoints.toFixed(3));
  if(o.out)atomic(o.out,out);
 }else throw Error('用法：node selfplay.mjs train [--rule-policies standard,aggressive,rush,balanced] [--arch state-attention|board-attention|attention|linear] [--init-board v3.json | --init-attention v2.json | --init-linear v1.json] --games 256 --out model.json；续训：train --resume model.json --games 256；评估：eval --model model.json --games 64');}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=1;}}
