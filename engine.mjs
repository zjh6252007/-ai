import {makeIdentities,stateTimeline,recruitRows} from './minion-state.mjs';
import {draftHeroes,powerActions,usedPower,bought,endHero} from './hero-powers.mjs';
import {byHero,powerOf} from './hero-roster.mjs';
import {minion} from './pirate-cards.mjs';
import {endUnit,hasEnd} from './end-turn.mjs';
import {dragonMission} from './dragons.mjs';
import {BATTLECRIES} from './spell-cards.mjs';
import {mechStart} from './mechs.mjs';
import {TRIBES,maxRepeat,mult,spellBonus} from './neutral.mjs';
import {gameRuleset,COST,rng,shuffled,startingHealth,combatDamageCap} from './rules.mjs';
import {Stock,label,clearShop,fillShop,release,acquire,resolveChoice} from './stock.mjs';
import {battlecry,castRitual,isSpell,isUndead,price,visible} from './undead.mjs';
import {fight} from './combat.mjs';
import {effectActions,tavernContext} from './recruit-effects.mjs';
import {RecruitClock,ROUND_MS,GAP_MS} from './clock.mjs';
import {entered,bounty,onPurchase,startPirates,endPirates} from './piracy.mjs';
import {stonePurchase} from './elementals.mjs';
import {expireShopTurn,heroDamage,rollPayer,scheduleFodder} from './demons.mjs';
import {startSpells,loseHealth,sellUnit} from './spell-effects.mjs';
export {fight};

export function legal(v) {
  if(powerOf(v)==='afkay'&&v.turn<=2)return ['end'];
  if(v.discover?.length)return v.discover.map((_,i)=>'discover:'+i);
  const a=['end'];
  if(v.shop.some(Boolean)) a.push('freeze-end');
  if(v.tier<6 && v.gold>=v.cost) a.push('level');
  if(v.freeRolls>0||(rollPayer(v,v.turn)?v.hp>0:v.gold>=1)) a.push('roll');
  if(v.hand.length<10)v.shop.forEach((u,i)=>{if(u && (u.tag==='dig'?v.hp+(v.armor??0)>price(u):v.gold>=price(u)))a.push('buy:'+i);});
  a.push(...effectActions(v),...powerActions(v));
  v.board.forEach((u,i)=>a.push('sell:'+i));
  return a;
}
export function observe(p,turn) {
  const copy=xs=>xs.map(u=>u?structuredClone(visible(u,p.undeadAtk,p.damageTaken,p.beastBonus,p.astralSummons)):null);
  return {turn,seat:p.seat,hero:byHero.has(p.hero)?p.hero:null,hp:p.hp,tier:p.tier,gold:p.gold,cost:p.cost,
    freeRolls:p.freeRolls??0,armor:p.armor??0,power:powerOf(p),powerUsed:p.powerTurn===turn,heroBuys:p.heroBuys??0,nextGold:p.nextGold??0,paired:!!p.partner,beastBonus:p.beastBonus??0,
    damageTaken:p.damageTaken??0,shopBuffs:structuredClone(p.shopBuffs??{}),fodderQueue:[...(p.fodderQueue??[])],
    tavernCasts:p.tavernCasts??0,elementsPlayed:p.elementsPlayed??0,elementShopBuff:p.elementShopBuff??0,stonePowers:[...(p.stonePowers??[])],
    activeTribes:[...(p.activeTribes??TRIBES)],lastBattle:p.lastBattle??null,gemAtk:p.gemAtk??0,gemHp:p.gemHp??0,spellAtk:spellBonus(p,'spellAtk'),spellHp:spellBonus(p,'spellHp'),undeadAtk:p.undeadAtk??0,turnSpent:p.turnSpent??0,capBonus:p.capBonus??0,goldPlayed:p.goldPlayed??0,hand:copy(p.hand),board:copy(p.board),shop:copy(p.shop).map(c=>minion(c)&&powerOf(p)==='sindragosa'?{...c,shopPrice:Math.min(2,c.shopPrice??c.buyCost??3)}:c).map(c=>c&&p.cryDiscounts?.[0]&&BATTLECRIES.has(c.tag)?{...c,discount:(c.discount??0)+p.cryDiscounts[0]}:c),discover:copy(p.discover)};
}
export function recruit(p,policy,turn,shopR,policyR,record,stock,check,ids=record?makeIdentities():null) {
  p.gold=Math.min(10,turn+2)+(p.capBonus??0);
  startSpells(p,turn);
  if(turn>1 && p.tier<6) p.cost=Math.max(0,p.cost-1);
  p.frozen=false;p.activeTribes=stock.active;
  for(const c of [...p.board,...p.hand,...p.shop].filter(Boolean)){delete c.tempKeys;delete c.copiedRattles;}
  for(const c of p.board)if(c.tag==='scout')c.scoutTier=Math.min(6,(c.scoutTier??1)+1);
  startPirates(p,shopR);mechStart(p);
  const opening=[];
  if(powerOf(p)==='afkay'&&turn===3&&!p.afkReward){p.afkReward=true;const cx=tavernContext(p,shopR,stock,opening,turn);cx.enqueue('tier:3');cx.enqueue('tier:4');cx.next();}
  const log=record?{seat:p.seat,start:observe(p,turn),opening,decisions:[]}:null;
  const track=record?stateTimeline():null;
  if(record){log.minionStates=track.frames;track.save({stage:'start'},recruitRows(p,log.start,ids),true);}
  const skipped=powerOf(p)==='afkay'&&turn<=2;
  let done=skipped,finalizing=null;const clock=new RecruitClock();
  while(!skipped&&clock.next<ROUND_MS) {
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
    const paid=op==='buy'?price(v.shop[i]):op==='level'?p.cost:op==='roll'?1:0;
    const context=()=>tavernContext(p,shopR,stock,events,turn,ids?.inherit);
    if(op==='power')usedPower(p,zone,Number(idx),context(),stock,shopR,turn,events);
    if(op==='level'){p.gold-=paid;p.tier++;p.cost=COST[p.tier]??null;context().spendGold(paid);}
    if(op==='roll'){
      const free=p.freeRolls>0,payer=!free&&rollPayer(p,turn);
      if(free)p.freeRolls--;
      else if(payer){payer.rollsUsed=payer.rollTurn===turn?payer.rollsUsed+1:1;payer.rollTurn=turn;
        heroDamage(p,1,payer.name,e=>events.push(e));}
      else p.gold--;
      clearShop(p,stock);fillShop(p,stock,shopR,{refresh:true,log:e=>events.push(e)});
      if(!free&&!payer)context().spendGold(1);
    }
    if(op==='buy'){card=p.shop[i];if(BATTLECRIES.has(card.tag))p.cryDiscounts?.shift();const life=card.tag==='dig';if(life&&paid)heroDamage(p,paid,card.name,e=>events.push(e));else p.gold-=paid;p.shop[i]=null;delete card.discount;delete card.shopPrice;delete card.extra;
      bought(p,events);stonePurchase(p,card);
      events.push(acquire(p,card,()=>entered(p.board,shopR)));onPurchase(p,paid);
      const cx=context();cx.spendGold(life?0:paid);
      for(const u of p.board.filter(c=>c.tag==='artisan'&&!c.missionDone)){u.progress=(u.progress??0)+1;if(u.progress>=5){u.missionDone=true;cx.enqueue('tier:4',mult(u));}}
      cx.next();policy.onBought?.(v.shop[i]);}
    if(['cast','play','activate','discover'].includes(op))card=context().execute(action);
    if(op==='sell'){card=p.board[i];const cx=tavernContext(p,shopR,stock,events,turn);
      sellUnit(p,card,shopR,stock,cx.enqueue,e=>events.push(e));cx.next();}
    if(!['play','cast','discover','activate'].includes(op)&&p.board.some(c=>c.tag==='survivalDrake'&&!c.missionDone&&c.atk>=6)){const cx=context().ctx;for(const u of p.board)dragonMission(cx,u);}
    if(p.gold<0 || p.board.length>7 || p.hand.length>10) throw Error('Invalid economy/board');
    if(check)check();
    if(record)log.decisions.push({atMs,action,reason,card:card?label(card):null,goldBefore:before,goldAfter:p.gold,events:events.filter(Boolean),
      ...(op==='roll'?{shopAfter:p.shop.map(x=>x.name)}:{})});
    if(record)track.save({stage:'action',step:log.decisions.length,atMs},recruitRows(p,observe(p,turn),ids));
    if(done||p.hp<=0) break;
  }
  const automatic=[];
  // Pending mandatory choices are server-side settlement, not additional player operations.
  if(!done)while(p.hp>0&&p.discover.length){const c=tavernContext(p,shopR,stock,automatic,turn).execute('discover:'+Math.floor(shopR()*p.discover.length));
    automatic.push({type:'timeout-discover',card:c.name});}
  for(let pass=0,total=maxRepeat(p.board,'drakkari');pass<total&&!(p.hp<=0);pass++){
    const ctx=tavernContext(p,shopR,stock,automatic,turn).ctx;
    endHero(p,ctx);
    for(const u of p.board.slice())if(p.board.includes(u)&&hasEnd(u))endUnit(ctx,stock,u);
    for(const u of p.board)dragonMission(ctx,u);
    endPirates(p,shopR,turn,e=>automatic.push(e),pass,{surfers:false});
  }
  if(check)check();
  if(powerOf(p)==='sindragosa'&&p.hp>0)p.frozen=true;
  if(record) {log.clock={limitMs:ROUND_MS,minGapMs:GAP_MS,actions:clock.count,endedAtMs:skipped?0:done||p.hp<=0?clock.last:ROUND_MS,reason:skipped?'skipped':p.hp<=0?'eliminated':done?'ended':'timeout'};
    log.automatic=automatic;log.end=observe(p,turn);track.save({stage:'end'},recruitRows(p,log.end,ids),true);
    const route=policy.route?.(log.end);if(route)log.undeadRoute=route;}
  return log;
}

export function runGame(seed,policies,{record=true,auditStock=false,activeTribes,heroes=true,initialHealth=startingHealth()}={}) {
  if(typeof heroes!=='boolean')throw Error('heroes must be boolean');
  const ruleset=gameRuleset(heroes,initialHealth);
  if(policies.length!==8) throw Error('Need eight seats');
  // A stateful rule opponent must not share its tribe lock across seats or matches.
  policies=policies.map(p=>p.forSeat?.()??p);
  const master=rng(seed), stream=()=>rng(Math.floor(master()*4294967296));
  const draftR=stream();
  const pairR=stream(), combatR=stream(), tieR=stream();
  const sr=policies.map(stream), pr=policies.map(stream);
  const shopOrderR=stream(),stock=new Stock(activeTribes??shuffled(TRIBES,rng((seed^0x716fec31)>>>0)).slice(0,5));
  const ties=shuffled([0,1,2,3,4,5,6,7],tieR);
  const seats=heroes?draftHeroes(policies,draftR,pr).map(s=>({...s,initialHealth})):policies.map((p,seat)=>({seat,policy:p.name,initialHealth,initialArmor:0}));
  const ps=seats.map(({seat,hero,initialArmor})=>{
    return {seat,...(heroes?{hero}:{heroes:false}),armor:initialArmor,activeTribes:stock.active,hp:initialHealth,undeadAtk:0,board:[],hand:[],shop:[],discover:[],frozen:false,tier:1,cost:COST[1]};
  });
  const seatIds=record?ps.map(()=>makeIdentities()):[];
  const history=[], knocked=[]; let ghost=null, turn=0;
  const living=()=>ps.filter(p=>p.hp>0);
  while(living().length>1 && turn<60){
    turn++;
    const live=living();
    // Release all unfrozen offers before dealing any; every initial shop is reserved
    // before the first player acts. Seeded seat shuffling avoids fixed-seat priority.
    const order=shuffled(live,shopOrderR);
    for(const p of live){expireShopTurn(p);if(!p.frozen)clearShop(p,stock);}
    for(const p of order)fillShop(p,stock,sr[p.seat],{refresh:!p.frozen});
    const check=auditStock?()=>stock.verify(ps):null;
    if(check)check();
    const shops=order.map(p=>recruit(p,policies[p.seat],turn,sr[p.seat],pr[p.seat],record,stock,check,seatIds[p.seat]));
    const before=new Map(live.map(p=>[p.seat,p.hp]));
    const survivors=living(),queue=survivors.length>1?shuffled(survivors,pairR):[], battles=[];
    const damageCap=combatDamageCap(turn,survivors.length); // all simultaneous pairings share one cap
    if(queue.length%2){ghost??=structuredClone(live.find(p=>p.hp<=0));queue.push(ghost);}
    for(let i=0;i<queue.length;i+=2){
      const a=queue[i],b=queue[i+1], result=fight(a,b,combatR,record,{persist:[true,b!==ghost],stock});
      a.lastBattle=result.winner<0?'draw':result.winner===0?'win':'loss';
      if(b!==ghost)b.lastBattle=result.winner<0?'draw':result.winner===1?'win':'loss';
      const rawDamage=result.damage,damage=damageCap===null?rawDamage:Math.min(rawDamage,damageCap);
      const loser=[b,a][result.winner]; if(loser && loser!==ghost){loseHealth(loser,damage);loser.damageTaken=(loser.damageTaken??0)+damage;}
      if(record)battles.push({left:a.seat,right:b.seat,ghost:b===ghost,...result,rawDamage,damageCap,damage});
    }
    // Same-round ties: lowest health before combat places last, then seeded seat order.
    const fallen=live.filter(p=>p.hp<=0).sort((a,b)=>before.get(a.seat)-before.get(b.seat)||ties[a.seat]-ties[b.seat]);
    for(const p of fallen)knocked.push(p.seat);
    if(fallen.length)ghost=structuredClone(fallen.at(-1));
    for(const p of fallen)release(p,stock);
    if(check)check();
    if(record)history.push({turn,recruit:shops,battles,knocked:fallen.map(x=>x.seat),hp:ps.map(x=>Math.max(0,x.hp)),armor:ps.map(x=>x.armor??0)});
  }
  const rest=living().sort((a,b)=>b.hp-a.hp||ties[b.seat]-ties[a.seat]);
  const rank=[...rest.map(x=>x.seat),...knocked.reverse()];
  return {ruleset,seed,activeTribes:[...stock.active],seats,turns:turn,end:rest.length<=1?'last-standing':'turn-limit',rank,...(record?{history}:{})};
}
