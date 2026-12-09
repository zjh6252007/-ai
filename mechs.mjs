import {isMech,power,sources,summonedMech} from './mech-cards.mjs';
import {KEYS,kw,mult} from './neutral.mjs';
import {gained} from './quilboar.mjs';
import {spell} from './spell-cards.mjs';
import {weight} from './stock.mjs';

const bump=(o,k,n)=>{if(n)o[k]=(o[k]??0)+n;};
const keys=[...KEYS,'stealth'];
function grantShield(ctx,card){
  if(kw(card,'shield')||card.tempKeys?.includes('shield'))return;
  card[ctx.combat?'shield':'divine']=true;gained(ctx,card,['shield']);
}
function randomShield(ctx,host,n){
  const options=ctx.live().filter(u=>u!==host&&!kw(u,'shield')&&!u.tempKeys?.includes('shield'));
  for(let k=0;k<n&&options.length;k++)grantShield(ctx,options.splice(Math.floor(ctx.r()*options.length),1)[0]);
}
function award(ctx,u,n){
  for(let k=0;k<n;k++){const c=ctx.randomMagnet();if(c)ctx.give(c,u,'magnetic-reward');}
}
export function mechPlayed(ctx,u){
  if(!isMech(u))return;
  const n=ctx.live().reduce((a,x)=>a+(x===u?0:power(x,'decoder')),0);
  if(n)ctx.buff(u,3*n,n,true);
}
const enchantKeys=['endAtk','endHp','bloodAtk','bloodHp','craftAtk','craftHp','rituals'];
// A mirrored attachment never owns physical shop copies, nor fires another mirror.
export function magnetize(ctx,host,donor){
  const board=ctx.live(),mirrors=board.filter(x=>x!==host).map(x=>[x,power(x,'beatboxer')]).filter(([,n])=>n);
  // The decoder improves the attached card, so its bonus is part of the mirrored payload.
  const decoders=board.reduce((s,u)=>s+power(u,'decoder'),0);
  const native={tag:donor.tag,golden:!!donor.golden};
  for(const k of ['progress','missionDone','improvements','astralCounted'])if(donor[k]!==undefined)native[k]=donor[k];
  function attach(to,physical){
    ctx.buff(to,donor.atk+3*decoders,donor.hp+decoders,true);
    (to.modules??=[]).push(structuredClone(native),...structuredClone(donor.modules??[]));
    for(const k of enchantKeys)bump(to,k,donor[k]);
    if(donor.bread)(to.bread??=[]).push(...structuredClone(donor.bread));
    if(physical){
      const ledger={...to.magStock};bump(ledger,donor.name,weight(donor));
      for(const [name,count] of Object.entries(donor.magStock??{}))bump(ledger,name,count);
      if(Object.keys(ledger).length)to.magStock=ledger;
    }
    const added=[];
    for(const k of keys){
      const had=kw(to,k)||to.tempKeys?.includes(k);
      if(kw(donor,k))to[k==='shield'?'divine':k]=true;
      else if(donor.tempKeys?.includes(k)&&!had)(to.tempKeys??=[]).push(k);
      if(!had&&(kw(to,k)||to.tempKeys?.includes(k)))added.push(k);
    }
    gained(ctx,to,added);
    ctx.log('magnetize',donor,{target:to.name,mirrored:!physical});
    for(const u of board){
      for(const s of sources(u,'hammerHero'))bump(s,'improvements',1);
      const n=5*power(u,'lancer');if(n)for(const x of board)ctx.buff(x,n,n,true);
    }
  }
  attach(host,true);for(const [box,n] of mirrors)for(let k=0;k<n;k++)attach(box,false);
}
export function mechStart(p){
  for(const u of p.board)p.gold+=power(u,'accordion');
}
export function mechEnd(ctx,sources=ctx.live()){
  for(const u of sources){
    const h=power(u,'lullabot');if(h)ctx.buff(u,0,h,true);
    const n=power(u,'reinforcement'),mate=ctx.p.partner;
    if(n&&mate)randomShield(ctx.partnerContext(),null,n);
  }
}
export function mechSummoned(ctx,u){
  if(u.tag==='astral'){
    // Starting warbands are not re-summoned at the start of combat.
    bump(ctx.p,'astralSummons',1);u.astralCounted=true;
    if(ctx.combat)for(const x of ctx.live())if(x!==u){
      const n=power(x,'astral');if(n)ctx.buff(x,3*n,2*n,false);
    }
  }
  if(ctx.combat&&isMech(u))for(const x of ctx.live()){
    const n=power(x,'deflect');if(x===u||!n)continue;
    ctx.buff(x,2*n,0,false);grantShield(ctx,x);ctx.log('deflect',x,{summon:u.name});
  }
}
export function mechAttacked(ctx,u){
  const n=power(u,'defense');if(n)randomShield(ctx,u,n);
}
export function shieldLost(ctx,lost){
  ctx.log('shield-lost',lost);
  for(const u of ctx.live()){
    const n=power(u,'lightGen');if(n)bump(ctx.p,'spellAtk',n);
    for(const s of sources(u,'hammerHero')){
      const q=mult(s)*(1+(s.improvements??0));for(const x of ctx.live())ctx.buff(x,q,q,false);
    }
    for(const s of sources(u,'launcher'))if(!s.missionDone){
      ctx.set(s,'progress',(s.progress??0)+1);
      if(s.progress>=5){ctx.set(s,'missionDone',true);award(ctx,u,2*mult(s));}
    }
  }
}
export const mechRattles=['cord','assembler','sparky','rescueBot','scraper'];
export function mechDeath(ctx,u,spawn){
  for(const s of sources(u,'cord'))spawn(summonedMech('microbot',!!s.golden),'microbot-summon');
  for(const s of sources(u,'assembler'))spawn(summonedMech('astral',!!s.golden),'astral-summon');
  for(const [tag,card] of [['sparky',spell.sanctuary],['rescueBot',spell.repair]]){
    for(let k=power(u,tag);k>0;k--)ctx.give({...card},u,'mech-spell');
  }
  if(power(u,'scraper'))award(ctx,u,power(u,'scraper'));
}
export function prototypeKeywords(ctx,host,child){
  const added=keys.filter(k=>kw(host,k)&&!kw(child,k));
  for(const k of added)child[k]=true;
  gained(ctx,child,added);
}
