import {QUILBOARS,GOLEM} from './quilboar.mjs';
import {DEMONS,FODDER} from './demon-cards.mjs';
import {dealFodder,enchantShopCard} from './demons.mjs';
import {NEUTRALS,TRIBES,tribeList,lobby} from './neutral.mjs';
import {powerOf} from './hero-roster.mjs';
import {CARDS} from './rules.mjs';
import {isSpell,UNDEAD,HAND,SKELETON} from './undead.mjs';
import {PIRATES,minion} from './pirate-cards.mjs';
import {pick} from './rules.mjs';
import {SPELLS,eligibleSpell} from './spell-cards.mjs';
import {dragonCards} from './dragon-cards.mjs';
import {beastCards} from './beast-cards.mjs';
import {mechCards} from './mech-cards.mjs';
import {elementalCards,isElemental} from './elemental-cards.mjs';

// Copy counts are parameters of this simulator, not live-game values.
export const COPIES=[0,18,15,13,11,9,7];
const template=new Map([...CARDS,...UNDEAD,...PIRATES,...NEUTRALS,...QUILBOARS,...DEMONS,...elementalCards,...mechCards,...beastCards,...dragonCards,FODDER,GOLEM,HAND,SKELETON].map(c=>[c.name,c]));
export const sevens=active=>[...template.values()].filter(c=>c.tier===7&&lobby({...c,tier:6},active));
export const baseOf=c=>template.get(c.name);
export function plain(c){const b=baseOf(c);if(!b)throw Error('Missing template '+c.name);return {...b,stockCopies:0};}
export const tavernSpells=(tier,active=TRIBES,paired=false,heroes=true)=>SPELLS.filter(c=>c.tier<=tier&&(heroes||c.tag!=='identity')&&eligibleSpell(c,active,paired));
export const weight=u=>u.stockCopies??(u.kind==='token'||u.tier===7?0:u.golden?3:1);
export const label=u=>(u.golden?'金色·':'')+u.name;
export const owned=(p,u)=>[...p.board,...p.hand].filter(x=>!x.golden && x.name===u.name).length;

export class Stock {
  constructor(active=TRIBES,paired=false){
    this.active=Object.freeze(tribeList(active));this.cards=CARDS.filter(c=>lobby(c,this.active,paired));
    this.left=new Map(this.cards.map(u=>[u.name,COPIES[u.tier]]));
  }
  draw(eligible,r){
    const available=this.cards.filter(u=>this.left.get(u.name)>0 && eligible(u));
    let n=available.reduce((a,u)=>a+this.left.get(u.name),0);
    if(!n)return null;
    let k=Math.floor(r()*n);
    for(const u of available){
      const c=this.left.get(u.name);
      if(k<c){this.left.set(u.name,c-1);return {...u};}
      k-=c;
    }
    throw Error('Invalid RNG');
  }
  put(u){
    if(!u||isSpell(u))return;
    for(const [name,count] of [[u.name,weight(u)],...Object.entries(u.magStock??{})]){
      if(!count)continue;
      const n=this.left.get(name)+count;
      if(!Number.isInteger(n)||n>COPIES[template.get(name)?.tier])throw Error('Stock over-return: '+name);
      this.left.set(name,n);
    }
  }
  verify(players){
    const n=new Map(this.left);
    for(const p of players)for(const zone of [p.shop,p.hand,p.board,p.discover])
      for(const u of zone??[])if(u&&!isSpell(u)){
        for(const [name,count] of [[u.name,weight(u)],...Object.entries(u.magStock??{})]){
          if(!count)continue;
          if(!n.has(name))throw Error('Unknown stock card '+name);
          n.set(name,n.get(name)+count);
        }
      }
    for(const u of this.cards)if(n.get(u.name)!==COPIES[u.tier])throw Error('Stock conservation: '+u.name);
  }
  discover(tier,r,predicate=null){
    const options=[],names=new Set();
    while(options.length<3){
      const u=this.draw(c=>(predicate?predicate(c):c.tier===tier) && !names.has(c.name),r);
      if(!u)break;
      names.add(u.name);options.push(u);
    }
    return options;
  }
}
export function clearShop(p,stock){
  for(const u of p.shop)stock.put(u);
  p.shop=[];
}
export function fillShop(p,stock,r,{refresh=!p.shop.length,log=()=>{},onlySpells=false,tribes=null,higher=0}={}){
  const existing=p.shop.filter(u=>isSpell(u)&&!u.extra),extras=p.shop.filter(u=>u?.extra);
  p.shop=p.shop.filter(minion);
  const size=[0,3,4,4,5,5,6][p.tier]-Number(powerOf(p)==='sindragosa');
  const pool=tavernSpells(p.tier,stock.active,!!p.partner,p.heroes);
  if(onlySpells){if(refresh)p.fodderQueue?.shift();p.shop=Array.from({length:size+1},()=>({...pick(pool,r)}));return;}
  for(let n=0;n<higher&&p.shop.length<size;n++){
    const c=stock.draw(c=>c.tier===Math.min(6,p.tier+1),r);if(!c)break;p.shop.push(enchantShopCard(p,c));
  }
  if(refresh)dealFodder(p,size,r,log);
  const minionSlots=tribes?size+1:size-Math.max(0,existing.length-1);
  while(p.shop.length<minionSlots){
    const card=stock.draw(c=>c.tier<=p.tier&&(!tribes||tribes.some(t=>c.tribe===t||c.tribes?.includes(t))),r);
    if(!card)break;
    p.shop.push(enchantShopCard(p,card));
  }
  if(refresh&&p.windBuffs?.length)for(const [a,h] of p.windBuffs){
    const xs=p.shop.filter(minion);if(xs.length){const c=pick(xs,r);c.atk+=a;c.hp+=h;}
  }
  if(!tribes&&p.shop.length<size+1)p.shop.push(...(existing.length?existing:[{...pick(pool,r)}]));
  p.shop.push(...extras);
}
export function release(p,stock){
  for(const zone of ['shop','hand','board','discover']){
    for(const u of p[zone])stock.put(u);
    p[zone]=[];
  }
}
// Incoming card has already been reserved in the shop/discovery offer.
export function acquire(p,incoming,onAdd=()=>{}){
  if(p.hand.length>=10)throw Error('Hand full');
  p.hand.push(incoming);onAdd(incoming);
  if(!minion(incoming))return null;
  return merge(p,incoming.name,onAdd);
}
export function merge(p,name,onAdd=()=>{}){
  const all=[...p.board,...p.hand].filter(u=>minion(u)&&(!u.golden||u.tag==='surprise'));
  const wild=all.filter(u=>u.tag==='surprise');
  if(wild.length && template.get(name)?.tag==='surprise' && wild.length<3){
    const other=all.find(u=>isElemental(u)&&u.tag!=='surprise'&&all.filter(x=>x.name===u.name).length+wild.length>=3);
    if(other)name=other.name;
  }
  const matches=all.filter(u=>u.name===name).slice(0,3);
  if(matches.length&&isElemental(matches[0])&&matches[0].tag!=='surprise')
    matches.push(...wild.slice(0,3-matches.length));
  if(matches.length<3)return null;
  if(p.hand.length>=10 && !matches.some(u=>p.hand.includes(u)))return null;
  const consumed=new Set(matches);
  p.board=p.board.filter(u=>!consumed.has(u));p.hand=p.hand.filter(u=>!consumed.has(u));
  const base=template.get(name);
  const gold={...base,golden:true,stockCopies:matches.reduce((n,u)=>n+weight(u),0)};
  for(const u of matches){
    if(u.modules)(gold.modules??=[]).push(...u.modules);
    for(const [name,n] of Object.entries(u.magStock??{})){const ledger=gold.magStock??={};ledger[name]=(ledger[name]??0)+n;}
  }
  if(base.tag==='chameleon'){
    const copies=matches.flatMap(u=>u.copiedRattles??[]);if(copies.length)gold.copiedRattles=copies;
  }
  gold.reborn=matches.some(u=>u.reborn);
  if(['crawler','parrot','artisan','witch','impemperor','cookfire','unboundStorm','launcher','loti'].includes(base.tag))gold.progress=Math.max(0,...matches.filter(u=>!u.missionDone).map(u=>u.progress??0));
  if(base.tag==='airRevenant')gold.spentProgress=Math.max(0,...matches.map(u=>u.spentProgress??0));
  if(['tichondrius','hammerHero','leviathan','netherDrake','evoker'].includes(base.tag))gold.improvements=Math.max(0,...matches.map(u=>u.improvements??0));
  if(base.tag==='scout')gold.scoutTier=Math.max(...matches.map(u=>u.scoutTier??1));
  if(base.tag==='musician')gold.music=Math.max(...matches.map(u=>u.music??0));
  for(const k of ['taunt','divine','shield','wind','venom','resilient','stealth'])if(matches.some(u=>u[k]))gold[k]=true;
  gold.tempKeys=[...new Set(matches.flatMap(u=>u.tempKeys??[]))];if(!gold.tempKeys.length)delete gold.tempKeys;
  if(base.tag==='striker')gold.keys=matches.flatMap(u=>u.keys??[]);
  for(const k of ['endAtk','endHp','bloodAtk','bloodHp','craftAtk','craftHp']){const n=matches.reduce((v,u)=>v+(u[k]??0),0);if(n)gold[k]=n;}
  if(matches.some(u=>u.bread?.length))gold.bread=matches.flatMap(u=>u.bread??[]);
  if(matches.some(u=>u.unlockTurn))gold.unlockTurn=Math.max(...matches.map(u=>u.unlockTurn??0));
  const stacks=matches.reduce((s,u)=>s+(u.rituals??0),0);
  if(stacks)gold.rituals=stacks;
  for(const stat of ['atk','hp'])gold[stat]=2*base[stat]+matches.reduce((s,u)=>s+u[stat]-(u.tag==='surprise'&&u.name!==name?0:base[stat]),0);
  p.hand.push(gold);onAdd(gold);
  return {type:'triple',name,atk:gold.atk,hp:gold.hp};
}
export function resolveChoice(p,index,stock,onAdd=()=>{}){
  if(!Number.isInteger(index)||!p.discover[index])throw Error('Invalid discover selection');
  const selected=p.discover[index];
  for(const u of p.discover)if(u!==selected)stock.put(u);
  p.discover=[];
  return {selected,triple:acquire(p,selected,onAdd)};
}
