import {power} from './mech-cards.mjs';
import fs from 'node:fs';
export const NLIST=JSON.parse(fs.readFileSync(new URL('./neutral37.json',import.meta.url),'utf8'));
export const NEUTRALS=NLIST.map(({id,name,tier,atk,hp,tag,goldId,requiresTribe})=>({id,name,tier,atk,hp,tag,goldId,tribes:[],...(requiresTribe?{requiresTribe}:{}),...({spore:{venom:true},shot:{wind:true,divine:true},comeback:{stealth:true},bomb:{taunt:true},mantid:{venom:true}}[tag])}));
export const TRIBES=['机械','鱼人','野兽','亡灵','海盗','龙','野猪人','恶魔','元素','纳迦'];
export const types=c=>c?.tribes??(c?.tribe?[c.tribe]:[]);
export function lobby(c,active=TRIBES,paired=false){return c.tier<=6&&(!c.duos||paired)&&(!c.requiresTribe||active.includes(c.requiresTribe))&&(!types(c).length||types(c).some(t=>active.includes(t)));}
export function tribeList(list){if(!Array.isArray(list)||list.some(t=>!TRIBES.includes(t)))throw Error('未知或未支持的种族；可用：'+TRIBES.join('、'));return [...new Set(list)];}
export const mult=c=>c.golden?2:1;
export const maxRepeat=(board,tag)=>1+Math.max(0,...board.filter(c=>c.tag===tag).map(mult));
export const deathRepeat=board=>1+board.reduce((n,c)=>n+(c.tag==='titus'?mult(c):0),0);
import {spell} from './spell-cards.mjs';
export const FORT=spell.fort;
export const GEM={id:'BG20_GEM_DivineShield',gemKey:'shield',name:'鲜血宝石',kind:'spell',tag:'gem',tavern:false,cost:0};
export const reward=tier=>({id:'TRIPLE_REWARD',name:'三连奖励',kind:'spell',tag:'ticket',tier,cost:0,tavern:false});
export const KEYS=['taunt','shield','wind','reborn','resilient','venom']; // 37.2 random bonus pool (no Stealth)
export function kw(c,k){if(k==='shield')return c.shield??(c.divine||c.tag==='shield');if(k==='taunt')return c.taunt??(c.tag==='taunt');return !!c[k];}
export function grant(c,n,r,temporary=false){const gained=[];for(let i=0;i<n;i++){const a=KEYS.filter(k=>!kw(c,k)&&!c.tempKeys?.includes(k));if(!a.length)break;
 const k=a[Math.floor(r()*a.length)];gained.push(k);if(temporary)(c.tempKeys??=[]).push(k);else c[k]=true;}return gained;}
// Maximum matching: a dual-type body may stand for either type, but not twice.
export function menagerie(board,r){
 const units=board.filter(x=>types(x).length);for(let i=units.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[units[i],units[j]]=[units[j],units[i]];}
 const assigned=new Map();function place(c,seen){for(const t of types(c)){if(seen.has(t))continue;seen.add(t);if(!assigned.has(t)||place(assigned.get(t),seen)){assigned.set(t,c);return true;}}return false;}
 for(const c of units)place(c,new Set());return [...assigned.values()];
}
export function fillMission(ctx){const row=ctx.live();if(row.length!==7)return;
 for(const u of row.filter(c=>c.tag==='patron'&&!c.missionDone)){ctx.set(u,'missionDone',true);for(const c of row)ctx.buff(c,2*mult(u),mult(u),true);ctx.log('full-warband',u);}}
export const spellBonus=(p,key)=>(p[key]??0)+(p.board??[]).reduce((s,u)=>s+power(u,'enchantedSentry'),0);
export function spellBuff(p,c,a,h){c.atk+=a+spellBonus(p,'spellAtk');c.hp+=h+spellBonus(p,'spellHp');}
