import {GOLEM,boarRally,warlords,gained} from './quilboar.mjs';
import {NEUTRALS,types,grant,kw,KEYS,menagerie,mult,reward,lobby,deathRepeat} from './neutral.mjs';
import {CARDS,pick} from './rules.mjs';
import {isUndead,UNDEAD} from './undead.mjs';
import {died,deathrattle,rebornOf,summoned} from './triggers.mjs';
import {merge,plain,baseOf} from './stock.mjs';
import {entered,bounty,parrotDamage} from './piracy.mjs';
import {minion} from './pirate-cards.mjs';
// Direct fight() is a pure probe; runGame opts in to persistent effects for real seats only.
export function fight(left,right,r,record=false,{persist=[false,false],stock=null}={}){
  const players=[left,right].map((p,t)=>persist[t]?p:structuredClone(p)),hits=[],events=[];
  for(const p of players){p.hand??=[];p.keySeq??=0;p.undeadAtk??=0;}
  let id=0;const origin=new WeakMap(),killer=new WeakMap();const deadSeen=new Set(),mechs=[[],[]];
  const make=(c,base=null)=>{const u={...c,uid:id++,shield:c.shield??(c.tag==='shield'||!!c.divine)};
    u.taunt=!!kw(c,'taunt');for(const k of c.tempKeys??[])u[k]=true;delete u.tempKeys;if(base)origin.set(u,base);return u;};
  const sides=players.map(p=>p.board.map(u=>make(u,u)));
  const live=t=>sides[t].filter(u=>u.hp>0);
  const attack=(u,t)=>u.atk+(isUndead(u)?players[t].undeadAtk:0);
  const log=(type,team,u,extra={})=>{if(record)events.push({hit:hits.length,type,team,source:u.name,sourceId:u.uid,...extra});};
  const ctxt=players.map((p,team)=>({p,r,combat:true,live:()=>live(team),log:(type,u,more)=>log(type,team,u,more),
    aura(n,u,why){p.undeadAtk+=n;log(why,team,u,{amount:n,total:p.undeadAtk});},
    set(u,key,v){u[key]=v;const base=origin.get(u);if(base)base[key]=v;},
    buff(u,a,h,permanent){u.atk+=a;u.hp+=h;const base=origin.get(u);if(permanent && base){base.atk+=a;base.hp+=h;}},
    mechDead:mechs[team],
    six(){if(p.hand.length>=10)return null;if(stock&&persist[team])return stock.draw(c=>c.tier===6,r);
      const a=CARDS.filter(c=>c.tier===6&&lobby(c,p.activeTribes));return a.length?{...pick(a,r),stockCopies:0}:null;},
    killSource(u){const src=killer.get(u);if(!src||src.hp<=0)return;const o=sides[0].includes(src)?0:1;src.hp=0;killer.set(src,u);log('leeroy-kill',team,u,{target:src.name});settle([{team:o,u:src}]);},
    randomUndead(){if(p.hand.length>=10)return null;
      if(stock && persist[team])return stock.draw(c=>isUndead(c)&&c.tier<=p.tier,r);
      const a=UNDEAD.filter(c=>c.tier<=Math.min(p.tier,6)&&lobby(c,p.activeTribes));return a.length?{...pick(a,r),stockCopies:0}:null;},
    give(c,u,why){const fit=p.hand.length<10;if(fit){p.hand.push(c);entered(live(team),r);}log(why,team,u,{card:c.name,fit});}
  }));
  const cursor=[null,null];
  function settle(dead){
    dead=dead.filter(d=>!deadSeen.has(d.u));for(const d of dead){d.last=d.u;deadSeen.add(d.u);if(types(d.u).includes('机械')&&baseOf(d.u)){const c=plain(d.u);if(d.u.golden){c.golden=true;c.atk*=2;c.hp*=2;}mechs[d.team].push(c);}}
    const repeats=dead.map(d=>deathRepeat(live(d.team)));
    function spawn(d,card,why){
      const team=d.team,ctx=ctxt[team];
      if(live(team).length>=7){log('no-space',team,d.u,{reason:why});summoned(ctx,card,true);return;}
      const u=make(card);sides[team].splice(sides[team].indexOf(d.last)+1,0,u);d.last=u;
      log(why,team,d.u,{id:u.uid,name:u.name,atk:attack(u,team),hp:u.hp,rituals:u.rituals??0,reborn:!!u.reborn});summoned(ctx,u,false);
    }
    for(const d of dead)died(ctxt[d.team],d.u);
    for(const [i,d] of dead.entries())for(let k=0;k<repeats[i];k++)deathrattle(ctxt[d.team],d.u,(c,why)=>spawn(d,c,why));
    for(const d of dead)if(d.u.reborn)spawn(d,rebornOf(d.u),'reborn');
  }
  let t=live(0).length===live(1).length?Number(r()>=.5):Number(live(1).length>live(0).length);
  const hurt=(u,n,from,attacked=false,venom=false)=>{if(n<=0)return 0;if(u.shield){u.shield=false;return 0;}
    const amt=attacked&&u.resilient?Math.ceil(n/2):n;u.hp-=amt;if(venom){u.hp=0;from.venom=false;}if(u.hp<=0)killer.set(u,from);return amt;};
  const triggers=[...sides[t].map(u=>[t,u]),...sides[1-t].map(u=>[1-t,u])].filter(([,u])=>['salvager','mantid','bomb'].includes(u.tag));
  for(const [team,u] of triggers){
    if(u.hp<=0)continue;
    if(u.tag==='mantid'){const n=menagerie(live(team),r).length*mult(u);u.atk+=5*n;u.hp+=5*n;const keys=grant(u,n,r);gained(ctxt[team],u,keys);log('mantid-start',team,u,{amount:5*n,keys});continue;}
    if(u.tag==='bomb'){for(let n=0;n<mult(u)&&u.hp>0;n++){const dead=[];
      for(const other of [team,1-team])for(const x of live(other))if(x!==u){hurt(x,3,u);if(x.hp<=0)dead.push({team:other,u:x});}
      log('bomb-start',team,u,{amount:3});settle(dead);}continue;}
    const row=live(team),at=row.indexOf(u),targets=[row[at-1],...(u.golden?[row[at+1]]:[])].filter(x=>x && x.tag!=='salvager');
    u.saved=targets.map(x=>({...x}));for(const v of targets){log('salvager-destroy',team,u,{target:v.name});v.hp=0;killer.set(v,u);}
    settle(targets.map(v=>({team,u:v})));
  }
  let exchanges=0;
  function strike(t,a,b,adj=[]){
    const o=1-t,targets=live(o),A=attack(a,t),B=attack(b,o),av=a.venom,bv=b.venom;
    const dealt=hurt(a,B,b,false,bv),received=hurt(b,A,a,true,av);
    for(const c of adj){hurt(c,A,a,false,!!a.venom);log('cleave',t,a,{target:c.name,amount:A});}
    parrotDamage(ctxt[t],a,received);parrotDamage(ctxt[o],b,dealt);
    if(record)hits.push({side:t,from:sides[t].indexOf(a),to:sides[o].indexOf(b),attackerId:a.uid,targetId:b.uid,attacker:a.name,target:b.name,attackerHp:a.hp,targetHp:b.hp});
    const deaths=[];if(a.hp<=0)deaths.push({team:t,u:a});for(const u of targets.filter(x=>x.hp<=0))deaths.push({team:o,u});settle(deaths);
  }
  let second=null,passes=0;
  while(live(0).length && live(1).length && exchanges<1024){
    const row=sides[t],o=1-t,targets=live(o);let i=(row.indexOf(cursor[t])+1)%row.length;while(row[i].hp<=0)i=(i+1)%row.length;
    const a=second??row[i];i=row.indexOf(a);const again=!!second;second=null;
    const open=targets.filter(c=>!c.stealth);if(!open.length){if(++passes>=2)break;t=o;continue;}passes=0;
    exchanges++;const taunts=open.filter(x=>x.taunt),b=pick(taunts.length?taunts:open,r);a.stealth=false;
    if(a.tag==='shot'){for(const k of KEYS)b[k]=false;log('strip-keywords',t,a,{target:b.name});}
    if(a.tag==='comeback'){const n=attack(b,o)*mult(a);a.atk+=n;log('steal-attack',t,a,{amount:n});}
    if(a.tag==='ra')for(let k=0;k<mult(a);k++){const c=ctxt[t].six();if(c)ctxt[t].give(c,a,'ra-six');}
    if(a.tag==='bandit')for(let k=0;k<(a.golden?2:1);k++)ctxt[t].give(bounty(r),a,'rally-bounty');
    boarRally(ctxt[t],a);warlords(ctxt[t],a);
    if(a.tag==='prison'){
      const token={...GOLEM,atk:attack(a,t)*mult(a),hp:a.hp*mult(a)};
      if(live(t).length===7){log('no-space',t,a,{reason:'prison-golem'});summoned(ctxt[t],token,true);}
      else{const g=make(token);row.splice(row.indexOf(a)+1,0,g);summoned(ctxt[t],g,false);log('prison-golem',t,a,{name:g.name,atk:g.atk,hp:g.hp,target:b.name});strike(t,g,b);}
    }
    const j=targets.indexOf(b),adj=a.tag==='cleave'?[targets[j-1],targets[j+1]].filter(Boolean):[];
    cursor[t]=a;if(b.hp>0&&a.hp>0)strike(t,a,b,adj);if(!again&&a.wind&&a.hp>0)second=a;else t=o;
  }
  for(const team of [0,1])for(const u of live(team))if(u.tag==='traveler'&&!u.missionDone){const ctx=ctxt[team];ctx.set(u,'missionDone',true);for(let i=0;i<mult(u);i++)ctx.give(reward(Math.min(6,ctx.p.tier+1)),u,'survival-ticket');}
  // Avenge awards may complete a triple; combine only when back in the tavern.
  players.forEach((p,t)=>{if(persist[t])for(const c of [...p.hand])if(minion(c))merge(p,c.name,()=>entered(p.board,r));});
  const winner=!!live(0).length===!!live(1).length?-1:live(0).length?0:1;
  const damage=winner<0?0:players[winner].tier+live(winner).reduce((s,u)=>s+u.tier,0);
  return {winner,damage,...(exchanges===1024&&winner===-1?{stop:'combat-limit'}:{}),...(record?{hits,events}:{})};
}

