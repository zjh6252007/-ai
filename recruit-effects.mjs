import {isBoar,giveGems,gemsOn,boarCry,improve,spellOnWitch,gained} from './quilboar.mjs';
import {kw,FORT,GEM,maxRepeat,deathRepeat,grant,types,spellBuff} from './neutral.mjs';
import {applyPerk,shuffled,pick} from './rules.mjs';
import {acquire,merge,resolveChoice,plain,tavernSpells} from './stock.mjs';
import {RITUAL,TOMBS,SKELETON,isSpell,isUndead,battlecry} from './undead.mjs';
import {died,deathrattle,rebornOf,summoned,multi} from './triggers.mjs';
import {pirate,isChest,minion} from './pirate-cards.mjs';
import {entered,playedPirate,onSpell,castPirateSpell,discovered,spend} from './piracy.mjs';
export function effectActions(v){
  const out=[];
  v.hand.forEach((u,i)=>{
    if(isChest(u))return;
    if(isSpell(u)){
      if(['fort','gem'].includes(u.tag)){for(const zone of ['board','shop'])v[zone].forEach((x,j)=>{if(minion(x))out.push(['cast',i,zone,j].join(':'));});}
      else if(u.id!==RITUAL.id)out.push('cast:'+i);
      else for(const zone of ['board','shop'])v[zone].forEach((x,j)=>{if(isUndead(x))out.push(['cast',i,zone,j].join(':'));});
    }else if(v.board.length<7){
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
      const targets=['maw','robber'].includes(u.tag)?v.board.flatMap((x,j)=>isUndead(x)?[j]:[]):[];
      if(targets.length)for(const j of targets)out.push('play:'+i+':board:'+j);
      else out.push('play:'+i);
    }
  });
  v.board.forEach((u,i)=>{
    if(u.usedTurn!==v.turn&&u.tag==='banditboar')for(let j=0;j<v.hand.length;j++)out.push('activate:'+i+':hand:'+j);
    if(u.usedTurn!==v.turn && u.tag==='guard')for(const zone of ['board','shop'])v[zone].forEach((x,j)=>{if(minion(x)&&!(zone==='board'&&i===j))out.push(['activate',i,zone,j].join(':'));});
    if(u.usedTurn!==v.turn && u.tag==='thief' && v.gold>=2&&v.hand.length<10&&v.shop.some(minion))out.push('activate:'+i);
    if(u.tag==='banker' && v.turn!==u.usedTurn && v.gold>=1)out.push('activate:'+i);
    if(u.usedTurn===v.turn || !['skulker','scaretaker'].includes(u.tag))return;
    if(u.tag==='scaretaker' && v.gold<1)return;
    for(const zone of (u.tag==='skulker'?['board']:['board','shop']))
      v[zone].forEach((x,j)=>{if(isUndead(x)&&!(zone==='board'&&j===i))out.push(['activate',i,zone,j].join(':'));});
  });return out;
}
export function tavernContext(p,r,stock,events,turn){
  const add=()=>entered(p.board,r),log=e=>events.push(e);
  const ctx={p,r,combat:false,live:()=>p.board,log:(type,u,extra={})=>events.push({type,source:u.name,...extra}),
    aura(n,u,type){p.undeadAtk=(p.undeadAtk??0)+n;this.log(type,u,{amount:n,total:p.undeadAtk});},
    buff(u,a,h){u.atk+=a;u.hp+=h;},set(u,k,v){u[k]=v;},
    give(c,u,why){const fit=p.hand.length<10;if(fit){p.hand.push(c);add();}this.log(why,u,{card:c.name,fit});}};
  ctx.six=()=>p.hand.length<10?stock.draw(c=>c.tier===6,r):null;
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
    target.rituals=(target.rituals??0)+1;ctx.log('ritual-cast',source,{target:target.name,zone,stacks:target.rituals});
    afterTarget(target);
  }
  function afterTarget(target){
    if(target.tag==='ossifier' && (target.ossTurn!==turn || target.ossUses<3)){
      target.ossUses=target.ossTurn===turn?target.ossUses+1:1;target.ossTurn=turn;
      for(let k=0;k<multi(target);k++)spawn({...SKELETON,stockCopies:0},target,p.board.includes(target)?p.board.indexOf(target)+1:p.board.length,'ossify');
    }
  }
  function afterSpell(){
    onSpell(p);
    for(const x of p.board)if(x.tag==='weaver')ctx.aura(3*multi(x),x,'weaver');
  }
  function enqueue(kind,n=1){(p.choices??=[]).push(...Array(n).fill(kind));}
  function next(){
    while(!p.discover.length && p.choices?.length){
      const kind=p.choices.shift();
      if(p.hand.length>=10){events.push({type:'reward-burned',kind});continue;}
      const tier=kind==='triple'?Math.min(6,p.tier+1):kind.startsWith('tier:')?Number(kind.split(':')[1]):p.tier;
      if(kind==='spell')p.discover=shuffled(tavernSpells(tier),r).slice(0,3).map(c=>({...c}));
      else if(kind==='reef'){const owned=new Set(p.board.flatMap(types));p.discover=stock.discover(tier,r,c=>c.tier<=tier&&types(c).some(t=>!owned.has(t)));}
      else p.discover=stock.discover(tier,r,['maw','tombs'].includes(kind)?c=>isUndead(c)&&c.tier<=tier:null);
      p.choiceKind=kind;
      events.push({type:kind==='triple'?'offer':['maw','tombs'].includes(kind)?'undead-offer':'neutral-offer',kind,tier,options:p.discover.map(c=>c.name)});
    }
  }
  return {ctx,destroy,spawn,ritual,next,enqueue,execute(action){
    const [op,s,zone,j,j2]=action.split(':'),i=+s, target=['board','shop'].includes(zone)?p[zone][+j]:null;let card;
    if(op==='play'){
      [card]=p.hand.splice(i,1);const u=applyPerk(card,p.hero);
      delete u.doomTurn;p.board.push(u);summoned(ctx,u,false);
      if(card.golden)p.goldPlayed=(p.goldPlayed??0)+1;
      if(u.tag==='foodie'){if(j==='power')improve(ctx,u,multi(u),multi(u));else giveGems(ctx,u,4*multi(u));}
      if(u.tag==='botanist'){const key=j==='health'?'spellHp':'spellAtk';p[key]=(p[key]??0)+2*multi(u);ctx.log('botanist',u,{choice:j,total:p[key]});}
      const reps=maxRepeat(p.board,'brann');
      const lockedTargets=[target,...(j2!==undefined?[p.board[+j2]]:[])].filter(Boolean);
      for(let k=0;k<reps;k++){
      const hlen=p.hand.length;battlecry(p,card,events);for(let k=hlen;k<p.hand.length;k++)add();
      playedPirate(p,u,lockedTargets,r,log);boarCry(ctx,u,target);
      if(u.tag==='maw' && target&&p.board.includes(target)){destroy(target,'maw');enqueue('maw',multi(u));}
      if(u.tag==='robber'&&p.board.includes(target)){const copy=plain(target);destroy(target,'robber');for(let n=0;n<multi(u);n++)ctx.give({...copy},u,'robber-copy');}
      if(u.tag==='grounds'||u.tag==='herder'){const fort=u.tag==='grounds';for(let n=0;n<(fort?2:1)*multi(u);n++)ctx.give({...fort?FORT:GEM},u,'neutral-gain');}
      if(u.tag==='ra')for(let n=0;n<multi(u);n++){const c=ctx.six();if(c)ctx.give(c,u,'ra-six');}
      if(u.tag==='reef'||u.tag==='performer')enqueue(u.tag==='reef'?'reef':'spell',multi(u));
      }
      if(card.golden)enqueue('triple');
      if(card.doomTurn===turn)p.afterDiscoverDeath=u;
    }
    if(op==='cast'){
      [card]=p.hand.splice(i,1);
      if(card.tag==='ticket'){enqueue('tier:'+card.tier);}
      else if(['gem','fort'].includes(card.tag)){const repeats=zone==='board'?maxRepeat(p.board,'balinda'):1;
        for(let k=0;k<repeats;k++){if(card.tag==='gem'){gemsOn(ctx,card,[target],1,{key:card.gemKey});}
          else {spellBuff(p,target,0,3);const fresh=!kw(target,'taunt')&&!target.tempKeys?.includes('taunt');target.taunt=true;if(fresh)gained(ctx,target,['taunt']);spellOnWitch(ctx,target);afterSpell();}afterTarget(target);ctx.log('target-spell',card,{target:target.name,copy:k+1});}}
      else if(card.id===TOMBS.id){enqueue('tombs');afterSpell();}
      else if(card.id===RITUAL.id){for(let k=0;k<(zone==='board'?maxRepeat(p.board,'balinda'):1);k++){ritual(target,zone,card);afterSpell();}}
      else castPirateSpell(p,card,r,stock,afterSpell,log,c=>{const e=acquire(p,c,add);if(e)events.push(e);});
    }
    if(op==='activate'){
      card=p.board[i];card.usedTurn=turn;
      if(card.tag==='banditboar'){const discarded=p.hand.splice(+j,1)[0];stock.put(discarded);ctx.log('discard',card,{target:discarded.name});giveGems(ctx,card,3*multi(card));}
      if(card.tag==='guard'){const keys=grant(target,2*multi(card),r,true);gained(ctx,target,keys);ctx.log('temporary-keywords',card,{target:target.name,keys});}
      if(card.tag==='thief'){p.gold-=2;spend(p,2,r,log);
        for(let n=0;n<multi(card)&&p.hand.length<10;n++){const xs=p.shop.filter(minion);if(!xs.length)break;
        const atk=c=>c.atk+(isUndead(c)?p.undeadAtk??0:0),top=Math.max(...xs.map(atk)),c=pick(xs.filter(x=>atk(x)===top),r);
        p.shop[p.shop.indexOf(c)]=null;delete c.discount;delete c.shopPrice;const e=acquire(p,c,add);if(e)events.push(e);ctx.log('steal',card,{target:c.name});}}
      if(card.tag==='banker'){p.gold--;spend(p,1,r,log);for(const c of p.shop.filter(Boolean))c.discount=(c.discount??0)+multi(card);}
      if(card.tag==='skulker'){destroy(target,'skulker');const gain=2*multi(card);p.gold+=gain;ctx.log('skulker-gold',card,{amount:gain});}
      if(card.tag==='scaretaker'){p.gold--;spend(p,1,r,log);for(let k=0;k<multi(card)*(zone==='board'?maxRepeat(p.board,'balinda'):1);k++){ritual(target,zone,card);afterSpell();}}
    }
    if(op==='discover'){
      if(p.choiceKind==='tombs')p.discover[i].doomTurn=turn;
      const result=resolveChoice(p,i,stock,add);card=result.selected;if(result.triple)events.push(result.triple);discovered(p);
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
    return card;
  }};
}
