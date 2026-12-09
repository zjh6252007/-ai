// Recruiting/formation heuristics for the fixed balanced opponent only (normal card effects live in triggers.mjs).
import {isUndead,isSpell,price} from './undead.mjs';
import {kw} from './neutral.mjs';
import {castOptions} from './spell-effects.mjs';
import {isShopMinion,body} from './curve-buyer.mjs';

const ritualWeights={scaretaker:3,colossus:4,thundering:5,crasher:6},swarmWeights={corpse:4,weaver:5};
export const ritualCore=c=>Object.hasOwn(ritualWeights,c?.tag);
export const undeadCore=c=>ritualCore(c)||Object.hasOwn(swarmWeights,c?.tag);
const generator=c=>['handless','bonehead'].includes(c.tag);
const frontline=c=>generator(c)||c.reborn||c.tag==='mummifier'||(c.rituals??0)>0;
const roles={ritual:'仪式溢出',swarm:'行尸纺织工',setup:'亡灵过渡'};
const copies=c=>c.golden?2:1;
const sum=(xs,f)=>xs.reduce((n,c)=>n+f(c),0);
export function undeadLine(v,ritualBought){
 const b=v.board,ritualBase=sum(b,c=>(ritualWeights[c.tag]??0)*copies(c)),swarmBase=sum(b,c=>(swarmWeights[c.tag]??0)*copies(c));
 const ritual=ritualBought&&ritualBase?ritualBase+Math.min(4,sum(b,c=>c.rituals??0))+Number(b.length>=6):0;
 const swarm=swarmBase?swarmBase+Math.min(4,sum(b,c=>generator(c)?2:Number(!!c.reborn)))+Math.min(2,Math.floor((v.undeadAtk??0)/6)):0;
 return !ritual&&!swarm?'setup':ritual>0&&ritual>=swarm?'ritual':'swarm';
}
// Keep all layers together on an expendable, early-dying body; do not load a payoff or another protected engine.
export function ritualCarrier(b){
 return b.map((c,i)=>({c,i})).filter(({c})=>isUndead(c)&&!undeadCore(c)&&!['shade'].includes(c.tag))
  .sort((a,b)=>(b.c.rituals??0)-(a.c.rituals??0)||Number(kw(b.c,'taunt'))-Number(kw(a.c,'taunt'))||
   Number(generator(b.c))-Number(generator(a.c))||a.c.hp-b.c.hp||a.i-b.i)[0]?.i??-1;
}
export function undeadOrder(v,bought){
 const b=v.board,L=undeadLine(v,bought),ix=b.map((_,i)=>i);
 if(L==='setup')return ix;
 if(L==='ritual'){
  const t=ritualCarrier(b);
  const slot=i=>i===t?0:ritualCore(b[i])||b[i].tag==='weaver'?3:b[i].tag==='corpse'?1:2;
  return ix.sort((a,b)=>slot(a)-slot(b));
 }
 // Corpse buffs later waves. Interleave small expendables and summoners, keep the aura engines behind them.
 const corpses=ix.filter(i=>b[i].tag==='corpse'),rest=ix.filter(i=>b[i].tag!=='corpse');
 const back=rest.filter(i=>undeadCore(b[i])||b[i].tag==='shade'),front=rest.filter(i=>!back.includes(i));
 const waves=front.filter(i=>frontline(b[i])),others=front.filter(i=>!waves.includes(i)).sort((a,z)=>b[a].hp-b[z].hp);
 const order=[...corpses];while(waves.length||others.length){if(others.length)order.push(others.shift());if(waves.length)order.push(waves.shift());}
 return [...order,...back];
}
// Cheap tavern spells with a real positive use; do not buy a transform, sacrifice or reroll just to proc Weaver.
const friendlySpells=new Set(['coin','arrow','fort','banana','bread','earth','fire','roar','tea','stormwind','ring','goldRush','bounty0','bounty1','bounty2','bounty4','investment','tombs']);
function scoreBody(c,L,b,ritualBought){
 if(!isShopMinion(c))return -100;
 const cheapBody=Math.min(7,Math.log2(1+Math.max(0,body(c))))*.65+(c.tier??1)*.35;
 if(!isUndead(c))return cheapBody-25;
 let role=0;
 if(ritualCore(c))role=(L==='swarm'?4:10)+(ritualWeights[c.tag]??0)+(c.tag==='scaretaker'&&!b.some(x=>x.tag==='scaretaker')&&L==='ritual'?4:0);
 else if(c.tag==='corpse'||c.tag==='weaver')role=(L==='ritual'?4:10)+swarmWeights[c.tag];
 else if(generator(c))role=L==='swarm'?11:5;
 else if(c.tag==='shade'||c.tag==='crawler')role=L==='swarm'?9:3;
 else if(c.tag==='gargoyle')role=L==='ritual'?9:1;
 else if(c.tag==='skulker'||c.tag==='maw')role=L==='swarm'&&b.some(x=>x.tag==='corpse')?7:1;
 else if(c.reborn||c.tag==='mummifier')role=L==='swarm'?6:3;
 return cheapBody+role+(c.golden?2:0)+(ritualBought?Math.min(15,(c.rituals??0)*4):0);
}
const dangerous=new Set(['devour','evolve','earthmother','passBoard','passShop','confiscate','tides','hamul','portrait','hasty','lasso','time','pants']);
export function undeadAction(v,legal,ritualBought,levelReason,customRanks){
 const b=v.board,L=undeadLine(v,ritualBought),carrier=ritualCarrier(b),all=[...b,...v.hand];
 const has=a=>legal.includes(a),pick=(action,why)=>({action,reason:roles[L]+'：'+why});
 const base=c=>scoreBody(c,L,b,ritualBought);
 const loose= c=>!c.golden&&sum(all,x=>!x.golden&&x.name===c.name?1:0)>=2;
 const rank=c=>{
  const first=!all.some(x=>x.name===c.name);
  // Once the engine is online, the missing half of the combo is worth more than a redundant payoff.
  let fit=0;
  if(L==='ritual'){
   if(carrier<0&&!undeadCore(c)&&isUndead(c))fit+=8;
   if(first&&c.tag==='scaretaker')fit+=6;
   if(first&&ritualCore(c)&&c.tag!=='scaretaker'&&!b.some(x=>ritualCore(x)&&x.tag!=='scaretaker'))fit+=7;
  }
  if(L==='swarm'&&generator(c)&&!b.some(generator))fit+=7;
  return base(c)+fit+(loose(c)?12:0)+(customRanks?.has(c.id??c.name)?3:0);
 };
 if(v.discover.length){
  const ds=legal.filter(a=>a.startsWith('discover:')).sort((a,z)=>rank(v.discover[+z.split(':')[1]])-rank(v.discover[+a.split(':')[1]]));
  return pick(ds[0],'优先发现适合当前路线的亡灵，发现不算购买');
 }
 if(levelReason&&has('level'))return pick('level',levelReason);
 const actions=legal.map(a=>{const [op,i,zone,j]=a.split(':');return {a,op,i:+i,zone,j:+j};});
 const protectedUnit=i=>(undeadCore(b[i])||b[i].tag==='shade')&&
   !b.some((c,j)=>j!==i&&c.tag===b[i].tag&&(c.golden||!b[i].golden))||(i===carrier&&b[i].rituals>0);
 // Always keep one corpse. A second copy in hand must be playable and not about to expire.
 const spare=i=>b[i]?.tag==='corpse'&&!b[i].golden&&!(b[i].rituals>0)&&
  (b.some((c,j)=>i!==j&&c.tag==='corpse')||v.hand.some(c=>c.tag==='corpse'&&!(c.unlockTurn>v.turn)&&c.doomTurn!==v.turn));
 const sacrifice=actions.find(a=>a.op==='activate'&&b[a.i]?.tag==='skulker'&&a.zone==='board'&&spare(a.j));
 if(L==='swarm'&&sacrifice)return pick(sacrifice.a,'主动触发备用疫病行尸的亡语，保留一只');
 const hand=v.hand.map((c,i)=>({c,i})).filter(x=>isShopMinion(x.c)&&!(x.c.unlockTurn>v.turn)&&!(undeadCore(x.c)&&x.c.doomTurn===v.turn))
  .sort((a,z)=>base(z.c)-base(a.c)||a.i-z.i);
 const safePlay=(a,c)=>!['maw','robber'].includes(c.tag)||!a.zone||(a.zone==='board'&&spare(a.j));
 for(const {c,i} of hand){
  const play=actions.find(a=>a.op==='play'&&a.i===i&&safePlay(a,c));
  if(play)return pick(play.a,'打出'+c.name+(play.zone==='board'&&['maw','robber'].includes(c.tag)?'，用备用行尸触发亡语':''));
 }
 // Never blindly sell a protected engine/stack carrier to make room for a big but unrelated body.
 const victims=actions.filter(a=>a.op==='sell'&&!protectedUnit(a.i)).sort((a,z)=>base(b[a.i])-base(b[z.i])||a.i-z.i);
 const upgrade=hand.find(({c})=>isUndead(c)&&(!['maw','robber'].includes(c.tag)||b.some((_,j)=>spare(j))));
 if(b.length===7&&upgrade&&victims.length){
  const victim=b[victims[0].i];if(!isUndead(victim)||base(upgrade.c)>base(victim)+1)return pick(victims[0].a,'为手中的'+upgrade.c.name+'替换'+victim.name);
 }
 const ritualCast=actions.find(a=>a.op==='cast'&&v.hand[a.i]?.tag==='ritual'&&a.zone==='board'&&a.j===carrier);
 if(L==='ritual'&&carrier>=0&&ritualCast)return pick(ritualCast.a,'邪恶仪式集中给'+b[carrier].name);
 // Free spells in hand: only beneficial targets on our board, no accidental destruction or ritual casting.
 const casts=actions.filter(a=>a.op==='cast'&&v.hand[a.i].tag!=='ritual'&&!dangerous.has(v.hand[a.i].tag)&&
  (!a.zone||a.zone==='mode'||a.zone==='board')).sort((a,z)=>{
   const val=k=>k.zone==='board'?(v.hand[k.i].tag==='fort'?(k.j===carrier?20:protectedUnit(k.j)?-20:0):base(b[k.j])):0;
   return val(z)-val(a);
  });
 if(casts.length)return pick(casts[0].a,'使用手中法术'+v.hand[casts[0].i].name);
 const buys=actions.filter(a=>a.op==='buy');
 const minions=buys.filter(a=>isShopMinion(v.shop[a.i])&&isUndead(v.shop[a.i])).sort((a,z)=>rank(v.shop[z.i])-rank(v.shop[a.i])||a.i-z.i);
 const fits=c=>b.length<7||loose(c)||victims.length>0&&base(c)>base(b[victims[0].i])+1;
 const best=minions.find(a=>fits(v.shop[a.i])&&!hand.some(h=>h.c.name===v.shop[a.i].name&&!loose(h.c)));
 if(best&&(undeadCore(v.shop[best.i])||loose(v.shop[best.i])||
    L==='swarm'&&generator(v.shop[best.i])&&!b.some(generator)||L==='ritual'&&carrier<0&&!undeadCore(v.shop[best.i])))
  return pick(best.a,'优先购买核心、载体或第一波召唤随从：'+v.shop[best.i].name);
 const activate=actions.find(a=>a.op==='activate'&&b[a.i]?.tag==='scaretaker'&&a.zone==='board'&&a.j===carrier);
 if(L==='ritual'&&carrier>=0&&activate)return pick(activate.a,'管理员给'+b[carrier].name+'追加仪式');
 // Spend on spells after buying key bodies. While rebuilding, reserve enough to buy a minion.
 const weaver=b.some(c=>c.tag==='weaver'),reserve=b.length<5&&best?price(v.shop[best.i]):0;
 const spells=buys.filter(a=>{
  const c=v.shop[a.i];if(!isSpell(c)||c.tavern===false||v.gold-price(c)<reserve)return false;
  if(c.tag==='ritual')return L==='ritual'&&carrier>=0;
  if(!weaver||price(c)>2||!friendlySpells.has(c.tag))return false;
  // Check if it will have a valid target AFTER it leaves the shop.
  return castOptions(c,{...v,shop:v.shop.map((x,i)=>i===a.i?null:x)}).some(o=>!o.length||o[0]==='mode'||o[0]==='board');
 }).sort((a,z)=>Number(v.shop[z.i].tag==='ritual')-Number(v.shop[a.i].tag==='ritual')||price(v.shop[a.i])-price(v.shop[z.i])||a.i-z.i);
 if(spells.length){const a=spells[0];return pick(a.a,v.shop[a.i].tag==='ritual'?'买仪式强化载体':'买低费酒馆法术触发纺织工');}
 if(best)return pick(best.a,'补充'+v.shop[best.i].name);
 if(v.hand.length<10&&has('freeze-end')&&v.shop.some(c=>c&&undeadCore(c)&&!minions.some(a=>v.shop[a.i]===c)&&fits(c)))return pick('freeze-end','保留暂时买不起的核心');
 if(v.hand.length<10&&has('roll')&&(v.gold>=4||v.freeRolls>0&&v.gold>=3))return pick('roll','刷新寻找路线组件，保留买牌金币');
 return pick('end','保留阵容，结束招募');
}
