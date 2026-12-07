import {recruit} from './engine.mjs';
import {rng,COST} from './rules.mjs';
import {Stock,fillShop} from './stock.mjs';
import {gild} from './piracy.mjs';
import {CHEST} from './pirate-cards.mjs';

const seat=()=>({seat:0,hero:'warden',hp:36,tier:2,cost:COST[2],undeadAtk:0,board:[],shop:[],hand:[],discover:[]});
const identity=v=>v.board.map((_,i)=>i);
// Deliberately atypical resources; both demonstrations go through the actual recruitment entry.
export function timerDemo(){
  const p=seat(),s=new Stock();p.capBonus=500;p.hand=[{...CHEST}];
  const r=rng(901);
  return recruit(p,{act:()=>({action:'roll'}),order:identity},10,r,r,true,s,()=>s.verify([p]));
}
// Fix only the shop RNG to repeatedly offer Wealthy Bounty. No free gold or synthetic cards.
export function bountyLoopDemo(){
  const p=seat(),s=new Stock(),r=()=>0.999999;
  p.tier=3;p.cost=COST[3];p.board.push(s.draw(c=>c.tag==='privateer',r));fillShop(p,s,r);
  const ai={act(v,a){const buy=v.shop.findIndex(c=>c?.tag==='bounty4');return {action:a.includes('cast:0')?'cast:0':buy>=0?'buy:'+buy:'roll'};},order:identity};
  return recruit(p,ai,3,r,r,true,s,()=>s.verify([p]));
}
export function chestDemo({drakkari=0}={}){
  const p=seat(),s=new Stock(),r=()=>0.999999;
  p.hand=[s.draw(c=>c.tag==='blaster',r)];const logs=[];
  if(drakkari){const u=s.draw(c=>c.tag==='drakkari',r);if(drakkari===2)gild(u);p.board.push(u);}
  for(let turn=1;turn<=5;turn++){
    const policy={act:(v,a)=>({action:turn===1&&a.includes('play:0')?'play:0':turn===5&&v.tier===2&&a.includes('level')?'level':'end'}),order:identity};
    logs.push(recruit(p,policy,turn,r,r,true,s,()=>s.verify([p])));
    if(logs.at(-1).automatic.some(e=>e.type==='chest-open'))break;
  }
  return logs;
}
