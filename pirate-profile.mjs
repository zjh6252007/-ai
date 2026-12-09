// Opt-in fixed opponent. Only uses the seat's public observation and legal menu.
import {pirate} from './pirate-cards.mjs';
import {isShopMinion,body} from './curve-buyer.mjs';
import {price} from './undead.mjs';
import {owned} from './stock.mjs';

const sail=c=>isShopMinion(c)&&pirate(c);
const engines=new Set(['rogers','privateer','captain']);
const support={bandit:38,wreck:39,courier:24,cleave:22,freedom:25,peggy:18,haggler:15,hooktail:14};
const result=(action,reason)=>({action,reason});
const best=(items,f)=>items.reduce((winner,x)=>!winner||f(x)>f(winner)?x:winner,null);
const slots=(cards,pred)=>cards.flatMap((c,i)=>pred(c)?[{c,i}]:[]);
const plays=(legal,op,i)=>legal.filter(a=>a===op+':'+i||a.startsWith(op+':'+i+':'));
const usefulSpell=c=>c?.bounty||['coin','goldRush','arrow','fort'].includes(c?.tag);

export function makePirateProfile(curve){
 function spawn(){return {name:'海盗 AI',lockedTribe:'海盗',forSeat:spawn,
  order:v=>v.board.map((_,i)=>i).sort((a,b)=>Number(v.board[b].tag==='cleave')-Number(v.board[a].tag==='cleave')||a-b),
  act(v,legal,r){
   if(v.activeTribes&&!v.activeTribes.includes('海盗'))throw Error('海盗 AI 只参加开放海盗的对局');
   const row=v.board, pirates=row.filter(sail), has=t=>row.some(c=>c.tag===t);
   const held=slots(v.hand,c=>sail(c)&&!(c.unlockTurn>v.turn));
   const offers=slots(v.shop,sail), can=a=>legal.includes(a);
   const missing=c=>engines.has(c.tag)&&!has(c.tag);
   const copies=Math.max(1,...row.filter(c=>c.tag==='privateer').map(c=>c.golden?3:2));
   const stockpile=v.hand.some(c=>c.bounty);
   function value(c){
    const base=(support[c.tag]??0)+c.tier+Math.min(22,body(c)/3);
    if(!engines.has(c.tag))return base;
    // A second ordinary Privateer does not add a cast. Rogers and Captain do stack.
    if(c.tag==='privateer'&&has('privateer')&&!c.golden)return base;
    return base+({rogers:120,captain:100+Math.min(pirates.length,6)*4,privateer:105+(stockpile?30:0)})[c.tag]+(missing(c)?50:0);
   }
   const triple=c=>!c.golden&&owned(v,c)>=2;
   const offerValue=s=>value(s.c)+(triple(s.c)?48:0)-price(s.c);
   function replace(c){
    const sell=slots(row,()=>true).filter(s=>can('sell:'+s.i)&&
     !(engines.has(s.c.tag)&&!row.some((x,i)=>i!==s.i&&x.tag===s.c.tag&&(!s.c.golden||x.golden))));
    const keep=u=>!sail(u)?-1000:(support[u.tag]??0)+u.tier+body(u)/2+(u.golden?8:0)+
     (u.tag==='privateer'&&!u.golden?0:engines.has(u.tag)?45:0);
    const weakest=best(sell,s=>-keep(s.c));
    return weakest&&(missing(c)||value(c)>keep(weakest.c)+4)?weakest:null;
   }
   function deploy(s){
    const options=plays(legal,'play',s.i);
    if(options.length){
     const friendly=options.filter(a=>a.split(':')[2]==='board');
     const a=best(friendly.map(action=>({action})),x=>{const u=row[+x.action.split(':')[3]];return sail(u)?value(u):-1000;});
     return result(a?.action??options[0],'先上场：'+s.c.name);
    }
    const victim=row.length===7&&replace(s.c);
    return victim?result('sell:'+victim.i,'用手中'+s.c.name+'替换'+victim.c.name):null;
   }
   if(v.discover.length){
    const options=slots(v.discover,c=>!!c).filter(s=>can('discover:'+s.i));
    const s=best(options,s=>sail(s.c)?1000+offerValue(s):usefulSpell(s.c)?200:0);
    return result('discover:'+s.i,'发现优先海盗；必选异族留在手中');
   }
   // Field the engine before any expenditure or spell (also frees a hand slot).
   for(const s of held.filter(s=>engines.has(s.c.tag)).sort((a,b)=>value(b.c)-value(a.c))){
    const move=deploy(s);if(move)return move;
   }
   // Purchases enter the hand before their spend trigger. Leave room for the
   // incoming card AND the bounty; use a non-generating spell to make space.
   if(has('rogers')&&v.hand.length>=9){
    const unload=legal.find(a=>{if(!a.startsWith('cast:'))return false;
     const [,i,z,j]=a.split(':'),c=v.hand[+i];
     return usefulSpell(c)&&c.tag!=='bounty3'&&(!z||z==='board'&&sail(row[+j]));});
    if(unload)return result(unload,'先用手牌，给罗杰斯生成的悬赏令留空位');
   }
   const due=curve[v.tier-1],level=due!==undefined?v.turn>=due:v.tier===5&&v.hp>15;
   if(level&&can('level'))return result('level','沿综合 AI 曲线升本');
   const buyable=offers.filter(s=>can('buy:'+s.i));
   if(v.turn===1&&buyable.length){
    const s=buyable[buyable.length===1?0:Math.floor(r()*buyable.length)];return result('buy:'+s.i,'首回合只在海盗中随机选');
   }
   const core=best(buyable.filter(s=>missing(s.c)),offerValue);
   if(core)return result('buy:'+core.i,'先补齐悬赏令核心：'+core.c.name);
   for(const s of held.sort((a,b)=>value(b.c)-value(a.c))){const move=deploy(s);if(move)return move;}

   // Never cast an Undead/unsupported targeted spell simply because it is legal.
   const casts=legal.filter(a=>a.startsWith('cast:')).flatMap(action=>{
    const [,ix,zone,j]=action.split(':'),c=v.hand[+ix];
    if(!usefulSpell(c)||zone&&!(zone==='board'&&sail(row[+j])))return [];
    if(c.tag==='bounty3'&&(!pirates.length||v.hand.length-1+copies>10))return [];
    if(!pirates.length&&!['coin','bounty4'].includes(c.tag))return [];
    return [{action,c,score:(c.tag==='bounty4'?65:c.tag==='coin'?60:40)+(zone?value(row[+j])/1000:0)}];
   });
   const cast=best(casts,x=>x.score);if(cast)return result(cast.action,'使用手牌：'+cast.c.name);

   // Value useful spells, not raw spending. At equal cost Wealth is worthwhile
   // with a spell/spend trigger; Privateer makes it profitable in its own right.
   const spends=has('rogers')||has('courier'), captain=has('captain');
   function spellValue(c){
    const p=price(c);
    if(c.tag==='bounty4'||c.tag==='coin'){
     const net=(c.bounty?2*copies:1)-p;
     return net>0||net===0&&(spends||captain||has('hooktail'))?220+net:0;
    }
    if(c.tag==='bounty3'&&(!pirates.length||v.hand.length+copies>10))return 0;
    if(!pirates.length||v.turn===1)return 0;
    if(c.bounty)return (copies>1||captain||spends||pirates.length>=4)?43+copies*5:0;
    if(c.tag==='goldRush'&&pirates.length>=3)return 52;
    return captain&&p<=1?45:0;
   }
   const liquidity=best(slots(v.shop,usefulSpell).filter(s=>can('buy:'+s.i)&&spellValue(s.c)>=200),s=>spellValue(s.c));
   if(liquidity)return result('buy:'+liquidity.i,'购买能回本并产生收益的经济法术');
   const wanted=s=>row.length<7||triple(s.c)||!!replace(s.c);
   const buy=best(buyable.filter(wanted),offerValue);
   const spell=best(slots(v.shop,usefulSpell).filter(s=>can('buy:'+s.i)&&spellValue(s.c)>0),s=>spellValue(s.c)-price(s.c));
   if(buy&&(!spell||row.length<5||offerValue(buy)>spellValue(spell.c)))return result('buy:'+buy.i,'选能上场或合成的海盗');
   if(spell)return result('buy:'+spell.i,'把铸币换成悬赏令或团队增益');
   if(offers.some(s=>missing(s.c)||triple(s.c))&&can('freeze-end'))return result('freeze-end','留住买不起的核心或三连');
   if(can('roll')&&v.hand.length<10&&(v.freeRolls>0||v.gold>=4||v.turn===1&&v.gold===3||
    row.some(c=>c.tag==='rogers'&&c.spentProgress===8)))return result('roll','刷新寻找海盗，或用一币完成罗杰斯进度');
   return result('end','结束海盗招募');
  }
 };}
 return spawn();
}
