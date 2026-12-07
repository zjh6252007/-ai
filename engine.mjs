import {boarEnd} from './quilboar.mjs';
import {TRIBES,maxRepeat,mult,menagerie} from './neutral.mjs';
import {RULESET,HEROES,COST,applyPerk,rng,pick,shuffled} from './rules.mjs';
import {Stock,label,clearShop,fillShop,release,acquire,resolveChoice} from './stock.mjs';
import {battlecry,castRitual,isSpell,isUndead,price,visible} from './undead.mjs';
import {fight} from './combat.mjs';
import {effectActions,tavernContext} from './recruit-effects.mjs';
import {RecruitClock,ROUND_MS,GAP_MS} from './clock.mjs';
import {entered,bounty,spend,onPurchase,startPirates,endPirates} from './piracy.mjs';
import {hasType} from './pirate-cards.mjs';
export {fight};

export function legal(v) {
  if(v.discover?.length)return v.discover.map((_,i)=>'discover:'+i);
  const a=['end'];
  if(v.shop.some(Boolean)) a.push('freeze-end');
  if(v.tier<6 && v.gold>=v.cost) a.push('level');
  if(v.gold>=1) a.push('roll');
  if(v.hand.length<10)v.shop.forEach((u,i)=>{if(u && v.gold>=price(u))a.push('buy:'+i);});
  a.push(...effectActions(v));
  v.board.forEach((u,i)=>a.push('sell:'+i));
  return a;
}
export function observe(p,turn) {
  const copy=xs=>xs.map(u=>u?structuredClone(visible(u,p.undeadAtk)):null);
  return {turn,seat:p.seat,hero:p.hero,hp:p.hp,tier:p.tier,gold:p.gold,cost:p.cost,
    activeTribes:[...(p.activeTribes??TRIBES)],lastBattle:p.lastBattle??null,gemAtk:p.gemAtk??0,gemHp:p.gemHp??0,spellAtk:p.spellAtk??0,spellHp:p.spellHp??0,undeadAtk:p.undeadAtk??0,turnSpent:p.turnSpent??0,capBonus:p.capBonus??0,goldPlayed:p.goldPlayed??0,hand:copy(p.hand),board:copy(p.board),shop:copy(p.shop),discover:copy(p.discover)};
}
export function recruit(p,policy,turn,shopR,policyR,record,stock,check) {
  p.gold=Math.min(10,turn+2)+(p.capBonus??0)+Number(p.hero==='broker' && turn>=3);
  if(turn>1 && p.tier<6) p.cost=Math.max(0,p.cost-1);
  p.frozen=false;p.activeTribes=stock.active;
  for(const c of [...p.board,...p.hand,...p.shop].filter(Boolean))delete c.tempKeys;
  for(const c of p.board)if(c.tag==='scout')c.scoutTier=Math.min(6,(c.scoutTier??1)+1);
  startPirates(p,shopR);
  const log=record?{seat:p.seat,start:observe(p,turn),decisions:[]}:null;
  let done=false,finalizing=null;const clock=new RecruitClock();
  while(clock.next<ROUND_MS) {
    const v=observe(p,turn), allowed=legal(v);
    v.clock=clock.view();
    const choice=finalizing?{action:finalizing.end}:policy.act(v,allowed.slice(),policyR);
    let {action,reason=''}=choice;
    if(!allowed.includes(action))throw Error('Illegal action: '+action);
    const atMs=clock.slot(choice.delayMs??0);if(atMs===null)break;
    // Translate the planner's final formation into individual, metered moves before ending.
    if(action==='end'||action==='freeze-end'){
      if(!finalizing){const formView=observe(p,turn);formView.clock=clock.view();const order=policy.order(formView,policyR);
        if(order.length!==p.board.length||new Set(order).size!==order.length||!order.every(i=>Number.isInteger(i)&&i>=0&&i<p.board.length))throw Error('Invalid formation');
        finalizing={end:action,reason,desired:order.map(i=>p.board[i]),order};
      }
      const to=finalizing.desired.findIndex((u,i)=>p.board[i]!==u);
      if(to>=0){const from=p.board.indexOf(finalizing.desired[to]);p.board.splice(to,0,p.board.splice(from,1)[0]);action='move:'+from+':'+to;reason='调整一个随从的位置';}
      else if(action==='freeze-end'){action='freeze';finalizing.end='end';reason=finalizing.reason;}
      else reason=finalizing.reason;
    }
    const [op,ix,zone,idx]=action.split(':'), i=Number(ix), before=p.gold;
    let card=null; const events=[];
    if(op==='freeze')p.frozen=true;
    if(op==='end')done=true;
    const paid=op==='buy'?price(p.shop[i]):op==='level'?p.cost:op==='roll'?1:0;
    if(op==='level'){p.gold-=paid;p.tier++;p.cost=COST[p.tier]??null;spend(p,paid,shopR,e=>events.push(e));}
    if(op==='roll'){p.gold--;clearShop(p,stock);fillShop(p,stock,shopR);spend(p,1,shopR,e=>events.push(e));}
    if(op==='buy'){card=p.shop[i];p.gold-=paid;p.shop[i]=null;delete card.discount;delete card.shopPrice;delete card.extra;
      events.push(acquire(p,card,()=>entered(p.board,shopR)));onPurchase(p,paid);spend(p,paid,shopR,e=>events.push(e));
      const cx=tavernContext(p,shopR,stock,events,turn);
      for(const u of p.board.filter(c=>c.tag==='artisan'&&!c.missionDone)){u.progress=(u.progress??0)+1;if(u.progress>=5){u.missionDone=true;cx.enqueue('tier:4',mult(u));}}
      cx.next();}
    if(['cast','play','activate','discover'].includes(op))card=tavernContext(p,shopR,stock,events,turn).execute(action);
    if(op==='sell'){card=p.board.splice(i,1)[0];stock.put(card);p.gold+=card.tag==='turtle'&&p.lastBattle==='loss'?5*mult(card):1;
      if(card.tag==='scout'){const cx=tavernContext(p,shopR,stock,events,turn);cx.enqueue('tier:'+(card.scoutTier??1),mult(card));cx.next();}
      if(card.tag==='pursuer'){clearShop(p,stock);fillShop(p,stock,shopR);
        for(let k=0;k<(card.golden?4:2);k++)p.shop.push({...bounty(shopR),shopPrice:1,extra:true});}}
    if(p.gold<0 || p.board.length>7 || p.hand.length>10) throw Error('Invalid economy/board');
    if(check)check();
    if(record)log.decisions.push({atMs,action,reason,card:card?label(card):null,goldBefore:before,goldAfter:p.gold,events:events.filter(Boolean),
      ...(op==='roll'?{shopAfter:p.shop.map(x=>x.name)}:{})});
    if(done) break;
  }
  const automatic=[];
  // Pending mandatory choices are server-side settlement, not additional player operations.
  if(!done)while(p.discover.length){const c=tavernContext(p,shopR,stock,automatic,turn).execute('discover:'+Math.floor(shopR()*p.discover.length));
    automatic.push({type:'timeout-discover',card:c.name});}
  for(let pass=0,total=maxRepeat(p.board,'drakkari');pass<total;pass++){
  for(const u of p.board.filter(x=>x.tag==='musician')){const n=(3+(u.music??0))*mult(u);const group=menagerie(p.board,shopR);for(const x of group){x.atk+=n;x.hp+=n;}u.music=(u.music??0)+1;automatic.push({type:'music',source:u.name,amount:n,targets:group.map(c=>c.name)});}
  for(const u of p.board)if(u.tag==='growth' && p.board.some(t=>t!==u && hasType(t,u.tribe))){
    const n=u.golden?2:1;u.atk+=n;u.hp+=n;
  }
  boarEnd(tavernContext(p,shopR,stock,automatic,turn).ctx);
  endPirates(p,shopR,turn,e=>automatic.push(e),pass);}
  if(check)check();
  if(record) {log.clock={limitMs:ROUND_MS,minGapMs:GAP_MS,actions:clock.count,endedAtMs:done?clock.last:ROUND_MS,reason:done?'ended':'timeout'};
    log.automatic=automatic;log.end=observe(p,turn);}
  return log;
}

export function runGame(seed,policies,{record=true,auditStock=false,activeTribes}={}) {
  if(policies.length!==8) throw Error('Need eight seats');
  const master=rng(seed), stream=()=>rng(Math.floor(master()*4294967296));
  const draftR=stream(), pairR=stream(), combatR=stream(), tieR=stream();
  const sr=policies.map(stream), pr=policies.map(stream);
  const shopOrderR=stream(),stock=new Stock(activeTribes??shuffled(TRIBES,rng((seed^0x716fec31)>>>0)).slice(0,5));
  const ties=shuffled([0,1,2,3,4,5,6,7],tieR), draft=[];
  const ps=policies.map((policy,seat)=>{
    const offer=shuffled(HEROES,draftR).slice(0,2);
    const hero=policy.hero(offer.map(x=>({...x})),pr[seat]); if(!offer.some(h=>h.id===hero)) throw Error('Illegal hero');
    draft.push({seat,policy:policy.name,offer:offer.map(h=>h.id),hero});
    return {seat,hero,activeTribes:stock.active,hp:hero==='warden'?36:30,undeadAtk:0,board:[],hand:[],shop:[],discover:[],frozen:false,tier:1,cost:COST[1]};
  });
  const history=[], knocked=[]; let ghost=null, turn=0;
  const living=()=>ps.filter(p=>p.hp>0);
  while(living().length>1 && turn<60){
    turn++;
    const live=living(), before=new Map(live.map(p=>[p.seat,p.hp]));
    // Release all unfrozen offers before dealing any; every initial shop is reserved
    // before the first player acts. Seeded seat shuffling avoids fixed-seat priority.
    const order=shuffled(live,shopOrderR);
    for(const p of live)if(!p.frozen)clearShop(p,stock);
    for(const p of order)fillShop(p,stock,sr[p.seat]);
    const check=auditStock?()=>stock.verify(ps):null;
    if(check)check();
    const shops=order.map(p=>recruit(p,policies[p.seat],turn,sr[p.seat],pr[p.seat],record,stock,check));
    const queue=shuffled(live,pairR), battles=[];
    if(queue.length%2){if(!ghost)throw Error('Missing ghost');queue.push(ghost);}
    for(let i=0;i<queue.length;i+=2){
      const a=queue[i],b=queue[i+1], result=fight(a,b,combatR,record,{persist:[true,b!==ghost],stock});
      a.lastBattle=result.winner<0?'draw':result.winner===0?'win':'loss';
      if(b!==ghost)b.lastBattle=result.winner<0?'draw':result.winner===1?'win':'loss';
      const loser=[b,a][result.winner]; if(loser && loser!==ghost)loser.hp-=result.damage;
      if(record)battles.push({left:a.seat,right:b.seat,ghost:b===ghost,...result});
    }
    // Same-round ties: lowest health before combat places last, then seeded draft order.
    const fallen=live.filter(p=>p.hp<=0).sort((a,b)=>before.get(a.seat)-before.get(b.seat)||ties[a.seat]-ties[b.seat]);
    for(const p of fallen)knocked.push(p.seat);
    if(fallen.length)ghost=structuredClone(fallen.at(-1));
    for(const p of fallen)release(p,stock);
    if(check)check();
    if(record)history.push({turn,recruit:shops,battles,knocked:fallen.map(x=>x.seat),hp:ps.map(x=>Math.max(0,x.hp))});
  }
  const rest=living().sort((a,b)=>b.hp-a.hp||ties[b.seat]-ties[a.seat]);
  const rank=[...rest.map(x=>x.seat),...knocked.reverse()];
  return {ruleset:RULESET,seed,activeTribes:[...stock.active],draft,turns:turn,end:rest.length===1?'last-standing':'turn-limit',rank,...(record?{history}:{})};
}
