import {byHero,HEROES,powerOf} from './hero-roster.mjs';
import {shuffled} from './rules.mjs';
import {minion} from './pirate-cards.mjs';
import {kw} from './neutral.mjs';
import {gained} from './quilboar.mjs';
import {fillShop,clearShop} from './stock.mjs';

export function draftHeroes(policies,r,seatR){
 const seats=[],remaining=[...HEROES];
 for(const seat of shuffled(policies.map((_,i)=>i),r)){
   const offer=shuffled(remaining,r).slice(0,2),p=policies[seat];
   const id=p.hero?p.hero(offer,seatR[seat]):offer[0].id;
   if(!offer.some(h=>h.id===id))throw Error('Illegal hero selection');
   remaining.splice(remaining.findIndex(h=>h.id===id),1);
   seats[seat]={seat,policy:p.name,offer:offer.map(h=>h.id),hero:id,initialArmor:byHero.get(id).armor};
 }return seats;
}
export function powerActions(v){
 const id=powerOf(v),cost=byHero.get(id)?.cost;
 if(cost==null||v.gold<cost||v.powerUsed)return [];
 if(id==='toki')return ['power'];
 return (id==='galakrond'?['shop']:['board','shop']).flatMap(z=>v[z].flatMap((c,i)=>
   minion(c)&&(id!=='george'||!kw(c,'shield'))&&(id!=='galakrond'||c.tier<6)?['power:0:'+z+':'+i]:[]));
}
export function usedPower(p,zone,i,context,stock,r,turn,events){
 const id=powerOf(p),info=byHero.get(id),target=p[zone]?.[i],n=2+2*Math.floor((p.heroBuys??0)/4);
 p.powerTurn=turn;p.gold-=info.cost;if(info.cost)context.spendGold(info.cost);
 if(id==='edwin'){context.ctx.buff(target,n,n);events.push({type:'hero-buff',source:info.name,target:target.name,atk:n,hp:n});}
 else if(id==='george'){target.divine=true;if(target.shield===false)target.shield=true;if(zone==='board')gained(context.ctx,target,['shield']);}
 else if(id==='galakrond'){
   p.discover=stock.discover(target.tier+1,r);
   if(p.discover.length){p.choiceKind='galakrond';p.replaceSlot=i;}
   events.push({type:'hero-offer',source:info.name,options:p.discover.map(c=>c.name)});
 }else if(id==='toki'){clearShop(p,stock);fillShop(p,stock,r,{refresh:true,higher:2,log:e=>events.push(e)});}
 events.push({type:'hero-power',source:info.name,skill:info.power,cost:info.cost,target:target?.name});
}
export function bought(p,events){
 const id=powerOf(p);if(id!=='edwin'&&id!=='ragnaros')return;
 p.heroBuys=(p.heroBuys??0)+1;
 if(id==='ragnaros'&&p.heroBuys===12)events.push({type:'sulfuras-unlocked',source:'萨弗拉斯'});
}
export function endHero(p,ctx){
 if(powerOf(p)==='ragnaros'&&p.heroBuys>=12&&p.board.length){
   for(const u of [p.board[0],p.board.at(-1)]){ctx.buff(u,8,8);ctx.log('hero-buff',{name:'萨弗拉斯'},{target:u.name,atk:8,hp:8});}
 }
}
