import {powerOf} from './hero-roster.mjs';
import {dragonStarts,dragonStart,dragonMission,dragonReward,retention} from './dragons.mjs';
import {onTavernCast,afterTavernCast} from './demons.mjs';
import {spellBonus} from './neutral.mjs';
import {GOLEM,boarRally,warlords,gained} from './quilboar.mjs';
import {NEUTRALS,types,grant,kw,KEYS,menagerie,mult,reward,lobby,deathRepeat} from './neutral.mjs';
import {CARDS,pick} from './rules.mjs';
import {isUndead,visible} from './undead.mjs';
import {died,deathrattle,rebornOf,summoned,hasRattle,coilerSpawnFrom} from './triggers.mjs';
import {merge,plain,baseOf,tavernSpells} from './stock.mjs';
import {entered,bounty,parrotDamage,gild,onSpell} from './piracy.mjs';
import {isDemon} from './demon-cards.mjs';
import {minion} from './pirate-cards.mjs';
import {isMech,sources,summonedMech} from './mech-cards.mjs';
import {shieldLost,mechAttacked,prototypeKeywords} from './mechs.mjs';
import {isBeast} from './beast-cards.mjs';
import {hummingbirdStart,beastRally,lotiDamage} from './beasts.mjs';
import {isElemental} from './elemental-cards.mjs';
import {publicCard,stateTimeline} from './minion-state.mjs';
// Direct fight() is a pure probe; runGame opts in to persistent effects for real seats only.
export function fight(left,right,r,record=false,{persist=[false,false],stock=null}={}){
  const players=[left,right].map((p,t)=>persist[t]?p:structuredClone(p)),hits=[],events=[];
  for(const p of players){p.hand??=[];p.keySeq??=0;p.undeadAtk??=0;}
  let id=0;const tempAtEntry=record?new WeakMap():null,origin=new WeakMap(),killer=new WeakMap();const deadSeen=new Set(),mechs=[[],[]];
  const make=(c,base=null)=>{const u={...c,uid:id++,shield:c.shield??(c.tag==='shield'||!!c.divine)};
    if(c.modules){u.modules=structuredClone(c.modules);if(base)u.modules.forEach((s,i)=>origin.set(s,base.modules[i]));}
    if(tempAtEntry&&c.tempKeys?.length)tempAtEntry.set(u,[...c.tempKeys]);
    u.taunt=!!kw(c,'taunt');for(const k of c.tempKeys??[])u[k]=true;delete u.tempKeys;if(base)origin.set(u,base);return u;};
  const sides=players.map(p=>p.board.map(u=>make({...visible(u,0,p.damageTaken,p.beastBonus,p.astralSummons),appliedBeastAura:p.beastBonus??0},u)));
  const live=t=>sides[t].filter(u=>u.hp>0);
  const attack=(u,t)=>u.atk+(isUndead(u)?players[t].undeadAtk:0);
  const combatState=(u,t)=>publicCard({...u,atk:attack(u,t),tempKeys:tempAtEntry?.get(u)?.filter(k=>!!u[k])});
  const track=record?stateTimeline():null;
  const capture=(stage,force=false)=>{if(track)track.save({stage,hit:hits.length,event:events.length},
    sides.flatMap((_,team)=>live(team).map((u,slot)=>({instance:u.uid,zone:team?'right':'left',slot,...combatState(u,team)}))),force);};
  capture('start',true);
  const log=(type,team,u,extra={})=>{if(record)events.push({hit:hits.length,type,team,source:u.name,sourceId:u.uid,...extra});};
  const ctxt=players.map((p,team)=>({p,r,combat:true,live:()=>live(team),log:(type,u,more)=>log(type,team,u,more),
    aura(n,u,why){p.undeadAtk+=n;log(why,team,u,{amount:n,total:p.undeadAtk});},
    set(u,key,v){u[key]=v;const base=origin.get(u);if(base)base[key]=v;},
    buff(u,a,h,permanent){
      const keep=retention(live(team),u),m=keep||1,base=origin.get(u);
      u.atk+=a*m;u.hp+=h*m;if(base&&(permanent||keep)){base.atk+=a*m;base.hp+=h*m;}
      dragonMission(this,u);
    },
    keepKeys(u,keys){const base=origin.get(u);if(base&&retention(live(team),u))for(const k of keys)base[k==='shield'?'divine':k]=true;},
    mechDead:mechs[team],
    randomRattle(){const pool=stock?.cards??CARDS.filter(c=>lobby(c,p.activeTribes,!!p.partner));return coilerSpawnFrom(pool,r);},
    randomBeast(){
      if(p.hand.length>=10)return null;
      const fits=c=>isBeast(c)&&c.tier<=p.tier;
      if(stock&&persist[team])return stock.draw(fits,r);
      const pool=CARDS.filter(c=>fits(c)&&lobby(c,p.activeTribes,!!p.partner));
      return pool.length?{...pick(pool,r),stockCopies:0}:null;
    },
    randomMagnet(){
      if(p.hand.length>=10)return null;
      const eligible=c=>isMech(c)&&c.magnetic&&c.tier<=p.tier;
      if(stock&&persist[team])return stock.draw(eligible,r);
      const pool=CARDS.filter(c=>eligible(c)&&lobby(c,p.activeTribes,!!p.partner));
      return pool.length?{...pick(pool,r),stockCopies:0}:null;
    },
    randomElement(){
      if(p.hand.length>=10)return null;
      const eligible=c=>isElemental(c)&&c.tier<=Math.min(6,p.tier);
      if(stock&&persist[team])return stock.draw(eligible,r);
      const pool=CARDS.filter(c=>eligible(c)&&lobby(c,p.activeTribes,!!p.partner));
      return pool.length?{...pick(pool,r),stockCopies:0}:null;
    },
    six(){if(p.hand.length>=10)return null;if(stock&&persist[team])return stock.draw(c=>c.tier===6,r);
      const a=CARDS.filter(c=>c.tier===6&&lobby(c,p.activeTribes));return a.length?{...pick(a,r),stockCopies:0}:null;},
    killSource(u){const src=killer.get(u);if(!src||src.hp<=0)return;const o=sides[0].includes(src)?0:1;src.hp=0;killer.set(src,u);log('leeroy-kill',team,u,{target:src.name});settle([{team:o,u:src}]);},
    randomUndead(){if(p.hand.length>=10)return null;
      if(stock && persist[team])return stock.draw(c=>isUndead(c)&&c.tier<=p.tier,r);
      const a=CARDS.filter(c=>isUndead(c)&&c.tier<=Math.min(p.tier,6)&&lobby(c,p.activeTribes,!!p.partner));return a.length?{...pick(a,r),stockCopies:0}:null;},
    give(c,u,why){if(c.requiresTribe&&p.activeTribes&&!p.activeTribes.includes(c.requiresTribe))return;
      const fit=p.hand.length<10;if(fit){p.hand.push(c);entered(live(team),r);}log(why,team,u,{card:c.name,fit});}
  }));
  const cursor=[null,null];
  function spawn(d,card,why){
    const team=d.team,ctx=ctxt[team],p=players[team];
    if(live(team).length>=7){
      const at=events.length;log('no-space',team,d.u,{reason:why});
      const paid=summoned(ctx,card,true);if(record&&paid)events[at].undeadPayoff=true;
      return;
    }
    const u=make(why==='salvaged-copy'?card:visible(card,0,p.damageTaken,p.beastBonus,p.astralSummons));
    if(isBeast(u)){
      if(why==='salvaged-copy'){
        const delta=(p.beastBonus??0)-(u.appliedBeastAura??0);u.atk+=delta;u.hp+=delta;
      }
      u.appliedBeastAura=p.beastBonus??0;
    }
    if(why==='reborn')u.wounds=(baseOf(card)?.hp??1)*mult(card)-1;
    sides[team].splice(sides[team].indexOf(d.last)+1,0,u);d.last=u;
    log(why,team,d.u,{id:u.uid,name:u.name,atk:attack(u,team),hp:u.hp,rituals:u.rituals??0,reborn:!!u.reborn,...(record?{minion:combatState(u,team)}:{})});
    summoned(ctx,u,false);return u;
  }
  const usedPrototypes=new WeakSet();
  function prototypes(team){
    for(const u of live(team))for(const src of sources(u,'prototype')){
      if(live(team).length>=7)return;
      if(usedPrototypes.has(src))continue;
      usedPrototypes.add(src);
      const child=spawn({team,u,last:u},summonedMech('astral',!!src.golden),'prototype-summon');
      prototypeKeywords(ctxt[team],u,child);
    }
  }
  const lostShields=[];
  function flushShields(){while(lostShields.length){const [team,u]=lostShields.shift();shieldLost(ctxt[team],u);}}
  function settle(dead){
    flushShields();
    dead=dead.filter(d=>!deadSeen.has(d.u));for(const d of dead){d.last=d.u;deadSeen.add(d.u);if(types(d.u).includes('机械')&&baseOf(d.u)){const c=plain(d.u);if(d.u.golden){c.golden=true;c.atk*=2;c.hp*=2;}mechs[d.team].push(c);}}
    const repeats=dead.map(d=>deathRepeat(live(d.team)));
    for(const d of dead)died(ctxt[d.team],d.u);
    for(const [i,d] of dead.entries())for(let k=0;k<repeats[i];k++)deathrattle(ctxt[d.team],d.u,(c,why)=>spawn(d,c,why));
    for(const d of dead)if(d.u.reborn)spawn(d,rebornOf(d.u),'reborn');
    if(dead.length){prototypes(0);prototypes(1);}
  }
  let t=live(0).length===live(1).length?Number(r()>=.5):Number(live(1).length>live(0).length);
  const hurt=(u,n,from,attacked=false,venom=false)=>{if(n<=0)return 0;if(u.shield){u.shield=false;lostShields.push([sides[0].includes(u)?0:1,u]);return 0;}
    const amt=attacked&&u.resilient?Math.ceil(n/2):n;u.hp-=amt;u.wounds=(u.wounds??0)+amt;if(venom){u.hp=0;from.venom=false;}if(u.hp<=0)killer.set(u,from);return amt;};
  for(const team of [t,1-t]){
    const p=players[team],foes=live(1-team);for(const c of live(team))dragonMission(ctxt[team],c);
    for(const effect of p.combatSpells??[]){const first=live(team)[0];
      if(effect==='upperHand'&&foes.length)pick(foes,r).hp=1;
      if(effect==='nozdormu'&&first)ctxt[team].buff(first,attack(first,team),0,false);
      if(effect==='share'&&first&&foes.length){
        // Rows are centred. With a shorter friendly row the closest enemy need not be enemy #0.
        const offset=(foes.length-live(team).length)/2,dist=foes.map((_,i)=>Math.abs(i-offset));
        const nearest=pick(foes.filter((_,i)=>dist[i]===Math.min(...dist)),r);
        ctxt[team].buff(first,attack(nearest,1-team),nearest.hp,false);
      }
      log('combat-spell',team,{name:effect});
    }
    delete p.combatSpells;
  }
  let exchanges=0;
  // Hero attacks use the regular attack pipeline, but do not advance the normal attack cursor.
  for(const team of [t,1-t])if(powerOf(players[team])==='illidan'){
    const row=live(team);if(!row.length)continue;
    const wings=[row[0],row.at(-1)];
    for(const u of wings)ctxt[team].buff(u,2,1,false);
    for(const u of wings)if(u.hp>0&&live(1-team).length){
      log('wingmen',team,u);swing(team,u);
    }
  }
  prototypes(t);prototypes(1-t);
  const triggers=[...sides[t].map(u=>[t,u]),...sides[1-t].map(u=>[1-t,u])].filter(([,u])=>['salvager','mantid','bomb','hummingbird'].includes(u.tag)||dragonStarts.has(u.tag));
  for(const [team,u] of triggers){
    if(u.hp<=0)continue;
    if(dragonStarts.has(u.tag)){
      const ctx=ctxt[team],p=ctx.p;
      dragonStart(ctx,u,()=>{
        onTavernCast(ctx);
        const board=ctx.live(),bonus={spellAtk:p.spellAtk,spellHp:p.spellHp,board};
        const a=1+spellBonus(bonus,'spellAtk'),h=1+spellBonus(bonus,'spellHp');
        for(const c of board)ctx.buff(c,a,h,false);
        onSpell(p,ctx);afterTavernCast(ctx,persist[team]?stock:null);
        for(const w of ctx.live())if(w.tag==='weaver')ctx.aura(3*mult(w),w,'weaver');
        ctx.log('combat-cast',u,{spell:'ring',atk:a,hp:h});
      });continue;
    }
    if(u.tag==='hummingbird'){hummingbirdStart(ctxt[team],u);continue;}
    if(u.tag==='mantid'){const n=menagerie(live(team),r).length*mult(u);u.atk+=5*n;u.hp+=5*n;const keys=grant(u,n,r);gained(ctxt[team],u,keys);log('mantid-start',team,u,{amount:5*n,keys});continue;}
    if(u.tag==='bomb'){for(let n=0;n<mult(u)&&u.hp>0;n++){const dead=[];
      for(const other of [team,1-team])for(const x of live(other))if(x!==u){hurt(x,3,u);if(x.hp<=0)dead.push({team:other,u:x});}
      log('bomb-start',team,u,{amount:3});settle(dead);}continue;}
    const row=live(team),at=row.indexOf(u),targets=[row[at-1],...(u.golden?[row[at+1]]:[])].filter(x=>x && x.tag!=='salvager');
    u.saved=targets.map(x=>({...x}));for(const v of targets){log('salvager-destroy',team,u,{target:v.name});v.hp=0;killer.set(v,u);}
    settle(targets.map(v=>({team,u:v})));
  }
  function strike(t,a,b,adj=[]){
    capture('before-hit');
    const def=ctxt[1-t];mechAttacked(def,b);
    if(b.tag==='sleepy')for(let i=0;i<mult(b);i++)def.give({...pick(tavernSpells(def.p.tier,def.p.activeTribes,!!def.p.partner,def.p.heroes),r)},b,'demon-spell-gain');
    if(b.tag==='impemperor'&&!b.missionDone){
      def.set(b,'progress',(b.progress??0)+1);
      if(b.progress>=5){
        def.set(b,'missionDone',true);
        const pool=CARDS.filter(c=>isDemon(c)&&c.tier<=def.p.tier&&lobby(c,def.p.activeTribes));
        for(let i=0;i<mult(b)&&pool.length;i++){
          const c={...pick(pool,r),stockCopies:0};gild(c);def.give(c,b,'golden-demon');
        }
      }
    }
    const o=1-t,targets=live(o),A=attack(a,t),B=attack(b,o),av=a.venom,bv=b.venom;
    const hpBefore=b.hp,dealt=hurt(a,B,b,false,bv),received=hurt(b,A,a,true,av);
    if(a.tag==='wildfire'&&b.hp<=0&&received>hpBefore){
      const j=targets.indexOf(b),neighbors=[targets[j-1],targets[j+1]].filter(Boolean);
      const splash=a.golden?neighbors:neighbors.length?[pick(neighbors,r)]:[];
      for(const x of splash){hurt(x,received-hpBefore,a);log('wildfire',t,a,{target:x.name,amount:received-hpBefore});}
    }
    for(const c of adj){hurt(c,A,a,false,!!a.venom);log('cleave',t,a,{target:c.name,amount:A});}
    lotiDamage(ctxt[t],a,received);lotiDamage(ctxt[o],b,dealt);
    parrotDamage(ctxt[t],a,received);parrotDamage(ctxt[o],b,dealt);
    if(record)hits.push({side:t,from:sides[t].indexOf(a),to:sides[o].indexOf(b),attackerId:a.uid,targetId:b.uid,attacker:a.name,target:b.name,attackerHp:a.hp,targetHp:b.hp});
    const deaths=[];if(a.hp<=0)deaths.push({team:t,u:a});for(const u of targets.filter(x=>x.hp<=0))deaths.push({team:o,u});settle(deaths);capture('after-hit');
  }
  capture('start-effects');
  let second=null,passes=0;
  while(live(0).length && live(1).length && exchanges<1024){
    const row=sides[t],o=1-t,targets=live(o),canAttack=u=>u.hp>0&&attack(u,t)>0;
    if(!row.some(canAttack)){if(++passes>=2)break;second=null;t=o;continue;}
    let i=(row.indexOf(cursor[t])+1)%row.length;while(!canAttack(row[i]))i=(i+1)%row.length;
    const a=second??row[i];i=row.indexOf(a);const again=!!second;second=null;
    const open=targets.filter(c=>!c.stealth);if(!open.length){if(++passes>=2)break;t=o;continue;}passes=0;
    swing(t,a);cursor[t]=a;if(!again&&a.wind&&a.hp>0)second=a;else t=o;
  }
  function swing(t,a){
    const o=1-t,targets=live(o),open=targets.filter(c=>!c.stealth),row=sides[t];
    if(!open.length||a.hp<=0||attack(a,t)<=0)return;
    exchanges++;const taunts=open.filter(x=>x.taunt),b=pick(taunts.length?taunts:open,r);a.stealth=false;
    if(a.tag==='shot'){if(b.shield)lostShields.push([o,b]);for(const k of KEYS)b[k]=false;flushShields();log('strip-keywords',t,a,{target:b.name});}
    if(a.tag==='comeback'){const n=attack(b,o)*mult(a);ctxt[t].buff(a,n,0,false);log('steal-attack',t,a,{amount:n});}
    if(a.tag==='ra')for(let k=0;k<mult(a);k++){const c=ctxt[t].six();if(c)ctxt[t].give(c,a,'ra-six');}
    if(a.tag==='bandit')for(let k=0;k<(a.golden?2:1);k++)ctxt[t].give(bounty(r),a,'rally-bounty');
    beastRally(ctxt[t],a,n=>{
      const target=live(t).find(x=>x!==a&&hasRattle(x));if(!target)return;
      const d={team:t,u:target,last:target},repeats=n*deathRepeat(live(t));
      log('macaw-rally',t,a,{target:target.name,repeats});
      for(let k=0;k<repeats;k++)deathrattle(ctxt[t],target,(c,why)=>spawn(d,c,why));
    });
    if(a.tag==='azureWhelp')players[t].spellHp=(players[t].spellHp??0)+mult(a);
    if(a.tag==='timeMount')dragonReward(ctxt[t],a);
    if(a.tag==='obsidian'){
      const j=targets.indexOf(b),adjacent=[targets[j-1],targets[j+1]].filter(Boolean);
      const splash=a.golden?adjacent:adjacent.length?[pick(adjacent,r)]:[],amount=attack(a,t),hit=[b,...splash];
      for(const x of hit){hurt(x,amount,a);log('obsidian-rally',t,a,{target:x.name,amount});}
      settle(hit.filter(x=>x.hp<=0).map(u=>({team:o,u})));
    }
    boarRally(ctxt[t],a);warlords(ctxt[t],a);
    if(a.tag==='prison'){
      const token={...GOLEM,atk:attack(a,t)*mult(a),hp:a.hp*mult(a)};
      if(live(t).length===7){const at=events.length;log('no-space',t,a,{reason:'prison-golem'});if(summoned(ctxt[t],token,true)&&record)events[at].undeadPayoff=true;}
      else{const g=make(token);row.splice(row.indexOf(a)+1,0,g);summoned(ctxt[t],g,false);log('prison-golem',t,a,{name:g.name,atk:g.atk,hp:g.hp,target:b.name});strike(t,g,b);}
    }
    const j=targets.indexOf(b),adj=a.tag==='cleave'?[targets[j-1],targets[j+1]].filter(Boolean):[];
    if(b.hp>0&&a.hp>0)strike(t,a,b,adj);
  }
  for(const team of [0,1])for(const u of live(team))if(u.tag==='traveler'&&!u.missionDone){const ctx=ctxt[team];ctx.set(u,'missionDone',true);for(let i=0;i<mult(u);i++)ctx.give(reward(Math.min(6,ctx.p.tier+1)),u,'survival-ticket');}
  // Avenge awards may complete a triple; combine only when back in the tavern.
  players.forEach((p,t)=>{if(persist[t])for(const c of [...p.hand])if(minion(c))merge(p,c.name,()=>entered(p.board,r));});
  const winner=!!live(0).length===!!live(1).length?-1:live(0).length?0:1;
  const damage=winner<0?0:players[winner].tier+live(winner).reduce((s,u)=>s+u.tier,0);
  capture('end',true);
  return {winner,damage,...(exchanges===1024&&winner===-1?{stop:'combat-limit'}:{}),...(record?{hits,events,minionStates:track.frames}:{})};
}

