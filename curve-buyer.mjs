// Deterministic, stateless benchmark. No policy weights, opponent view or combat simulation.
import {minion} from './pirate-cards.mjs';
import {owned} from './stock.mjs';

export const CURVE_ID='curve-buyer';
export const CURVE=Object.freeze([2,5,7,9]);
const unit=c=>minion(c)&&c.kind!=='power'&&c.kind!=='chest';
export {unit as isShopMinion};
export const body=c=>(c.atk??0)+(c.hp??0);
const quality=(a,b)=>b.tier-a.tier||body(b)-body(a);
const triple=(v,c)=>unit(c)&&!c.golden&&owned(v,c)>=2;
export const byOffer=v=>(a,b)=>Number(triple(v,b.c))-Number(triple(v,a.c))||quality(a.c,b.c)||a.i-b.i;
const slots=(cards)=>cards.flatMap((c,i)=>unit(c)?[{i,c}]:[]);
const act=(action,reason)=>({action,reason});

// Shared buying/hand/replacement code; legacy callers use exactly the original defaults.
export function recruitChoice(v,legal,{levelReason=null,freeAfterBuying=false,rank=byOffer(v),accept=()=>true,
    priority=()=>false,priorityReason='按当前购买优先级选择随从',locked=false}={}){
    const has=a=>legal.includes(a);
    if(v.discover.length){
      const options=slots(v.discover).filter(s=>has('discover:'+s.i)).sort((a,b)=>Number(accept(b.c))-Number(accept(a.c))||byOffer(v)(a,b));
      return act(options.length?'discover:'+options[0].i:legal[0],'发现：三连、星级、攻血和');
    }
    if(levelReason&&has('level')&&!freeAfterBuying)return act('level',levelReason);
    const offers=slots(v.shop).filter(s=>accept(s.c)).sort(rank),buy=offers.find(s=>has('buy:'+s.i));
    if(buy&&priority(buy.c))return act('buy:'+buy.i,priorityReason);
    if(buy&&triple(v,buy.c))return act('buy:'+buy.i,'先补齐已有对子');

    const hand=slots(v.hand).filter(s=>!(s.c.unlockTurn>v.turn)).sort((a,b)=>Number(accept(b.c))-Number(accept(a.c))||quality(a.c,b.c)||a.i-b.i);
    if(locked&&v.board.length===7&&hand.some(s=>accept(s.c))){
      const victim=slots(v.board).filter(s=>!accept(s.c)&&has('sell:'+s.i)).sort((a,b)=>quality(b.c,a.c)||a.i-b.i)[0];
      if(victim)return act('sell:'+victim.i,'满场：腾出异族位置给手里的同族随从');
    }
    for(const {i,c} of hand){
      const p='play:'+i,plays=legal.filter(a=>a===p||a.startsWith(p+':'));
      // Fill vacant slots before magnetizing; keep potential triples as actual cards.
      const place=plays.find(a=>!a.includes(':magnet:'));
      if(place)return act(place,'有空位就打出随从');
      if(plays.length&&(!locked||accept(c))&&(c.golden||owned(v,c)<2))return act(plays[0],'满场时吸附磁力随从');
    }
    const spell=legal.find(a=>a.startsWith('cast:')); // generated spells only, never bought
    if(spell)return act(spell,'使用手中已有的法术，取首个合法选项');
    if(v.board.length===7&&hand.length&&(!locked||accept(hand[0].c))){
      const sell=slots(v.board).filter(s=>has('sell:'+s.i)).sort((a,b)=>
        Number(!a.c.golden&&owned(v,a.c)>=2)-Number(!b.c.golden&&owned(v,b.c)>=2)||quality(b.c,a.c)||a.i-b.i)[0];
      if(sell&&(quality(hand[0].c,sell.c)<0||v.hand.length===10))return act('sell:'+sell.i,'优先保留对子，替换弱随从或腾出满手牌');
    }
    if(buy)return act('buy:'+buy.i,priorityReason);
    if(levelReason&&has('level'))return act('level',levelReason);
    if(offers.some(s=>triple(v,s.c)||priority(s.c))&&has('freeze-end'))return act('freeze-end',offers.some(s=>triple(v,s.c))?'买不起第三张，冻结保留':'冻结保留待买的优先随从');
    if(has('roll')&&v.hand.length<10&&(v.gold>=4||(v.freeRolls>0&&v.gold>=3)))return act('roll','无随从可买，刷新后保留买怪金币');
    return act('end','结束招募');
}
export const curveBuyer={
  name:'无脑升本买怪',order:v=>v.board.map((_,i)=>i),
  act(v,legal){const due=CURVE[v.tier-1];return recruitChoice(v,legal,{
    levelReason:due!==undefined&&v.turn>=due?'按 2/5/7/9 回合曲线升本':null,
    priorityReason:'买可负担的最高星随从，同星比攻血和'
  });}
};
