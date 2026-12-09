// A deliberately small, fixed ruleset, not the live game's card database.
import {QUILBOARS} from './quilboar.mjs';
import {DEMONS} from './demon-cards.mjs';
import {DRAGONS} from './dragon-cards.mjs';
import {BEASTS} from './beast-cards.mjs';
import {MECHS} from './mech-cards.mjs';
import {ELEMENTALS} from './elemental-cards.mjs';
import {UNDEAD} from './undead.mjs';
import {NEUTRALS} from './neutral.mjs';
import {PIRATES} from './pirate-cards.mjs';
export const LEGACY_HERO_30 = 'mini-tavern-v16-nine-heroes-30hp', LEGACY_NO_HERO_30 = 'mini-tavern-v16-no-heroes-30hp';
export const RULESET = 'mini-tavern-v17-nine-heroes-60hp';
export const NO_HERO_RULESET = 'mini-tavern-v17-no-heroes-60hp';
export const BASE_HERO_HP = 60;
export const isNoHeroRuleset=id=>id===NO_HERO_RULESET||id===LEGACY_NO_HERO_30;
export function gameRuleset(heroes,hp){
 if(hp===BASE_HERO_HP)return heroes?RULESET:NO_HERO_RULESET;
 if(hp===30)return heroes?LEGACY_HERO_30:LEGACY_NO_HERO_30;
 throw Error('Unsupported starting health: '+hp);
}
export const startingHealth = () => BASE_HERO_HP;
// Count actual living heroes after recruitment; a ghost is never a fifth player.
// null denotes uncapped and survives JSON replay serialization.
export function combatDamageCap(turn,alive){
  return alive<=4 ? null : turn<=3 ? 5 : turn<=7 ? 10 : 15;
}
export const COST = [null, 5, 7, 8, 9, 10];
export {HEROES} from './hero-roster.mjs';
// growth: at end of recruiting, gain +1/+1 with another friendly of same tribe.
const rows = [
 ['齿轮鼠','机械',1,2,3,''],['青鳍卫','鱼人',1,2,2,'taunt'],['巢穴狼','野兽',1,3,2,''],
 ['发条卫士','机械',2,2,3,'shield'],['潮池学徒','鱼人',2,2,4,'growth'],['岩背熊','野兽',2,3,5,'taunt'],
 ['车间学徒','机械',3,4,4,'growth'],['叉潮兵','鱼人',3,6,4,''],['金鬃猫','野兽',3,4,3,'shield'],
 ['铁桥卫兵','机械',4,5,9,'taunt'],['珍珠骑士','鱼人',4,5,5,'shield'],['林地猎手','野兽',4,5,6,'growth'],
 ['镀铬哨兵','机械',5,7,7,'shield'],['深洋祭司','鱼人',5,8,8,'growth'],['苔原巨兽','野兽',5,7,12,'taunt'],
 ['熔炉核心','机械',6,10,12,'growth'],['洋流将军','鱼人',6,10,10,'shield'],['山脊巨兽','野兽',6,12,15,'taunt'],
];
export const CARDS = [...rows.map(([name,tribe,tier,atk,hp,tag])=>({name,tribe,tier,atk,hp,tag})),...UNDEAD.filter(c=>c.tier<=6),...PIRATES.filter(c=>c.tier<=6),...NEUTRALS.filter(c=>c.tier<=6),...QUILBOARS.filter(c=>c.tier<=6),...DEMONS.filter(c=>c.tier<=6),...ELEMENTALS.filter(c=>c.tier<=6),...MECHS.filter(c=>c.tier<=6),...BEASTS.filter(c=>c.tier<=6),...DRAGONS.filter(c=>c.tier<=6)];
export function rng(seed) {
  let n=seed>>>0;
  return ()=>{ n=(n+0x6D2B79F5)>>>0; let x=Math.imul(n^(n>>>15),1|n);
    x=(x+Math.imul(x^(x>>>7),61|x))^x; return ((x^(x>>>14))>>>0)/4294967296; };
}
export const pick=(xs,r)=>xs[Math.floor(r()*xs.length)];
export function shuffled(xs,r) {
  const a=xs.slice(); for(let i=a.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a;
}
