import {dragonCry,afterBattlecry,dragonMission} from './dragons.mjs';
import {isDragon} from './dragon-cards.mjs';
import {endUnit,hasEnd} from './end-turn.mjs';
import {isBoar,giveGems,gemsOn,boarCry,improve,spellOnWitch,gained} from './quilboar.mjs';
import {kw,FORT,GEM,maxRepeat,deathRepeat,grant,types,spellBuff,spellBonus} from './neutral.mjs';
import {HEROES,powerOf} from './hero-roster.mjs';
import {shuffled,pick} from './rules.mjs';
import {acquire,merge,resolveChoice,plain,tavernSpells,sevens} from './stock.mjs';
import {RITUAL,TOMBS,SKELETON,isSpell,isUndead,battlecry,visible} from './undead.mjs';
import {died,deathrattle,rebornOf,summoned,multi} from './triggers.mjs';
import {pirate,isChest,minion} from './pirate-cards.mjs';
import {entered,playedPirate,onSpell,castPirateSpell,discovered,spend} from './piracy.mjs';
import {isDemon} from './demon-cards.mjs';
import {castOptions,resolveSpell,receive} from './spell-effects.mjs';
import {isMech,canMagnet,power as mechPower} from './mech-cards.mjs';
import {magnetize,mechPlayed} from './mechs.mjs';
import {spell,BATTLECRIES} from './spell-cards.mjs';
import {isElemental} from './elemental-cards.mjs';
import {elementCry,elementPlayed,elementSpend} from './elementals.mjs';
import {coilerSpawnFrom,hasRattle} from './triggers.mjs';
import {beastCry,beastAura,scarabChoice} from './beasts.mjs';
import {isBeast} from './beast-cards.mjs';
import {demonCry,demonPlayed,onTavernCast,afterTavernCast,consume,feedWaiting,heroDamage,improveShop,enchantShopCard} from './demons.mjs';
export function effectActions(v){
  const out=[];
  v.hand.forEach((u,i)=>{
    if(isChest(u)||u.unlockTurn>v.turn)return;
    if(u.magnetic)v.board.forEach((x,j)=>{if(canMagnet(u,x))out.push('play:'+i+':magnet:'+j);});
    if(isSpell(u)){
      for(const parts of castOptions(u,v))out.push(['cast',i,...parts].join(':'));
    }else if(v.board.length<7){
      if(u.tag==='scarab'){
        const choices=[];for(const zone of ['board','shop'])v[zone].forEach((x,j)=>{
          if(isBeast(x))for(const key of ['reborn','wind'])choices.push(['play',i,zone,j,key].join(':'));
        });
        out.push(...(choices.length?choices:['play:'+i]));return;
      }
      if(u.tag==='foodie'){out.push('play:'+i+':mode:power','play:'+i+':mode:gems');return;}
      if(u.tag==='adventurer'){const opt=v.board.flatMap((x,j)=>isBoar(x)?['play:'+i+':board:'+j]:[]);out.push(...(opt.length?opt:['play:'+i]));return;}
      if(u.tag==='botanist'){out.push('play:'+i+':mode:attack','play:'+i+':mode:health');return;}
      if(u.tag==='sanders'){
        const a=v.board.flatMap((x,j)=>x.tier<=6&&!x.golden?[j]:[]);
        if(u.golden&&a.length>1){for(let k=0;k<a.length;k++)for(const b of a.slice(k+1))out.push(['play',i,'board',a[k],b].join(':'));}
        else if(a.length)for(const j of a)out.push('play:'+i+':board:'+j);else out.push('play:'+i);return;
      }
      if(u.tag==='ballad'){
        const a=[];for(const zone of ['board','shop'])v[zone].forEach((x,j)=>{if(pirate(x))a.push(['play',i,zone,j].join(':'));});
        out.push(...(a.length?a:['play:'+i]));return;
      }
      const targets=u.tag==='reverb'?v.board.flatMap((x,j)=>isDragon(x)?[j]:[]):u.tag==='scrapmech'?v.board.flatMap((x,j)=>isMech(x)?[j]:[]):['maw','robber'].includes(u.tag)?v.board.flatMap((x,j)=>isUndead(x)?[j]:[]):[];
      if(targets.length)for(const j of targets)out.push('play:'+i+':board:'+j);
      else out.push('play:'+i);
    }
  });
  v.board.forEach((u,i)=>{
    if(u.usedTurn!==v.turn&&u.tag==='scalelord'&&v.gold>=2)out.push('activate:'+i);
    if(u.usedTurn!==v.turn&&u.tag==='engineer'&&v.gold>=1)v.board.forEach((c,j)=>{if(i!==j&&hasEnd(c))out.push('activate:'+i+':board:'+j);});
    if(u.tag==='chameleon'&&u.usedTurn!==v.turn&&v.gold>=2)out.push('activate:'+i);
    if(u.tag==='stoneAge'&&u.usedTurn!==v.turn)out.push('activate:'+i);
    if(u.usedTurn!==v.turn&&u.tag==='banditboar')for(let j=0;j<v.hand.length;j++)if(!(v.hand[j].unlockTurn>v.turn))out.push('activate:'+i+':hand:'+j);
    if(u.usedTurn!==v.turn && u.tag==='guard')for(const zone of ['board','shop'])v[zone].forEach((x,j)=>{if(minion(x)&&!(zone==='board'&&i===j))out.push(['activate',i,zone,j].join(':'));});
    if(u.usedTurn!==v.turn && u.tag==='thief' && v.gold>=2&&v.hand.length<10&&v.shop.some(minion))out.push('activate:'+i);
    if(u.tag==='banker' && v.turn!==u.usedTurn && v.gold>=1)out.push('activate:'+i);
    if(u.usedTurn===v.turn || !['skulker','scaretaker'].includes(u.tag))return;
    if(u.tag==='scaretaker' && v.gold<1)return;
    for(const zone of (u.tag==='skulker'?['board']:['board','shop']))
      v[zone].forEach((x,j)=>{if(isUndead(x)&&!(zone==='board'&&j===i))out.push(['activate',i,zone,j].join(':'));});
  });return out;
}
export function tavernContext(p,r,stock,events,turn,onPlay){
  const add=()=>entered(p.board,r),log=e=>events.push(e);
  const ctx={p,r,combat:false,live:()=>p.board,log:(type,u,extra={})=>events.push({type,source:u.name,...extra}),
    aura(n,u,type){p.undeadAtk=(p.undeadAtk??0)+n;this.log(type,u,{amount:n,total:p.undeadAtk});},
    buff(u,a,h){u.atk+=a;u.hp+=h;},set(u,k,v){u[k]=v;},
    give(c,u,why){if(c.requiresTribe&&!stock.active.includes(c.requiresTribe))return;const fit=p.hand.length<10;
      if(fit){
        if(c.kind==='token'&&isDragon(c)){const e=acquire(p,c,add);if(e)events.push(e);}
        else {p.hand.push(c);add();}
      }
      this.log(why,u,{card:c.name,fit});}};
  ctx.partnerContext=()=>tavernContext(p.partner,r,stock,events,turn).ctx;
  ctx.six=()=>p.hand.length<10?stock.draw(c=>c.tier===6,r):null;
  ctx.randomRattle=()=>coilerSpawnFrom(stock.cards,r);
  ctx.randomMagnet=()=>p.hand.length<10?stock.draw(c=>c.tier<=p.tier&&c.magnetic&&isMech(c),r):null;
  ctx.randomElement=()=>p.hand.length<10?stock.draw(c=>c.tier<=p.tier&&isElemental(c),r):null;
  function spawn(c,source,at,why){
    if(p.board.length===7){ctx.log('no-space',source,{reason:why});summoned(ctx,c,true);return false;}
    p.board.splice(at,0,c);ctx.log(why,source,{card:c.name});summoned(ctx,c,false);return true;
  }
  function destroy(u,reason){
    const at=p.board.indexOf(u);if(at<0)return;
    p.board.splice(at,1);stock.put(u);ctx.log('recruit-death',u,{reason});died(ctx,u);
    let ix=at;const add=(c,why)=>{if(spawn({...c,stockCopies:0},u,ix,why))ix++;};
    for(let k=deathRepeat(p.board);k>0;k--)deathrattle(ctx,u,add);if(u.reborn||u.tempKeys?.includes('reborn'))add(rebornOf(u),'reborn');
  }
  function ritual(target,zone,source){
    onTavernCast(ctx);onTarget(target);
    target.rituals=(target.rituals??0)+1;ctx.log('ritual-cast',source,{target:target.name,zone,stacks:target.rituals});
    afterTarget(target);
  }
  function onTarget(target){
    if(target.tag==='moonbeast'&&p.board.includes(target))beastAura(ctx,2*multi(target));
    if(target.tag==='distractor'&&p.board.includes(target))improveShop(p,'all',multi(target),multi(target));
  }
  function afterTarget(target){
    if(p.board.includes(target))for(let n=mechPower(target,'sanctifier');n>0;n--)castCard(spell.sanctuary);
    if(target.tag==='ossifier' && (target.ossTurn!==turn || target.ossUses<3)){
      target.ossUses=target.ossTurn===turn?target.ossUses+1:1;target.ossTurn=turn;
      for(let k=0;k<multi(target);k++)spawn({...SKELETON,stockCopies:0},target,p.board.includes(target)?p.board.indexOf(target)+1:p.board.length,'ossify');
    }
  }
  function afterSpell(){
    onSpell(p);
    afterTavernCast(ctx,stock);
    for(const x of p.board)if(x.tag==='weaver')ctx.aura(3*multi(x),x,'weaver');
  }
  function enqueue(kind,n=1){(p.choices??=[]).push(...Array(n).fill(kind));}
  function next(){
    while(!p.discover.length && !(p.hp<=0)){
      if(p.afterDemonDiscover&&p.choices?.[0]!=='demon'){
        demonPlayed(p,p.afterDemonDiscover,log);delete p.afterDemonDiscover;
      }
      if(!p.choices?.length||p.hp<=0)break;
      const pending=p.choices.shift(),kind=pending.kind??pending;
      if(p.hand.length>=10&&!['heroPower','scrapMagnet','chameleon'].includes(kind)){events.push({type:'reward-burned',kind});continue;}
      const tier=kind==='triple'?Math.min(6,p.tier+1):kind.startsWith('tier:')?Number(kind.split(':')[1]):p.tier;
      if(kind==='chameleon'){
        if(!p.board.includes(pending.source))continue;
        p.discover=stock.discover(tier,r,c=>c.tier<=tier&&hasRattle(c));
        if(!p.discover.length)continue;
        p.chameleonSource=pending.source;
      }else if(kind==='scrapMagnet'){
        const host=p.scrapTargets.shift();
        if(!p.board.includes(host))continue;
        p.discover=stock.discover(tier,r,c=>isMech(c)&&c.tier<=tier);
        if(!p.discover.length)continue;
        p.scrapHost=host;
      }else if(kind==='heroPower'){
        if(p.heroes===false)continue;
        p.discover=shuffled(HEROES.filter(h=>h.id!==powerOf(p)),r).slice(0,3).map(h=>({id:h.id,kind:'power',name:h.power,stockCopies:0}));
      }else if(kind==='spell')p.discover=shuffled(tavernSpells(tier,stock.active,!!p.partner,p.heroes),r).slice(0,3).map(c=>({...c}));
      else if(kind==='ascend')p.discover=shuffled(sevens(stock.active),r).slice(0,3).map(c=>({...c,stockCopies:0}));
      else if(kind==='majority'){
        const counts=new Map();for(const t of p.board.flatMap(types))counts.set(t,(counts.get(t)??0)+1);
        const max=Math.max(...counts.values()),ts=[...counts.keys()].filter(t=>counts.get(t)===max);
        const type=ts.length?pick(ts,r):null;p.discover=stock.discover(tier,r,c=>c.tier<=tier&&(!type||types(c).includes(type)));
      }else if(['bundle','headhunt','corpseOrder'].includes(kind))p.discover=stock.discover(tier,r,c=>c.tier<=tier&&(kind==='bundle'||(kind==='headhunt'?BATTLECRIES.has(c.tag):hasRattle(c))));
      else if(kind==='demon')p.discover=stock.discover(tier,r,c=>isDemon(c)&&c.tier<=tier);
      else if(kind==='reef'){const owned=new Set(p.board.flatMap(types));p.discover=stock.discover(tier,r,c=>c.tier<=tier&&types(c).some(t=>!owned.has(t)));}
      else p.discover=stock.discover(tier,r,['maw','tombs'].includes(kind)?c=>isUndead(c)&&c.tier<=tier:null);
      p.choiceKind=kind;
      events.push({type:kind==='triple'?'offer':['maw','tombs'].includes(kind)?'undead-offer':'neutral-offer',kind,tier,options:p.discover.map(c=>c.name)});
    }
  }
  function randomCast(preferred){
    // Exclude self-recursion. A randomly cast spell resolves without entering the hand.
    const candidates=tavernSpells(p.tier,stock.active,!!p.partner,p.heroes).filter(c=>c.tag!=='growthSpell')
      .map(c=>({c,options:castOptions(c,p)})).filter(x=>x.options.length);
    if(!candidates.length)return;
    const {c,options}=pick(candidates,r),matches=options.filter(([z,i])=>['board','shop'].includes(z)&&p[z][i]===preferred);
    const [zone,j]=pick(matches.length?matches:options,r);log({type:'random-cast',card:c.name});castCard(c,zone,j);
  }
  function castCard(card,zone,j){
    const target=['board','shop'].includes(zone)?p[zone][+j]:null;
    if(card.tag==='ticket'){enqueue('tier:'+card.tier);}
    else if(card.tag==='staff'){onTavernCast(ctx);improveShop(p,'all',2+spellBonus(p,'spellAtk'),2+spellBonus(p,'spellHp'));afterSpell();}
    else if(card.tag==='madness'){
      for(let k=0;k<maxRepeat(p.board,'balinda');k++){
        onTavernCast(ctx);onTarget(target);
        for(let j=0;j<2;j++)consume(ctx,stock,target,{keywords:true});
        afterTarget(target);afterSpell();
      }
    }
    else if(['gem','fort'].includes(card.tag)){const repeats=zone==='board'?maxRepeat(p.board,'balinda'):1;
      for(let k=0;k<repeats;k++){if(card.tag!=='gem')onTavernCast(ctx);onTarget(target);
        if(card.tag==='gem'){gemsOn(ctx,card,[target],1,{key:card.gemKey});}
        else {spellBuff(p,target,0,3);const fresh=!kw(target,'taunt')&&!target.tempKeys?.includes('taunt');target.taunt=true;if(fresh)gained(ctx,target,['taunt']);spellOnWitch(ctx,target);afterSpell();}afterTarget(target);ctx.log('target-spell',card,{target:target.name,copy:k+1});}}
    else if(card.id===TOMBS.id){onTavernCast(ctx);enqueue('tombs');afterSpell();}
    else if(card.id===RITUAL.id){for(let k=0;k<(zone==='board'?maxRepeat(p.board,'balinda'):1);k++){ritual(target,zone,card);afterSpell();}}
    else if(card.bounty||card.tag==='touch')castPirateSpell(p,card,r,stock,afterSpell,log,c=>{const e=acquire(p,c,add);if(e)events.push(e);},()=>onTavernCast(ctx));
    else {
      const copies=zone==='board'?maxRepeat(p.board,'balinda'):1;
      for(let k=0;k<copies;k++){
        if(target&&!p[zone].includes(target))break;
        if(card.tavern!==false)onTavernCast(ctx);
        if(target)onTarget(target);
        resolveSpell(card,target,zone,j,{ctx,stock,enqueue,turn,log,randomCast});
        if(target){spellOnWitch(ctx,target);afterTarget(target);}
        if(card.tavern!==false)afterSpell();
      }
    }
  }
  function spendGold(n){
    if(!n)return;
    spend(p,n,r,log,ctx);elementSpend(ctx,n,card=>castCard(card));
    // A keyword gained while paying (e.g. Brute) may finish Cookfire's mission.
    // Resolve the generated wildcard before the next buy/roll decision.
    for(const u of p.hand.filter(c=>c.tag==='surprise')){
      if(p.hand.includes(u)){const e=merge(p,u.name,add);if(e)events.push(e);}
    }
  }
  return {ctx,destroy,spawn,ritual,next,enqueue,spendGold,execute(action){
    const [op,s,zone,j,j2]=action.split(':'),i=+s, target=['board','shop'].includes(zone)?p[zone][+j]:null;let card;
    if(op==='play'&&zone==='magnet'){
      [card]=p.hand.splice(i,1);magnetize(ctx,p.board[+j],{...card});
      if(card.golden){p.goldPlayed=(p.goldPlayed??0)+1;enqueue('triple');}
    }else if(op==='play'){
      [card]=p.hand.splice(i,1);const u={...card};onPlay?.(card,u);
      delete u.doomTurn;delete u.unlockTurn;p.board.push(u);summoned(ctx,u,false);mechPlayed(ctx,u);
      if(card.golden)p.goldPlayed=(p.goldPlayed??0)+1;
      if(u.tag==='foodie'){if(j==='power')improve(ctx,u,multi(u),multi(u));else giveGems(ctx,u,4*multi(u));}
      if(u.tag==='botanist'){const key=j==='health'?'spellHp':'spellAtk';p[key]=(p[key]??0)+2*multi(u);ctx.log('botanist',u,{choice:j,total:p[key]});}
      if(u.tag==='scarab'&&target)scarabChoice(ctx,u,target,j2);
      const reps=maxRepeat(p.board,'brann');
      const lockedTargets=[target,...(j2!==undefined?[p.board[+j2]]:[])].filter(Boolean);
      for(let k=0;k<reps;k++){
      dragonCry(ctx,u,target,castCard);
      beastCry(ctx,u,(c,why)=>spawn(c,u,p.board.indexOf(u)+1,why));
      if(u.tag==='scrapmech'&&target)for(let n=multi(u);n>0;n--){(p.scrapTargets??=[]).push(target);enqueue('scrapMagnet');}
      if(u.tag==='rescueBot')for(let n=multi(u);n>0;n--)ctx.give({...spell.repair},u,'mech-spell');
      const hlen=p.hand.length;battlecry(p,card,events);for(let k=hlen;k<p.hand.length;k++)add();
      playedPirate(p,u,lockedTargets,r,log);boarCry(ctx,u,target);demonCry(p,u,enqueue);elementCry(ctx,u);
      if(u.tag==='maw' && target&&p.board.includes(target)){destroy(target,'maw');enqueue('maw',multi(u));}
      if(u.tag==='robber'&&p.board.includes(target)){const copy=plain(target);destroy(target,'robber');for(let n=0;n<multi(u);n++)ctx.give({...copy},u,'robber-copy');}
      if(u.tag==='grounds'||u.tag==='herder'){const fort=u.tag==='grounds';for(let n=0;n<(fort?2:1)*multi(u);n++)ctx.give({...fort?FORT:GEM},u,'neutral-gain');}
      if(u.tag==='ra')for(let n=0;n<multi(u);n++){const c=ctx.six();if(c)ctx.give(c,u,'ra-six');}
      if(u.tag==='reef'||u.tag==='performer')enqueue(u.tag==='reef'?'reef':'spell',multi(u));
      afterBattlecry(ctx,u);
      }
      if(isDragon(u))for(const c of p.board)if(c.tag==='scalelord')delete c.usedTurn;
      elementPlayed(ctx,u);
      if(u.tag==='percussionist')p.afterDemonDiscover=u;
      else demonPlayed(p,u,log);
      if(isDemon(u))feedWaiting(p,r,stock,log);
      if(card.golden)enqueue('triple');
      if(card.doomTurn===turn)p.afterDiscoverDeath=u;
    }
    if(op==='cast'){[card]=p.hand.splice(i,1);castCard(card,zone,j);}
    if(op==='activate'){
      card=p.board[i];card.usedTurn=turn;
      if(card.tag==='engineer'){p.gold--;spendGold(1);for(let k=0;k<multi(card);k++)endUnit(ctx,stock,target);}
      if(card.tag==='scalelord'){p.gold-=2;spendGold(2);for(let k=0;k<multi(card);k++)castCard(spell.dragonstorm);}
      if(card.tag==='chameleon'){
        p.gold-=2;spendGold(2);
        for(let n=multi(card);n>0;n--)(p.choices??=[]).push({kind:'chameleon',source:card});
      }
      if(card.tag==='stoneAge')(p.stonePowers??=[]).push(card.golden?3:2);
      if(card.tag==='banditboar'){const discarded=p.hand.splice(+j,1)[0];stock.put(discarded);if(discarded.tag==='corruptCoin')p.capBonus=(p.capBonus??0)+2;ctx.log('discard',card,{target:discarded.name});giveGems(ctx,card,3*multi(card));}
      if(card.tag==='guard'){const keys=grant(target,2*multi(card),r,true);gained(ctx,target,keys);ctx.log('temporary-keywords',card,{target:target.name,keys});}
      if(card.tag==='thief'){p.gold-=2;spendGold(2);
        for(let n=0;n<multi(card)&&p.hand.length<10;n++){const xs=p.shop.filter(minion);if(!xs.length)break;
        const atk=c=>visible(c,p.undeadAtk,p.damageTaken,p.beastBonus,p.astralSummons).atk,top=Math.max(...xs.map(atk)),c=pick(xs.filter(x=>atk(x)===top),r);
        p.shop[p.shop.indexOf(c)]=null;delete c.discount;delete c.shopPrice;const e=acquire(p,c,add);if(e)events.push(e);ctx.log('steal',card,{target:c.name});}}
      if(card.tag==='banker'){p.gold--;spendGold(1);for(const c of p.shop.filter(Boolean))c.discount=(c.discount??0)+multi(card);}
      if(card.tag==='skulker'){destroy(target,'skulker');const gain=2*multi(card);p.gold+=gain;ctx.log('skulker-gold',card,{amount:gain});}
      if(card.tag==='scaretaker'){p.gold--;spendGold(1);for(let k=0;k<multi(card)*(zone==='board'?maxRepeat(p.board,'balinda'):1);k++){ritual(target,zone,card);afterSpell();}}
    }
    if(op==='discover'){
      if(p.choiceKind==='tombs')p.discover[i].doomTurn=turn;
      if(p.choiceKind==='heroPower'){
        card=p.discover[i];p.power=card.id;p.heroBuys=0;delete p.powerTurn;p.discover=[];
      }else if(p.choiceKind==='galakrond'){
        card=p.discover[i];for(const c of p.discover)if(c!==card)stock.put(c);
        stock.put(p.shop[p.replaceSlot]);p.shop[p.replaceSlot]=enchantShopCard(p,card);
        p.discover=[];delete p.replaceSlot;
      }else if(p.choiceKind==='chameleon'){
        card=p.discover[i];const host=p.chameleonSource;delete p.chameleonSource;
        (host.copiedRattles??=[]).push({tag:card.tag,golden:!!card.golden});
        if(p.hand.length<10){const result=resolveChoice(p,i,stock,add);if(result.triple)events.push(result.triple);}
        else {for(const c of p.discover)stock.put(c);p.discover=[];}
        ctx.log('chameleon-copy',host,{card:card.name});
      }else if(p.choiceKind==='scrapMagnet'){
        card=p.discover[i];const host=p.scrapHost;
        for(const x of p.discover)if(x!==card)stock.put(x);
        p.discover=[];delete p.scrapHost;
        if(p.board.includes(host))magnetize(ctx,host,card);else stock.put(card);
      }else{
        if(p.choiceKind==='chrono')p.discover[i].unlockTurn=turn+1;
        if(p.choiceKind==='bundle'){
          const selected=p.discover[i];for(const other of p.discover.filter(c=>c!==selected))receive(p.partner,other,r,stock,log);
          p.discover=[selected];card=resolveChoice(p,0,stock,add).selected;
        }else{const result=resolveChoice(p,i,stock,add);card=result.selected;if(result.triple)events.push(result.triple);}
      }
      discovered(p);
      if(p.choiceKind==='demon')heroDamage(p,card.tier,'奇瑰打击乐手',log);
      delete p.choiceKind;
    }
    for(const name of new Set([...p.board,...p.hand].filter(c=>!isSpell(c)).map(c=>c.name))){
      let e;while((e=merge(p,name,add)))events.push(e);
    }
    next();
    if(!p.discover.length && p.afterDiscoverDeath){
      const u=p.afterDiscoverDeath;delete p.afterDiscoverDeath;destroy(u,'tombs');
      for(const name of new Set(p.board.map(c=>c.name))){let e;while((e=merge(p,name,add)))events.push(e);}
    }
    for(const u of p.board)dragonMission(ctx,u);
    return card;
  }};
}
