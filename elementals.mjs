import {el,isElemental} from './elemental-cards.mjs';
import {spell} from './spell-cards.mjs';
import {minion} from './pirate-cards.mjs';
import {mult,KEYS,kw} from './neutral.mjs';
import {visible} from './undead.mjs';

const pick=(xs,r)=>xs[Math.floor(r()*xs.length)];
const invocations=['earth','fire','air','water'];
function invocation(ctx,u){for(let i=0;i<mult(u);i++)ctx.give({...spell[pick(invocations,ctx.r)]},u,'element-invocation');}
function randomElement(ctx,u){for(let i=0;i<mult(u);i++){
  const card=ctx.randomElement();if(card)ctx.give(card,u,'element-gain');
}}
// Stack one shop aura per player, independent of board and of frozen offers.
function improveShop(p,n){
  p.elementShopBuff=(p.elementShopBuff??0)+n;
  for(const c of (p.shop??[]).filter(isElemental)){c.atk+=n;c.hp+=n;}
}
function onRefresh(p,n,m){for(let i=0;i<m;i++)(p.windBuffs??=[]).push([n,n]);}
export function elementCry(ctx,u){
  if(u.tag==='dune')improveShop(ctx.p,mult(u));
  if(u.tag==='tavernTempest')randomElement(ctx,u);
  if(u.tag==='blazingDjinn')onRefresh(ctx.p,10,mult(u));
  if(u.tag==='fireDancer')invocation(ctx,u);
}
export function elementDeath(ctx,u){
  const {p}=ctx,m=mult(u);
  if(u.tag==='wavelet')onRefresh(p,4,m);
  if(u.tag==='freshwater'){for(const who of [p,p.partner].filter(Boolean))who.freeRolls=(who.freeRolls??0)+2*m;}
  if(u.tag==='fireDancer')invocation(ctx,u);
  if(u.tag==='gentleDjinn')randomElement(ctx,u);
  if(u.tag==='landUpheaver'){
    const n=(2+(p.elementsPlayed??0))*m;
    for(const c of ctx.live().filter(isElemental))ctx.buff(c,n,n,false);
  }
}
export function elementPlayed(ctx,u){
  if(!isElemental(u))return;
  const {p,r}=ctx;p.elementsPlayed=(p.elementsPlayed??0)+1;
  for(const x of ctx.live().filter(c=>c!==u&&c.tag==='unboundStorm')){
    x.progress=((x.progress??0)+1)%3;if(x.progress)continue;
    const shop=p.shop.filter(minion).map(c=>visible(c,p.undeadAtk,p.damageTaken,p.beastBonus,p.astralSummons));if(!shop.length)continue;
    const hp=Math.max(...shop.map(c=>c.hp)),top=pick(shop.filter(c=>c.hp===hp),r);
    ctx.buff(x,top.atk*mult(x),top.hp*mult(x),true);ctx.log('element-copy-stats',x,{target:top.name});
  }
}
export function elementTavernCast(ctx){
  for(const u of ctx.live())if(u.tag==='livingAzerite')improveShop(ctx.p,3*mult(u));
}
export function elementEnd(ctx,sources=ctx.live()){
  for(const u of sources){
    if(u.tag==='waveSurfer')invocation(ctx,u);
    if(u.tag==='tideWatcher'){
      const row=ctx.live(),distinct=KEYS.filter(k=>row.some(c=>kw(c,k)||c.tempKeys?.includes(k))).length;
      const n=3*mult(u)*(1+distinct);
      for(const c of row.filter(isElemental))ctx.buff(c,n,n,true);
    }
  }
}
// Only new keywords on members of the friendly board dispatch this event.
export function elementKeywords(ctx,target,keys){
  for(let i=0;i<keys.length;i++)for(const u of ctx.live()){
    const m=mult(u);
    if(isElemental(target)){
      if(u.tag==='drifter')ctx.buff(u,3*m,4*m,false);
      if(u.tag==='desertDuelist')for(const c of ctx.live())ctx.buff(c,6*m,6*m,false);
    }
    if(u.tag==='cookfire'&&!u.missionDone){
      ctx.set(u,'progress',(u.progress??0)+1);
      if(u.progress>=8){ctx.set(u,'missionDone',true);for(let i=0;i<m;i++)ctx.give({...el.surprise},u,'element-mission');}
    }
  }
}
export function elementSpend(ctx,gold,cast){
  for(const u of ctx.live().filter(c=>c.tag==='airRevenant')){
    const total=(u.spentProgress??0)+gold;u.spentProgress=total%7;
    for(let i=0;i<Math.floor(total/7)*mult(u);i++)cast(spell.eastwind);
  }
}
export function stonePurchase(p,u){
  if(!p.stonePowers?.length||!minion(u))return;
  for(const factor of p.stonePowers){
    const v=visible(u,p.undeadAtk,p.damageTaken,p.beastBonus,p.astralSummons);
    u.atk+=(v.atk+20)*factor-v.atk;u.hp+=(v.hp+20)*factor-v.hp;
  }
  delete p.stonePowers;
}
