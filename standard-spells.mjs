// Standard profile only. Evaluate a small set of spells, not every spell as a generic buff.
import {body,isShopMinion,recruitChoice} from './curve-buyer.mjs';
import {price} from './undead.mjs';
import {owned} from './stock.mjs';
import {kw,types} from './neutral.mjs';

const buyBuff=new Set(['arrow','fort','banana','bread','repair']);
const buff=new Set([...buyBuff,'gem','spellcraft','fire','earth','air','water','stew','roar']);
const backline=new Set(['brann','titus','drakkari','weaver','scaretaker','shade','conductor','colossus']);
const choose=(action,reason)=>({action,reason});
const keep=c=>Math.log2(1+body(c))+(c.tier??1)*.7+Number(!!c.golden)*3;
function targetScore(c,tag){
 const shield=kw(c,'shield'),wind=kw(c,'wind'),taunt=kw(c,'taunt');
 if(tag==='ritual')return (c.rituals??0)*5+Number(taunt)*4+Number(!!c.reborn)*2-Math.log2(1+c.hp);
 const attack=tag==='arrow'?3:1;
 const combo=attack*(Number(shield)*1.5+Number(wind)*2+Number(c.tag==='cleave')*2)-Number(tag==='arrow'&&!!c.venom)*5;
 const tank=tag==='fort'?(c.reborn||taunt?3:0)-(backline.has(c.tag)&&!taunt?15:0):0;
 const tribal=['fire','earth','air','water'].includes(tag)&&types(c).includes('元素')?5:0;
 return keep(c)+combo+tank+tribal;
}
const best=xs=>xs.reduce((a,b)=>!a||b.score>a.score?b:a,null);
function betterBody(v,c){
 if(!isShopMinion(c))return false;
 if(v.board.length<7||(!c.golden&&owned(v,c)>=2))return true;
 return v.board.some(u=>!u.golden&&owned(v,u)<2&&((c.tier??1)>(u.tier??1)||((c.tier??1)===(u.tier??1)&&body(c)>body(u))));
}
export function standardRecruit(v,legal,levelReason){
 const generic=ls=>recruitChoice(v,ls,{levelReason,priorityReason:'按原购买逻辑：三连、星级、攻血和'});
 if(v.discover.length||levelReason&&legal.includes('level'))return generic(legal);
 const casts=legal.filter(s=>s.startsWith('cast:')).map(action=>{const [,i,zone,slot]=action.split(':');return {action,card:v.hand[+i],zone,slot:+slot};});
 const coins=casts.filter(x=>x.card.tag==='coin'&&!x.zone),available=v.gold+coins.length;
 const canTopUp=coins.length&&levelReason&&v.tier<6&&v.gold<v.cost&&available>=v.cost;
 if(canTopUp)return choose(coins[0].action,'兑现酒馆币，补足本回合应升本的差额');
 const playable=[],plain=[];
 for(const x of casts){
  const {card,zone,slot,action}=x;if(card.tag==='coin')continue; // bank across turns; no unconditional cash-out
  if(buff.has(card.tag)||card.tag==='ritual'){
   if(zone==='board'&&v.board[slot]){
    const score=targetScore(v.board[slot],card.tag);
    if(card.tag!=='fort'||score>=0)playable.push({action,score});
   }
  }else plain.push(action); // unrelated generated effects retain the existing fallback
 }
 const bestCast=best(playable);
 const filtered=legal.filter(a=>!a.startsWith('cast:')||a===bestCast?.action||(!bestCast&&plain.includes(a)));
 const ordinary=generic(filtered);
 if(ordinary.action===bestCast?.action)return choose(ordinary.action,'把增益给最适合保留且能利用效果的友方随从');
 if(['play','sell','cast','discover'].includes(ordinary.action?.split(':')[0]))return ordinary;
 const buys=legal.filter(s=>s.startsWith('buy:')).map(action=>({action,c:v.shop[+action.slice(4)]}));
 if(buys.some(x=>betterBody(v,x.c)))return ordinary;
 if(coins.length&&v.hand.length<=10&&v.shop.some(c=>isShopMinion(c)&&betterBody(v,c)&&price(c)>v.gold&&price(c)<=available))
  return choose(coins[0].action,'兑现酒馆币，补足能上阵随从的差额');
 if(v.hand.length<10){
  const plans=[];
  for(const {action,c} of buys){
   if(c?.kind!=='spell'||!buyBuff.has(c.tag))continue;
   const target=best(v.board.map(u=>({score:targetScore(u,c.tag)})));
   if(!target||target.score<0)continue;
   const gain=({arrow:4,fort:3,banana:4,bread:5,repair:12})[c.tag];
   plans.push({action,score:(gain+target.score*.35)/Math.max(1,price(c))});
  }
  const buy=best(plans);if(buy)return choose(buy.action,'没有值得替换或可负担的随从，购买有友方目标的增益法术');
  const bank=buys.find(x=>x.c?.tag==='coin'&&price(x.c)<=1);
  if(bank&&v.hand.length<9&&(price(bank.c)===0||v.gold===1))return choose(bank.action,'把余钱存为酒馆币，留给以后有用的购买或升本');
 }
 return ordinary;
}
