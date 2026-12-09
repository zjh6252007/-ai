// Read-only self-play evaluation. Never calls train(), update(), or saveModel().
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {runGame} from './engine.mjs';
import {RULESET} from './rules.mjs';
import {types,KEYS,kw} from './neutral.mjs';
import {actor,weightHash} from './learned-policy.mjs';
import {loadModel} from './selfplay.mjs';

import {eligible,drawTribes} from './lobby-sampling.mjs';
export {drawTribes};
const unit=c=>({id:c.id??null,name:c.name,golden:!!c.golden,tier:c.tier,tribes:types(c),atk:c.atk,hp:c.hp,
  keywords:[...KEYS,'stealth'].filter(k=>kw(c,k)||c.tempKeys?.includes(k)),...(c.modules?.length?{modules:c.modules.map(m=>({tag:m.tag,golden:!!m.golden}))}:{})});
function stats(board){
  let attack=0,health=0,largestUnit=0;
  for(const c of board){
    if(!Number.isSafeInteger(c.atk)||!Number.isSafeInteger(c.hp))throw Error('Invalid stat on '+c.name);
    attack+=c.atk;health+=c.hp;largestUnit=Math.max(largestUnit,c.atk+c.hp);
  }
  return {count:board.length,attack,health,total:attack+health,largestUnit};
}
export function winnerRow(g,game){
  const seat=g.rank[0],last=g.history.at(-1),v=last.recruit.find(x=>x.seat===seat)?.end;
  if(!v)throw Error('No final recruit snapshot for winner in seed '+g.seed);
  const battle=last.battles.find(b=>b.left===seat||(!b.ghost&&b.right===seat));
  const left=battle?.left===seat,opp=left?battle?.right:battle?.left,ghost=left&&battle?.ghost;
  const enemy=!ghost&&last.recruit.find(x=>x.seat===opp)?.end;
  return {game,seed:g.seed,activeTribes:g.activeTribes,round:last.turn,ending:g.end,seat:seat+1,hero:v.hero,tavernTier:v.tier,heroHPBeforeCombat:v.hp,
    board:v.board.map((c,i)=>({position:i+1,...unit(c)})),...stats(v.board),
    finalCombat:battle?{opponentSeat:opp+1,ghost:!!ghost,outcome:battle.winner<0?'draw':battle.winner===Number(!left)?'win':'loss',
      ...(enemy?{opponentStats:stats(enemy.board)}:{})}:null,
    progression:g.history.map(h=>({round:h.turn,...stats(h.recruit.find(x=>x.seat===seat).end.board)}))};
}
export function distribution(rows,key){
  const xs=rows.map(r=>r[key]).sort((a,b)=>a-b);
  const q=p=>{const i=(xs.length-1)*p,l=Math.floor(i);return xs[l]+(xs[Math.ceil(i)]-xs[l])*(i-l);};
  const q1=q(.25),q3=q(.75),iqr=q3-q1,lo=q1-1.5*iqr,hi=q3+1.5*iqr;
  return {min:xs[0],p05:q(.05),q1,median:q(.5),q3,p95:q(.95),max:xs.at(-1),lowerFence:lo,upperFence:hi,
    lowGames:rows.filter(r=>r[key]<lo).map(r=>r.game),highGames:rows.filter(r=>r[key]>hi).map(r=>r.game)};
}
export function report(rows){
  const metrics=Object.fromEntries(['total','attack','health','largestUnit'].map(k=>[k,distribution(rows,k)]));
  const appearances=Object.fromEntries(eligible.map(t=>[t,rows.filter(g=>g.activeTribes.includes(t)).length]));
  return {metrics,appearances,distinctLobbies:new Set(rows.map(r=>r.activeTribes.slice().sort().join('/'))).size,
    invalidStats:rows.filter(r=>r.board.some(c=>c.atk<0||c.hp<=0)).map(r=>r.game),
    turnLimit:rows.filter(r=>r.ending==='turn-limit').map(r=>r.game)};
}
export function main([out,seedText='3658122000',countText='256',modelPath]){
  if(!out)throw Error('Usage: node champion-audit.mjs OUTPUT.json [FIRST_SEED] [GAMES] [MODEL]');
  const seed=Number(seedText),count=Number(countText);
  if(!Number.isInteger(seed)||seed<0||!Number.isInteger(count)||count<=0||seed+count>2**32)throw Error('Invalid seed range or count');
  if(fs.existsSync(out))throw Error('Output exists; choose a new output filename.');
  const file=modelPath??fileURLToPath(new URL('./model-v9-top4-2304.json',import.meta.url));
  const checkpointHash=()=>createHash('sha256').update(fs.readFileSync(file)).digest('hex'),checkpoint=checkpointHash();
  const m=loadModel(file),weights=weightHash(m),rows=[];
  for(let i=0;i<count;i++){
    const s=seed+i,activeTribes=drawTribes(s);
    const g=runGame(s,Array.from({length:8},()=>actor(m,false)),{activeTribes,record:true,auditStock:true});
    rows.push(winnerRow(g,i+1));
    if((i+1)%64===0)console.log('completed '+(i+1)+' / '+count);
  }
  if(weightHash(m)!==weights||checkpointHash()!==checkpoint)throw Error('Model changed during evaluation');
  const data={ruleset:RULESET,model:path.basename(file),modelGames:m.games,weightSHA256:weights,checkpointSHA256:checkpoint,training:false,
    seedStart:seed,seedEnd:seed+count-1,games:count,eligibleTribes:eligible,tribesPerGame:5,stockAudit:true,
    boardTiming:'最后一轮招募及回合末效果结算后、开战前的可见面板；左起站位。包含本局有效光环，不含战斗临时增益及召唤物。',
    metric:'total = Σ(攻击 + 生命)；largestUnit = 每局冠军单卡中最大的攻击 + 生命。分位数线性插值，严格越过 Q1−1.5×IQR 或 Q3+1.5×IQR 才标记。',
    summary:report(rows),champions:rows};
  fs.writeFileSync(out,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
  console.log('Saved '+out);console.log(JSON.stringify(data.summary));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2));
