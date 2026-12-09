// Fixed opponents, not trainable policies. Purchase confirmations come from engine.recruit.
import fs from 'node:fs';
import {ritualCore,undeadCore,undeadAction,undeadOrder,undeadLine} from './undead-profile.mjs';
import {CARDS} from './rules.mjs';
import {TRIBES,types} from './neutral.mjs';
import {body,byOffer,curveBuyer,isShopMinion,recruitChoice} from './curve-buyer.mjs';
import {standardRecruit} from './standard-spells.mjs';
import {makePirateProfile} from './pirate-profile.mjs';
export const LEGACY_PROFILE='rules-v1',PROFILE_VERSION='rules-v2-standard-spells-undead';
export const PROFILE_NAMES=Object.freeze({standard:'标准 AI',aggressive:'激进 AI',rush:'快攻 AI',balanced:'综合 AI'});
export const IDS=Object.freeze(Object.keys(PROFILE_NAMES));
export const STANDARD_CURVE=Object.freeze([2,5,7,10]),BALANCED_CURVE=Object.freeze([2,4,6,8]);
const picks=[new Set(),new Set(['BG28_590','BG25_001']),new Set(['BG37_001'])];
export const defaultRules=JSON.parse(fs.readFileSync(new URL('./tribe-rules.json',import.meta.url),'utf8'));
const knownCards=new Map(CARDS.flatMap(c=>[[c.name,c],...(c.id?[[c.id,c]]:[])]));
// Rules are explicit: for a dual-type trigger, the enclosing tribe is the chosen direction.
export function compileRules(raw,version=PROFILE_VERSION){
 if(![LEGACY_PROFILE,PROFILE_VERSION].includes(version))throw Error('未知规则策略版本：'+version);
 const current=version===PROFILE_VERSION;
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('种族购买配置必须是对象');
 const triggers=new Map(current?CARDS.filter(undeadCore).map(c=>[c.id,'亡灵']):[]),ranks=new Map();
 for(const [tribe,entry] of Object.entries(raw)){
  if(!TRIBES.includes(tribe)||!entry||typeof entry!=='object'||Array.isArray(entry)||Object.keys(entry).some(k=>!['triggers','priority'].includes(k)))throw Error('种族购买配置无效：'+tribe);
  for(const key of ['triggers','priority']){
   const list=entry[key]??[];if(!Array.isArray(list))throw Error('需要卡牌列表：'+key);
   const order=new Map();
   for(const id of list){const c=knownCards.get(id);if(!c||!types(c).includes(tribe))throw Error('找不到该种族随从：'+id+' / '+tribe);
    const k=c.id??c.name;if(order.has(k))throw Error('重复卡牌：'+id);
    order.set(k,order.size);
    if(key==='triggers'){if(current&&tribe==='亡灵'&&!undeadCore(c))throw Error('只有亡灵核心牌能锁亡灵：'+id);if(triggers.has(k)&&triggers.get(k)!==tribe)throw Error('一张触发牌只能指定一个锁定种族：'+id);triggers.set(k,tribe);}
   }
   if(key==='priority')ranks.set(tribe,order);
  }
 }
 return {triggers,ranks};
}
const cardKey=c=>c.id??knownCards.get(c.name)?.id??c.name;
export function makeProfile(id,rules=defaultRules,version=PROFILE_VERSION){
 const current=version===PROFILE_VERSION;
 if(id==='pirate'&&current)return makePirateProfile(BALANCED_CURVE);
 if(!IDS.includes(id))throw Error('未知 AI：'+id);
 const {triggers,ranks}=compileRules(rules,version);
 function spawn(){
  let tribe=null,bought=false,ritualBought=false;
  return {name:PROFILE_NAMES[id],order:v=>current&&tribe==='亡灵'?undeadOrder(v,ritualBought):curveBuyer.order(v),forSeat:spawn,get lockedTribe(){return tribe;},
   route:v=>current&&tribe==='亡灵'?undeadLine(v,ritualBought):null,
   onBought(c){bought=true;if(id!=='balanced')return;
    if(!tribe)tribe=triggers.get(cardKey(c))??null;
    if(tribe==='亡灵'&&ritualCore(knownCards.get(cardKey(c))??c))ritualBought=true;
   },
   act(v,legal,r){
    const curve=id==='standard'?STANDARD_CURVE:id==='balanced'?BALANCED_CURVE:[],due=curve[v.tier-1];
    let levelReason=null;
    if(due!==undefined&&v.turn>=due)levelReason='按曲线升至 '+(v.tier+1)+' 本（计划第 '+due+' 回合）';
    if(id==='aggressive')levelReason='有足够铸币，立即升本';
    if(id==='rush'&&v.cost===0)levelReason='优先购买；本次升本免费';
    if(id==='balanced'&&v.tier===5&&v.hp>15)levelReason='生命值高于 15，有足够铸币才升 6 本';
    if(id==='standard'&&current)return standardRecruit(v,legal,levelReason);
    if(id!=='balanced')return recruitChoice(v,legal,{levelReason,freeAfterBuying:id==='rush',priorityReason:'按原购买逻辑：三连、星级、攻血和'});
    const key=cardKey,accept=c=>!tribe||types(c).includes(tribe),preferred=c=>picks[v.tier]?.has(key(c))??false;
    if(v.turn===1){
     // Sample occupied, affordable minion slots only from the engine's legal menu.
     // Use the seat's RNG, not the shop/combat stream. A forced buy needs no draw.
     const buys=legal.filter(a=>{
      if(!a.startsWith('buy:'))return false;
      const c=v.shop[Number(a.slice(4))];return isShopMinion(c)&&accept(c);
     });
     if(buys.length)return {action:buys[buys.length===1?0:Math.floor(r()*buys.length)],reason:'首回合：从可购买的随从中等概率选择'};
    }
    if(current&&tribe==='亡灵')return undeadAction(v,legal,ritualBought,levelReason,ranks.get(tribe));
    // Before the gate opens even a free Ritual must not be auto-cast by the generic spell fallback.
    if(current)legal=legal.filter(a=>!(a.startsWith('cast:')&&v.hand[+a.split(':')[1]]?.tag==='ritual'));
    const trigger=c=>!tribe&&triggers.has(key(c)),oldRank=byOffer(v),tribeRank=c=>ranks.get(tribe)?.get(key(c))??Infinity;
    function rank(a,b){
     const x=a.c,y=b.c;
     if(tribe)return (tribeRank(x)-tribeRank(y))||oldRank(a,b);
     const pref=Number(trigger(y))-Number(trigger(x))||Number(preferred(y))-Number(preferred(x));
     if(pref)return pref;
     if(v.tier===2)return (body(y)+y.tier)-(body(x)+x.tier)||oldRank(a,b);
     if(!bought||v.tier===1)return body(y)-body(x)||oldRank(a,b);
     return oldRank(a,b);
    }
    return recruitChoice(v,legal,{levelReason,rank,accept,locked:!!tribe,priority:c=>tribe?Number.isFinite(tribeRank(c)):trigger(c)||preferred(c),
     priorityReason:tribe?'已锁定'+tribe+'，仅购买同族随从':'综合购买：先看触发牌、本级优先牌，再比较随从'});
   }
  };
 }
 return spawn();
}
