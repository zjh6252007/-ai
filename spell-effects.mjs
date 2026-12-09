import {powerOf} from './hero-roster.mjs';
import {spell,BOWLERS,CRAFTS} from './spell-cards.mjs';
import {types,kw,spellBuff,spellBonus,menagerie} from './neutral.mjs';
import {minion,hasType} from './pirate-cards.mjs';
import {gemsOn,gained,bonusKeys} from './quilboar.mjs';
import {pick,shuffled} from './rules.mjs';
import {consume} from './demons.mjs';
import {isDemon} from './demon-cards.mjs';
import {visible} from './undead.mjs';
import {clearShop,fillShop,acquire} from './stock.mjs';
import {gild,entered,bounty} from './piracy.mjs';
import {el} from './elemental-cards.mjs';

const anyTarget=new Set('arrow fort banana chefs bread earth pants evolve stew repair fire defender nature confiscate tides eonar shoal air growthSpell forest water hamul portrait gift gem spellcraft'.split(' '));
const friendly=new Set('roar devour pastry madness earthmother passBoard'.split(' '));
const typed=new Set(['chefs','nature','eonar','hamul']);
export function castOptions(c,v){
  if(c.duos&&!(v.partner||v.paired))return [];
  if(c.tag==='time')return [['mode','now'],['mode','later']];
  const options=c.tag==='forest'?[['mode','all']]:[];
  const zones=c.tag==='passShop'?['shop']:friendly.has(c.tag)?['board']:anyTarget.has(c.tag)||c.tag==='ritual'?['board','shop']:null;
  if(!zones)return [[]];
  for(const z of zones)v[z].forEach((u,j)=>{
    if(!minion(u)||typed.has(c.tag)&&!types(u).length)return;
    if(c.tag==='ritual'&&!hasType(u,'亡灵')||['madness','pastry'].includes(c.tag)&&!isDemon(u))return;
    if(c.tag==='evolve'&&u.tier>=6||c.tag==='earthmother'&&(u.tier>4||u.golden)||c.tag==='passBoard'&&u.golden)return;
    options.push([z,j]);
  });
  return options;
}
export function takeShop(p,c){
  p.shop[p.shop.indexOf(c)]=null;delete c.shopPrice;delete c.discount;delete c.extra;
  return c;
}
export function receive(p,c,r,stock,log){
  if(!c)return;
  if(c.requiresTribe&&!stock.active.includes(c.requiresTribe)||c.duos&&!p.partner)return;
  if(p.hand.length>=10){stock.put(c);log({type:'hand-full',card:c.name});return;}
  const e=acquire(p,c,()=>entered(p.board,r));if(e)log(e);
}
export function sellUnit(p,c,r,stock,enqueue,log){
  p.board.splice(p.board.indexOf(c),1);stock.put(c);
  if(powerOf(p)==='gallywix')p.nextGold=(p.nextGold??0)+1;
  const m=c.golden?2:1;p.gold+=c.tag==='turtle'&&p.lastBattle==='loss'?5*m:1;
  for(const u of p.board)if(u.tag==='wrathguard'){const q=p.fodderQueue??=[];q[0]=(q[0]??0)+(u.golden?2:1);}
  if(c.tag==='scout')enqueue('tier:'+(c.scoutTier??1),m);
  if(c.tag==='seller'||c.tag==='thunderKnight')for(let i=0;i<m;i++)
    receive(p,{...(c.tag==='seller'?el.droplet:spell.channel)},r,stock,log);
  if(c.tag==='pursuer'){clearShop(p,stock);fillShop(p,stock,r);if(stock.active.includes('海盗'))
    for(let i=0;i<2*m;i++)p.shop.push({...bounty(r),shopPrice:1,extra:true});}
  if(['fireBaller','frostBaller'].includes(c.tag)){
    const n=m*(1+(p.ballerPower??0));for(const x of p.board)x[c.tag==='fireBaller'?'atk':'hp']+=n;
    p.ballerPower=(p.ballerPower??0)+m;
  }
  log({type:'sold',card:c.name});
}
export function loseHealth(p,n){
  const armor=Math.min(n,p.armor??0);if(armor)p.armor-=armor;p.hp-=n-armor;
}
export function startSpells(p,turn){
  delete p.stonePowers;
  p.gold+=(p.nextGold??0)+(p.bets??0)*(p.lastBattle==='win'?3:p.lastBattle==='draw'?1:0);
  delete p.nextGold;delete p.bets;
  p.hand=p.hand.filter(c=>!(c.tag==='spellcraft'&&c.expires<=turn));
  for(const c of [...p.board,...p.hand,...p.shop].filter(minion)){
    if(c.craftAtk||c.craftHp){c.atk-=c.craftAtk??0;c.hp=Math.max(1,c.hp-(c.craftHp??0));delete c.craftAtk;delete c.craftHp;}
    if(c.bread){if(p.lastBattle==='win')for(const [a,h] of c.bread){c.atk+=a;c.hp+=h;}delete c.bread;}
  }
  for(const [a,h] of p.nextBoardBuffs??[])for(const c of p.board){c.atk+=a;c.hp+=h;}
  delete p.nextBoardBuffs;
}
export function endSpells(p,sources=p.board){
  for(const c of sources){c.atk+=c.endAtk??0;c.hp+=c.endHp??0;}
}
export const displayed=(p,c)=>visible(c,p.undeadAtk,p.damageTaken,p.beastBonus,p.astralSummons);
export function setStats(p,c,a,h){
  const old=displayed(p,c);c.atk+=a-old.atk;c.hp+=h-old.hp;
  delete c.bloodAtk;delete c.bloodHp;delete c.craftAtk;delete c.craftHp;
}
const bump=(o,k,n)=>{o[k]=(o[k]??0)+n;};
const boardBuff=(p,a,h)=>{for(const u of p.board)spellBuff(p,u,a,h);};
function keyword(ctx,u,k,temporary=false){
  const fresh=!kw(u,k)&&!u.tempKeys?.includes(k);
  if(temporary){if(fresh)(u.tempKeys??=[]).push(k);}else u[k==='shield'?'divine':k]=true;
  if(fresh)gained(ctx,u,[k]);
}
const elemental={earth:[3,'taunt'],fire:[4,'reborn'],air:[5,'wind'],water:[6,'shield']};
export function resolveSpell(c,target,zone,mode,{ctx,stock,enqueue,randomCast,turn,log}){
  const {p,r}=ctx,tag=c.tag,bs=p.board,shop=()=>p.shop.filter(minion);
  const buff=(u,a,h)=>spellBuff(p,u,a,h),give=x=>receive(p,x,r,stock,log);
  const draw=fn=>stock.draw(x=>x.tier<=p.tier&&fn(x),r);
  const matches=(u,ts)=>types(u).some(t=>ts.includes(t));
  const refresh=opts=>{clearShop(p,stock);fillShop(p,stock,r,{refresh:true,log,...opts});};
  const group=()=>p[zone].filter(minion);
  if(elemental[tag]){const [n,k]=elemental[tag];buff(target,n,n);if(hasType(target,'元素'))keyword(ctx,target,k,true);return;}
  switch(tag){
    case 'arrow':buff(target,4,0);break;
    case 'banana':buff(target,2,2);break;
    case 'coin':case 'dig':p.gold++;break;
    case 'recruitOne':give(draw(x=>x.tier===1));break;
    case 'lasso':if(shop().length)give(takeShop(p,pick(shop(),r)));break;
    case 'apple':for(const u of shop())buff(u,1,2);break;
    case 'seedling':enqueue('tier:1');break;
    case 'oil':bump(p,'capBonus',1);break;
    case 'hasty':bump(p,'freeRolls',2);break;
    case 'chefs':give(draw(u=>u.name!==target.name&&matches(u,types(target))));break;
    case 'chrono':enqueue('chrono');break;
    case 'stormwind':for(const u of shuffled(bs,r).slice(0,4))buff(u,1,2);break;
    case 'bread':buff(target,2,3);(target.bread??=[]).push([4+spellBonus(p,'spellAtk'),6+spellBonus(p,'spellHp')]);break;
    case 'investment':bump(p,'nextGold',2);break;
    case 'roar':bump(target,'endAtk',3);bump(target,'endHp',3);break;
    case 'overconfidence':bump(p,'bets',1);break;
    case 'pants':{
      buff(target,1,2);
      if(kw(target,'taunt')||target.tempKeys?.includes('taunt')){target.taunt=false;target.tempKeys=target.tempKeys?.filter(k=>k!=='taunt');}
      else keyword(ctx,target,'taunt');break;
    }
    case 'scope':enqueue('majority');break;
    case 'ring':boardBuff(p,1,1);break;
    case 'evolve':{
      const x=stock.draw(u=>u.tier===target.tier+1,r);if(!x)break;
      const old=displayed(p,target);setStats(p,x,old.atk,old.hp);
      p[zone][p[zone].indexOf(target)]=x;stock.put(target);break;
    }
    case 'time':if(mode==='now')boardBuff(p,2,2);else for(let i=0;i<2;i++)(p.nextBoardBuffs??=[]).push([2+spellBonus(p,'spellAtk'),2+spellBonus(p,'spellHp')]);break;
    case 'passShop':receive(p.partner,takeShop(p,target),r,stock,log);break;
    case 'stew':for(let i=0,n=1+bonusKeys(bs).length;i<n;i++)buff(target,1,1);break;
    case 'repair':buff(target,4,8);break;
    case 'defender':buff(target,7,7);keyword(ctx,target,'taunt');break;
    case 'nature':for(const u of [...bs,...shop()])if(matches(u,types(target)))buff(u,2,1);break;
    case 'tea':for(const u of menagerie(bs,r))buff(u,3,3);break;
    case 'conch':{const x=draw(u=>hasType(u,'鱼人'));if(x){const copy={...x,stockCopies:0};give(x);give(copy);}break;}
    case 'sushi':for(let i=0;i<3;i++)give({...pick(CRAFTS,r),expires:turn+1});break;
    case 'confiscate':{
      gemsOn(ctx,c,[target],3);const row=group(),i=row.indexOf(target);
      for(const x of [row[i-1],row[i+1]].filter(Boolean)){const a=x.bloodAtk??0,h=x.bloodHp??0;
        x.atk-=a;x.hp-=h;target.atk+=a;target.hp+=h;bump(target,'bloodAtk',a);bump(target,'bloodHp',h);
        delete x.bloodAtk;delete x.bloodHp;}break;
    }
    case 'temperature':for(const u of BOWLERS)give({...u,stockCopies:0});break;
    case 'tides':for(let i=0;i<(hasType(target,'纳迦')?4:2);i++)buff(target,1,1);break;
    case 'sanctuary':for(const u of bs)if(kw(u,'shield')||u.tempKeys?.includes('shield'))buff(u,4,0);break;
    case 'eastwind':(p.windBuffs??=[]).push([6+spellBonus(p,'spellAtk'),6+spellBonus(p,'spellHp')]);break;
    case 'eonar':{const ts=types(target),a=3+spellBonus(p,'spellAtk'),h=3+spellBonus(p,'spellHp');
      (p.tribeShopBuffs??=[]).push({ts:[...ts],a,h});for(const u of shop())if(matches(u,ts)){u.atk+=a;u.hp+=h;}break;}
    case 'shoal':buff(target,2,2);for(const u of bs)if(hasType(u,'鱼人'))buff(u,2,2);break;
    case 'forge':for(let i=0;i<3;i++)give({...spell.arrow});break;
    case 'growthSpell':for(let i=0;i<2;i++)randomCast(target);break;
    case 'goldrinn':bump(p,'beastBonus',1);break;
    case 'devour':{const {atk,hp}=displayed(p,target);sellUnit(p,target,r,stock,enqueue,log);if(bs.length)buff(pick(bs,r),atk,hp);break;}
    case 'identity':if(p.heroes!==false)enqueue('heroPower');break;
    case 'armor':p.armor=5;break;
    case 'topShelf':refresh({onlySpells:true});break;
    case 'upperHand':case 'nozdormu':case 'share':(p.combatSpells??=[]).push(tag);break;
    case 'headhunt':case 'corpseOrder':case 'bundle':case 'ascend':enqueue(tag);break;
    case 'pastry':for(let i=0;i<3;i++)consume(ctx,stock,target);break;
    case 'forest':if(mode==='all')boardBuff(p,2,2);else for(let i=0;i<2;i++)buff(target,6,6);break;
    case 'passBoard':p.board.splice(p.board.indexOf(target),1);receive(p.partner,target,r,stock,log);break;
    case 'goldRush':case 'queen':{const gold=tag==='goldRush',a=gold?3:2,h=gold?2:3;
      boardBuff(p,a,h);for(const x of bs)if(gold?x.golden:hasType(x,'纳迦'))buff(x,a,h);break;}
    case 'corruptCoin':p.gold+=2;break;
    case 'channel':for(const tag of ['earth','fire','air','water'])give({...spell[tag]});break;
    case 'earthmother':gild(target);break;
    case 'hamul':refresh({tribes:types(target)});break;
    case 'portrait':setStats(p,target,20,20);break;
    case 'azerite':boardBuff(p,2,2);boardBuff(p,2,2);break;
    case 'dragonstorm':for(const x of bs)if(hasType(x,'龙')){bump(x,'endAtk',2);bump(x,'endHp',2);}break;
    case 'gift':keyword(ctx,target,'shield');break;
    case 'cutlery':for(let i=0,n=1+new Set(bs.flatMap(types)).size;i<n;i++)boardBuff(p,3,3);break;
    case 'spellcraft':{
      const a=c.id==='BG26_501t'?p.tier:c.a+(c.id==='BG26_502t'?(p.blues??0):0);
      const h=c.id==='BG26_501t'?p.tier:c.h+(c.id==='BG26_502t'?(p.blues??0):0);
      target.atk+=a;target.hp+=h;bump(target,'craftAtk',a);bump(target,'craftHp',h);
      if(c.id==='BG26_502t')bump(p,'blues',1);if(c.key)keyword(ctx,target,c.key,true);break;
    }
    default:throw Error('Missing spell effect: '+c.name);
  }
}
