import {dragonCast} from './dragons.mjs';
import {isDemon,FODDER,STAFF,MADNESS} from './demon-cards.mjs';
import {mult,kw,KEYS} from './neutral.mjs';
import {minion} from './pirate-cards.mjs';
import {visible} from './undead.mjs';
import {gained} from './quilboar.mjs';
import {types} from './neutral.mjs';
import {isElemental} from './elemental-cards.mjs';
import {elementTavernCast} from './elementals.mjs';

const pick=(xs,r)=>xs[Math.floor(r()*xs.length)];
const buff=(c,a,h)=>{c.atk+=a;c.hp+=h;};
const demons=p=>p.board.filter(isDemon);
// Shop enchantments are attached only when entering the shop (not on frozen refills).
// Buying/stealing keeps the stats; the turn-only aura expires on cards still offered.
export function enchantShopCard(p,c){
  if(p.elementShopBuff&&isElemental(c))buff(c,p.elementShopBuff,p.elementShopBuff);
  for(const [key,applies] of [['all',true],['low',c.tier<=3],['turn',true]]){
    const b=p.shopBuffs?.[key];if(applies&&b)buff(c,b[0],b[1]);
  }
  for(const {ts,a,h} of p.tribeShopBuffs??[])if(types(c).some(t=>ts.includes(t)))buff(c,a,h);
  return c;
}
export function improveShop(p,key,a,h){
  const bs=p.shopBuffs??={};const b=bs[key]??=[0,0];b[0]+=a;b[1]+=h;
  for(const c of (p.shop??[]).filter(minion))if(key!=='low'||c.tier<=3)buff(c,a,h);
}
export function expireShopTurn(p){
  const b=p.shopBuffs?.turn;if(!b)return;
  for(const c of p.shop.filter(minion))buff(c,-b[0],-b[1]);
  delete p.shopBuffs.turn;
}
export function scheduleFodder(p,rolls,n){
  const q=p.fodderQueue??=[];for(let i=0;i<rolls;i++)q[i]=(q[i]??0)+n;
}
export function feed(p,eater,food,factor){
  const {atk,hp}=visible(food,p.undeadAtk,p.damageTaken,p.beastBonus,p.astralSummons);
  buff(eater,atk*factor,hp*factor);
}
// Each fed token vacates its slot; fillShop deals normal stock into the openings.
export function dealFodder(p,slots,r,log){
  const n=p.fodderQueue?.shift()??0,targets=demons(p);
  for(let i=0;i<n;i++){
    const food=enchantShopCard(p,{...FODDER});
    if(!targets.length){if(p.shop.length>=slots)break;p.shop.push(food);continue;}
    const eater=pick(targets,r);feed(p,eater,food,1);log({type:'fodder',source:eater.name,atk:food.atk,hp:food.hp});
  }
}
export function feedWaiting(p,r,stock,log){
  const eaters=demons(p);if(!eaters.length)return;
  for(const [i,c] of p.shop.entries())if(c?.tag==='fodder'){
    const eater=pick(eaters,r);feed(p,eater,c,mult(c));log({type:'fodder',source:eater.name,atk:c.atk*mult(c),hp:c.hp*mult(c)});
    const replacement=stock.draw(x=>x.tier<=p.tier,r);p.shop[i]=replacement?enchantShopCard(p,replacement):null;
  }
}
export function heroDamage(p,amount,source,log,ctx=null){
  const row=ctx?ctx.live():p.board,apply=ctx?(u,a,h)=>ctx.buff(u,a,h,false):buff;
  p.damageTaken=(p.damageTaken??0)+amount;
  const rewind=row.some(c=>['rewinder','ashencorruptor'].includes(c.tag));
  const absorbed=rewind?0:Math.min(amount,p.armor??0);if(absorbed)p.armor-=absorbed;
  if(!rewind)p.hp-=amount-absorbed;
  for(const c of row){
    const m=mult(c);
    if(c.tag==='rewinder')apply(c,0,2*m);
    if(c.tag==='ashencorruptor')improveShop(p,'turn',m,2*m);
    if(c.tag==='tichondrius'){
      const n=(2+(c.improvements??0))*m;for(const d of row.filter(isDemon))apply(d,n,n);
    }
  }
  log({type:'hero-damage',source,amount,absorbed,rewound:rewind,hp:p.hp});
}
export const rollPayer=(p,turn)=>p.board.find(c=>c.tag==='malchezaar'&&(c.rollTurn!==turn||(c.rollsUsed??0)<2*mult(c)));
export function demonPlayed(p,u,log){
  if(!isDemon(u))return;
  for(const c of p.board.filter(x=>x!==u&&x.tag==='wrathweaver'))
    for(let i=0;i<mult(c);i++){heroDamage(p,1,c.name,log);buff(c,2,2);}
}
export function demonCry(p,u,enqueue){
  const m=mult(u);
  if(u.tag==='labassistant')scheduleFodder(p,3,m);
  if(u.tag==='puptrainer')improveShop(p,'low',3*m,3*m);
  if(u.tag==='percussionist')enqueue('demon',m);
  if(u.tag==='sargeras')improveShop(p,'all',12*m,12*m);
}
export function demonDeath(ctx,u){
  const m=mult(u);
  if(u.tag==='bellimp')scheduleFodder(ctx.p,3,m);
  if(u.tag==='sargeras')improveShop(ctx.p,'all',12*m,12*m);
  if(u.tag==='illusionist'||u.tag==='shadowdancer')for(let i=0;i<m;i++)
    ctx.give({...u.tag==='illusionist'?MADNESS:STAFF},u,'demon-spell-gain');
}
export function consume(ctx,stock,eater,{highest=false,factor=1,keywords=false}={}){
  const {p,r}=ctx,shop=(p.shop??[]).filter(minion);if(!shop.length)return;
  const hp=c=>visible(c,p.undeadAtk,p.damageTaken,p.beastBonus,p.astralSummons).hp;
  const max=highest?Math.max(...shop.map(hp)):0;
  const c=pick(highest?shop.filter(x=>hp(x)===max):shop,r);
  const value=visible(c,p.undeadAtk,p.damageTaken,p.beastBonus,p.astralSummons);
  ctx.buff(eater,value.atk*factor,value.hp*factor,false);p.shop[p.shop.indexOf(c)]=null;stock?.put(c);
  if(keywords){
    const newKeys=[];
    for(const k of KEYS)if(kw(c,k)||c.tempKeys?.includes(k)){
      if(!kw(eater,k)&&!eater.tempKeys?.includes(k))newKeys.push(k);
      eater[k==='shield'?'divine':k]=true;
    }
    gained(ctx,eater,newKeys);
  }
  ctx.log('consume',eater,{target:c.name,factor});
}
export function onTavernCast(ctx){
  ctx.p.tavernCasts=(ctx.p.tavernCasts??0)+1;
  elementTavernCast(ctx);
  const {p}=ctx;
  for(const u of ctx.live().filter(c=>c.tag==='inquisitor'))for(let i=0;i<mult(u);i++){
      heroDamage(p,1,u.name,e=>ctx.log(e.type,u,e),ctx);for(const d of ctx.live().filter(isDemon))ctx.buff(d,1,1,false);
  }
}
export function afterTavernCast(ctx,stock){
  dragonCast(ctx);
  const {r}=ctx;
  for(const u of ctx.live().filter(c=>c.tag==='terrorguard')){
    const others=ctx.live().filter(x=>x!==u&&isDemon(x));
    if(others.length)consume(ctx,stock,pick(others,r),{factor:mult(u)});
  }
}
export function demonEnd(ctx,stock,sources=ctx.live()){
  for(const u of sources){
    if(u.tag==='feldrake')consume(ctx,stock,u,{highest:true,factor:mult(u)});
    if(u.tag==='tichondrius')u.improvements=(u.improvements??0)+1;
  }
}
