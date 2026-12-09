import {pick,shuffled} from './rules.mjs';
import {owned} from './stock.mjs';
import {isSpell,isUndead,price} from './undead.mjs';
import {minion as isMinion,pirate,hasType} from './pirate-cards.mjs';

function strength(board){
  return board.reduce((sum,u)=>{
    const matches=board.some(t=>t!==u && hasType(t,u.tribe));
    const growth=u.tag==='growth' && matches ? 5 : 0;
    const room=Math.min(2,8-board.length),mult=u.golden?2:1,undead=board.filter(isUndead).length;
    const utility=(u.reborn?u.atk*.8:0)+(u.tag==='bonehead'?room*mult:0)
      +(u.tag==='scarlet' && undead>1?2*mult:0)+(u.rituals?room:0);
    const deathBodies=u.tag==='handless'?Math.min(2*mult,room+1)*3:0;
    const feeder=board.some(x=>['bonehead','handless','ossifier'].includes(x.tag)||x.rituals);
    const synergy=({mummifier:undead>1?3:0,shade:feeder?5:0,crasher:feeder?5:0,colossus:feeder?3:0,
      thundering:feeder?4:0,winter:2,striker:feeder?4:0,corpse:Math.min(4,undead),weaver:undead>1?3:0})[u.tag]??0;
    const boars=board.filter(c=>c.tribe==='野猪人').length,boarValue=({geomancer:2,camper:2,piper:boars,foodie:4,banditboar:3,witch:boars,bonker:2+board.length,roogug:3+boars,vine:7,gemsmith:6,piggies:2*boars,earthpriest:boars,champion:3+boars,warlord:2*boars,shaman:3+board.length,rebornfarmer:3}[u.tag]??0);
    const crew=board.filter(pirate).length,sea=({blaster:3,cleave:u.atk*.85,peggy:crew>1?4:0,bandit:3,rogers:4,courier:crew,banker:3,mutineer:3,freedom:crew,privateer:3,captain:crew,parrot:3})[u.tag]??0;
    return sum+Math.sqrt(u.atk*u.hp)*2+((u.tag==='shield'||u.divine)?u.atk*.85:0)+((u.tag==='taunt'||u.taunt)?1:0)+growth+utility+deathBodies+(synergy+sea+boarValue+({patron:3,thief:4,artisan:4,brann:4,titus:feeder?6:2,spore:6,leeroy:8,mantid:10,balinda:3,guard:3,drakkari:3,musician:6,shot:4}[u.tag]??0))*mult;
  },0);
}
function option(v,u){
  const unit=u, base=strength(v.board);
  if(v.board.length<7) return {gain:strength([...v.board,unit])-base,remove:-1};
  return v.board.map((_,i)=>({gain:strength([...v.board.filter((_,j)=>j!==i),unit])-base,remove:i}))
    .reduce((a,b)=>a.gain>b.gain?a:b);
}
const choose=(action,reason)=>({action,reason});
const sacrifice=u=>({corpse:25,winter:18,bonehead:3,handless:4}[u.tag]??0)+(u.kind==='token'?9:0)-.12*(u.atk+u.hp);
function candidate(v,u,pairs){
  const o=option(v,u),n=owned(v,u);
  const bonus=!pairs?0:n===2?16+2*Math.min(v.tier+1,6):n===1?2.5:0;
  const cry=u.tag==='deathswarmer'?1+v.board.filter(isUndead).length:u.tag==='gargoyle'?2:0;
  return {...o,score:o.gain+bonus+cry,n};
}
function makePlanner(pairs){return {
  name:pairs?'三连策略':'仅战力估值',
  act(v,allowed){
    if(v.discover?.length){
      const options=v.discover.map((u,i)=>({i,...((isSpell(u)||u.kind==='power')?{score:u.tag==='fort'?5:6,n:0}:candidate(v,u,pairs))})).sort((a,b)=>b.score-a.score);
      return choose('discover:'+options[0].i,pairs && options[0].n===2?'这张发现牌能接出下一组三连':'比较发现候选能给阵容带来的提升');
    }
    const spellAction=allowed.find(a=>/^cast:\d+$/.test(a));if(spellAction)return choose(spellAction,'施放手牌中的酒馆法术');
    const discard=allowed.filter(a=>a.startsWith('activate:')&&a.includes(':hand:')).map(a=>({a,c:v.hand[+a.split(':')[3]]})).filter(x=>x.c.tag==='gem'&&!x.c.gemKey);
    if(discard.length&&v.hand.length<=8)return choose(discard[0].a,'用一张普通宝石换取多张');
    const stone=allowed.find(a=>/^activate:\d+$/.test(a)&&v.board[+a.split(':')[1]].tag==='stoneAge');if(stone)return choose(stone,'强化本回合购买的下一个随从');
    const dragonstorm=allowed.find(a=>/^activate:\d+$/.test(a)&&v.board[+a.split(':')[1]].tag==='scalelord');
    if(dragonstorm&&v.board.filter(c=>hasType(c,'龙')).length>=2)return choose(dragonstorm,'用巨龙风暴强化场上的龙');
    const trigger=allowed.filter(a=>a.startsWith('activate:')&&v.board[+a.split(':')[1]].tag==='engineer');
    if(trigger.length){const value=a=>{const c=v.board[+a.split(':')[3]];return (c.endAtk??0)+(c.endHp??0)+
        (['netherDrake','shaman','ignition','felDragon','musician','tideWatcher'].includes(c.tag)?8:1)*(c.golden?2:1);};
      return choose(trigger.sort((a,b)=>value(b)-value(a))[0],'提前触发一个友方随从的回合结束效果');}
    const thief=allowed.find(a=>/^activate:\d+$/.test(a)&&v.board[+a.split(':')[1]].tag==='thief');if(thief)return choose(thief,'花两金偷取攻击力最高的随从');
    const guard=allowed.filter(a=>a.startsWith('activate:')&&a.includes(':board:')&&v.board[+a.split(':')[1]].tag==='guard').sort((a,b)=>v.board[+b.split(':')[3]].atk-v.board[+a.split(':')[3]].atk)[0];if(guard)return choose(guard,'给主力临时关键词');
    const chameleon=allowed.find(a=>/^activate:\d+$/.test(a)&&v.board[+a.split(':')[1]].tag==='chameleon');
    if(chameleon&&v.hand.length<10)return choose(chameleon,'花两金发现随从，并复制它的亡语');
    const banker=allowed.find(a=>/^activate:\d+$/.test(a)&&v.board[+a.split(':')[1]].tag==='banker');
    if(banker&&v.gold>=2&&v.shop.filter(x=>x&&price(x)>0).length>=2)return choose(banker,'先给多张商品降价');
    const abilities=allowed.filter(a=>a.startsWith('activate:')&&a.includes(':board:')).map(a=>{
      const [,i,,j]=a.split(':'),src=v.board[i],u=v.board[j];return {a,score:src.tag==='skulker'?sacrifice(u):
        (v.gold===1||v.gold>=4?1:-5)+(u.tag==='ossifier'?4:0)-(u.rituals??0)};}).sort((a,b)=>b.score-a.score);
    if(abilities[0]?.score>0)return choose(abilities[0].a,'利用发动目标的亡语、铸币或召唤收益');
    if(v.gold===1||v.gold>=4){
      const targets=allowed.filter(k=>k.startsWith('power:0:board:')).sort((a,b)=>v.board[+b.split(':')[3]].atk-v.board[+a.split(':')[3]].atk);
      if(targets.length)return choose(targets[0],'对己方随从使用英雄技能');
      if(v.power==='galakrond'&&v.gold>=4){const a=allowed.find(k=>k.startsWith('power:0:shop:'));if(a)return choose(a,'提升酒馆随从星级');}
    }
    const curve=[0,2,5,7,9,11][v.tier]??99;
    if(pairs && v.hand.some(u=>u.golden) && v.tier<5 && v.hp>=16 && allowed.includes('level') && v.turn>=curve-1)
      return choose('level','金色随从还在手中；先升本，再打出拿更高星发现');
    const casts=allowed.filter(a=>a.includes(':board:') && a.startsWith('cast:'));
    if(casts.length){
      const score=a=>{const u=v.board[+a.split(':')[3]];if(v.hand[+a.split(':')[1]].tag==='gem')return (u.tag==='roogug'?12:0)+(u.tag==='witch'&&!u.missionDone?9:0)+(u.tribe==='野猪人'?2:0)+.05*u.atk;
        if(v.hand[+a.split(':')[1]].tag==='fort')return u.atk*.2+Number(u.tribe==='野猪人');return (u.tag==='taunt'?4:0)-(u.rituals??0)*4-u.hp*.05;};
      return choose(casts.sort((a,b)=>score(b)-score(a))[0],'选择场上的合法施法目标');
    }
    const otherCast=allowed.find(a=>a.startsWith('cast:'));if(otherCast)return choose(otherCast,'选择法术的合法模式或酒馆目标');
    const magnetic=allowed.filter(a=>a.includes(':magnet:'));
    if(magnetic.length&&v.board.length>=6)return choose(magnetic.sort((a,b)=>v.board[+b.split(':')[3]].atk-v.board[+a.split(':')[3]].atk)[0],'将磁力组件吸附到场上机械');
    const hand=v.hand.flatMap((u,i)=>!isMinion(u)||u.unlockTurn>v.turn||(u.doomTurn===v.turn && !['corpse','winter','maw','handless','gargoyle','deathswarmer'].includes(u.tag))?[]:[{...option(v,u),i,gold:u.golden}]).sort((a,b)=>Number(!!b.gold)-Number(!!a.gold)||b.gain-a.gain);
    if(hand.length && v.board.length<7){
      const key='play:'+hand[0].i,plays=allowed.filter(a=>a===key||a.startsWith(key+':'));
      const value=a=>v.hand[hand[0].i].tag==='foodie'?Number(a.endsWith((v.hp<10&&v.hand.length<7)?'gems':'power')):a.includes(':mode:')?Number(a.endsWith(v.board.reduce((s,c)=>s+c.atk-c.hp,0)>0?'health':'attack')):a.includes(':board:')?(['maw','robber'].includes(v.hand[hand[0].i].tag)?sacrifice(v.board[+a.split(':')[3]]):v.board[+a.split(':')[3]].atk):0;
      return choose(plays.sort((a,b)=>value(b)-value(a))[0],'打出随从并选择合法目标');
    }
    if((hand[0]?.gain>0 || hand[0]?.gold) && v.board.length===7)return choose('sell:'+hand[0].remove,'腾出位置换牌，或打出金色随从兑现发现');
    const offers=v.shop.flatMap((u,i)=>u&&!isSpell(u)?[{i,...candidate(v,u,pairs)}]:[]).sort((a,b)=>b.score-a.score);
    const best=offers[0], upgrade=allowed.includes('level');
    if(pairs && best?.n===2){
      if(allowed.includes('buy:'+best.i))return choose('buy:'+best.i,'已有对子，买下第三张合金并取得发现机会');
      if(v.gold<3)return choose('freeze-end','冻结商店，留下对子的第三张');
    }
    const pairTargets=pairs && [...v.board,...v.hand].some(u=>!u.golden && owned(v,u)===2);
    const budget=Math.min(10,v.turn+2);
    if(pairTargets && v.hp>14 && upgrade && v.tier>=2 && v.board.length>=5 && v.gold===budget &&
        v.gold>=4 && v.gold-v.cost<3 && (!best || best.score<3))
      return choose('roll','升本后买不起牌；先花一金找第三张，留三金可买');
    // Level on curve with health to spare; delay when survival and board space matter more.
    const urgent=v.hp<=13 && v.board.length<6 && best?.gain>5;
    if(upgrade && !urgent && v.turn>=curve && (v.hp>=16 || v.gold-v.cost>=3 || !best || best.gain<2))
      return choose('level','血量或剩余金币允许投资更高星级');
    if(best?.score>.5 && allowed.includes('buy:'+best.i))return choose('buy:'+best.i,pairs && best.n===1?'兼顾场面与对子，为三连保留机会':'买入后估算阵容增益最高');
    if(upgrade && (v.cost===0 || (v.board.length>=5 && (best?.gain??0)<2)))return choose('level','当前商店提升小，投资后续回合');
    const spell=v.shop.findIndex((u,i)=>isSpell(u)&&allowed.includes('buy:'+i)&&(u.id!=='BG37_900'||v.board.some(isUndead)));
    if(spell>=0 && !v.hand.some(isSpell))return choose('buy:'+spell,'按当前折后价购买法术');
    const cheap=offers.find(x=>x.score>0 && allowed.includes('buy:'+x.i));
    if(cheap)return choose('buy:'+cheap.i,'购买可负担的随从');
    if(v.gold>=4) return choose(allowed.includes('power')?'power':'roll',pairTargets?'找第三张或能立即提升场面的牌，保留买牌金币':'刷新后仍留有买一个随从的金币');
    if(best && best.gain>=Math.max(5,3*v.tier) && v.gold<3 && v.turn>1)return choose('freeze-end','金币用完，保留下一轮值得买的随从');
    return choose('end','结束招募，保留当前阵容');
  },
  order(v){
    const priority=u=>u.atk*(u.tag==='shield'?1.6:1)-Number(u.tag==='taunt')*.2;
    return v.board.map((_,i)=>i).sort((i,j)=>priority(v.board[j])-priority(v.board[i]));
  }
};}
export const planner=makePlanner(true),greedy=makePlanner(false);

// A playable baseline: same economy and legal interface, but no board valuation.
export const baseline={
  name:'随机购买基线',
  act(v,allowed,r){
    if(v.discover?.length)return choose(pick(allowed,r),'随机选择一个发现候选');
    const casts=allowed.filter(a=>a.startsWith('cast:')&&!a.includes(':shop:'));
    if(casts.length)return choose(pick(casts,r),'选择一个己方亡灵施法');
    const play=allowed.find(a=>a.startsWith('play:'));if(play)return choose(play,'有空位就出牌');
    const minion=v.hand.find(isMinion);
    if(minion && v.board.length===7){
      const low=v.board.map((u,i)=>({i,tier:u.tier})).sort((a,b)=>a.tier-b.tier)[0];
      if(low.tier<minion.tier)return choose('sell:'+low.i,'用高星替换低星');
    }
    if(allowed.includes('level') && v.turn>=([0,2,5,7,9,11][v.tier]??99))return choose('level','按固定回合升本');
    const buys=allowed.filter(a=>a.startsWith('buy:') && (v.board.length<7 ||
      (!v.hand.length && v.board.some(u=>u.tier<v.shop[Number(a.split(':')[1])].tier))));
    if(buys.length)return choose(pick(buys,r),'在可用随从中随机购买');
    if(v.gold>=4)return choose('roll','寻找可用随从');
    return choose('end','结束招募');
  },
  order:(v,r)=>shuffled(v.board.map((_,i)=>i),r)
};
