// Normal and golden identities checked against zhCN game build 258741.
import {astralBonus} from './mech-cards.mjs';
import {readFileSync} from 'node:fs';
export const PACK=JSON.parse(readFileSync(new URL('./batch37.json',import.meta.url),'utf8'));
const stats=({id,name,tier,atk,hp,tag,reborn,goldId})=>({id,name,tier,atk,hp,tag,reborn,goldId,tribe:'亡灵'});
const specs=[
  ['BG25_001','复活的骑兵',1,2,1,'taunt',true],
  ['BG28_300','无害的骨颅',1,1,1,'bonehead',false],
  ['BG25_011','死亡群居蛛魔',2,1,4,'deathswarmer',false],
  ['BG25_022','血色骷髅',2,2,1,'scarlet',true],
  ['BG37_041','巡逻石像鬼',2,3,3,'gargoyle',false],
];
export const UNDEAD=[...specs.map(([id,name,tier,atk,hp,tag,reborn])=>({id,goldId:id+'_G',name,tier,atk,hp,tag,reborn,tribe:'亡灵'})),...PACK.slice(0,16).map(stats)];
export const HAND={...stats(PACK.at(-1)),kind:'token',stockCopies:0};
import {spell} from './spell-cards.mjs';
export const TOMBS=spell.tombs, RITUAL=spell.ritual;
export const SKELETON={id:'BG_ICC_026t',name:'骷髅',tier:1,kind:'token',atk:1,hp:1,tribe:'亡灵',tag:''};
export const isUndead=u=>u?.tribe==='亡灵'||!!u?.tribes?.includes('亡灵');
export const isSpell=u=>u?.kind==='spell';
export const price=u=>Math.max(0,(u.shopPrice??(isSpell(u)?u.cost:(u.buyCost??3)))-(u.discount??0));
export function visible(u,bonus=0,damageTaken=0,beastBonus=0,astrals=0){
  if(astrals&&(u.tag==='astral'||u.modules?.length)){const n=astralBonus(u,astrals);if(n)u={...u,atk:u.atk+3*n,hp:u.hp+2*n};}
  if(beastBonus&&(u.tribe==='野兽'||u.tribes?.includes('野兽')))return {...u,atk:u.atk+beastBonus,hp:u.hp+beastBonus};
  if(u.tag==='paincollector'){const n=damageTaken*(u.golden?2:1);return {...u,atk:u.atk+n,hp:u.hp+2*n};}
  return isUndead(u)?{...u,atk:u.atk+bonus}:{...u};
}
export function battlecry(p,card,events){
  const n=card.golden?2:1;
  if(card.tag==='deathswarmer'){
    p.undeadAtk=(p.undeadAtk??0)+n;events.push({type:'undead-aura',amount:n,total:p.undeadAtk});
  }
  if(card.tag==='gargoyle'&&(!p.activeTribes||p.activeTribes.includes('亡灵'))){
    const given=Math.min(n,10-p.hand.length);
    for(let j=0;j<given;j++)p.hand.push({...RITUAL});
    events.push({type:'ritual-gain',count:given,burned:n-given});
  }
}
export function castRitual(p,i,zone,j){
  if(p.hand[i]?.id!==RITUAL.id || !['board','shop'].includes(zone) || !isUndead(p[zone][j]))throw Error('Invalid ritual target');
  const target=p[zone][j];const [card]=p.hand.splice(i,1);target.rituals=(target.rituals??0)+1;
  return {card,event:{type:'ritual-cast',target:target.name,zone,stacks:target.rituals}};
}
