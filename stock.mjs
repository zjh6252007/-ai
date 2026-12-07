import {QUILBOARS,GOLEM} from './quilboar.mjs';
import {NEUTRALS,TRIBES,tribeList,lobby,FORT} from './neutral.mjs';
import {CARDS} from './rules.mjs';
import {isSpell,RITUAL,TOMBS,UNDEAD,HAND,SKELETON} from './undead.mjs';
import {BOUNTIES,PIRATES,TOUCH,minion} from './pirate-cards.mjs';
import {pick} from './rules.mjs';

// Copy counts are parameters of this simulator, not live-game values.
export const COPIES=[0,18,15,13,11,9,7];
const template=new Map([...CARDS,...UNDEAD,...PIRATES,...NEUTRALS,...QUILBOARS,GOLEM,HAND,SKELETON].map(c=>[c.name,c]));
export const baseOf=c=>template.get(c.name);
export function plain(c){const b=baseOf(c);if(!b)throw Error('Missing template '+c.name);return {...b,stockCopies:0};}
export const tavernSpells=tier=>[RITUAL,FORT,TOMBS,...BOUNTIES,TOUCH].filter(c=>c.tier<=tier);
export const weight=u=>u.stockCopies??(u.kind==='token'||u.tier===7?0:u.golden?3:1);
export const label=u=>(u.golden?'金色·':'')+u.name;
export const owned=(p,u)=>[...p.board,...p.hand].filter(x=>!x.golden && x.name===u.name).length;

export class Stock {
  constructor(active=TRIBES){
    this.active=Object.freeze(tribeList(active));this.cards=CARDS.filter(c=>lobby(c,this.active));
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
    if(!u || isSpell(u) || !weight(u))return;
    const n=this.left.get(u.name)+weight(u);
    if(!Number.isInteger(n)||n>COPIES[u.tier])throw Error('Stock over-return: '+u.name);
    this.left.set(u.name,n);
  }
  verify(players){
    const n=new Map(this.left);
    for(const p of players)for(const zone of [p.shop,p.hand,p.board,p.discover])
      for(const u of zone??[])if(u && !isSpell(u) && weight(u)){
        if(!n.has(u.name))throw Error('Unknown stock card '+u.name);
        n.set(u.name,n.get(u.name)+weight(u));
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
export function fillShop(p,stock,r){
  const spell=p.shop.find(u=>isSpell(u)&&!u.extra),extras=p.shop.filter(u=>u?.extra);
  p.shop=p.shop.filter(minion);
  const size=[0,3,4,4,5,5,6][p.tier];
  while(p.shop.length<size){
    const card=stock.draw(c=>c.tier<=p.tier,r);
    if(!card)break;
    p.shop.push(card);
  }
  if(p.tier>=RITUAL.tier)p.shop.push(spell??{...pick(tavernSpells(p.tier),r)});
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
  const matches=[...p.board,...p.hand].filter(u=>minion(u)&&!u.golden && u.name===name).slice(0,3);
  if(matches.length<3)return null;
  if(p.hand.length>=10 && !matches.some(u=>p.hand.includes(u)))return null;
  const consumed=new Set(matches);
  p.board=p.board.filter(u=>!consumed.has(u));p.hand=p.hand.filter(u=>!consumed.has(u));
  const base=template.get(name);
  const gold={...base,golden:true,stockCopies:matches.reduce((n,u)=>n+weight(u),0)};
  gold.reborn=matches.some(u=>u.reborn);
  if(['crawler','parrot','artisan','witch'].includes(base.tag))gold.progress=Math.max(0,...matches.filter(u=>!u.missionDone).map(u=>u.progress??0));
  if(base.tag==='scout')gold.scoutTier=Math.max(...matches.map(u=>u.scoutTier??1));
  if(base.tag==='musician')gold.music=Math.max(...matches.map(u=>u.music??0));
  for(const k of ['taunt','divine','shield','wind','venom','resilient','stealth'])if(matches.some(u=>u[k]))gold[k]=true;
  gold.tempKeys=[...new Set(matches.flatMap(u=>u.tempKeys??[]))];if(!gold.tempKeys.length)delete gold.tempKeys;
  if(base.tag==='striker')gold.keys=matches.flatMap(u=>u.keys??[]);
  const stacks=matches.reduce((s,u)=>s+(u.rituals??0),0);
  if(stacks)gold.rituals=stacks;
  for(const stat of ['atk','hp'])gold[stat]=2*base[stat]+matches.reduce((s,u)=>s+u[stat]-base[stat],0);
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
