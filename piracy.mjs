import {bruteSpend} from './quilboar.mjs';
import {lobby,spellBuff} from './neutral.mjs';
import {CARDS,pick,shuffled} from './rules.mjs';
import {BOUNTIES,TOUCH,CHEST,isChest,pirate,minion,hasType} from './pirate-cards.mjs';
import {baseOf} from './stock.mjs';
const m=u=>u.golden?2:1;
const buff=(u,a,h)=>{u.atk+=a;u.hp+=h;};
export const some=(xs,n,r)=>shuffled(xs,r).slice(0,n);
export function gild(c){
  if(!minion(c)||c.golden)return false;
  const base=baseOf(c);
  if(!base)throw Error('Missing gold template: '+c.name);
  c.stockCopies??=c.kind==='token'||c.tier===7?0:1;
  c.golden=true;c.atk+=base.atk;c.hp+=base.hp;
  if(c.missionDone){delete c.missionDone;c.progress=0;}
  return true;
}
export function entered(board,r){
  for(const p of board.filter(u=>u.tag==='peggy'))for(let k=0;k<m(p);k++){
    const targets=board.filter(x=>x!==p&&pirate(x));if(targets.length)buff(pick(targets,r),2,2);
  }
}
export function give(p,c,r,board=p.board){if(p.hand.length>=10||(c.requiresTribe&&p.activeTribes&&!p.activeTribes.includes(c.requiresTribe)))return false;p.hand.push(c);entered(board,r);return true;}
export const bounty=r=>({...pick(BOUNTIES,r)});
export function advanceChest(p,n,r,board,log){
  const i=p.hand.findIndex(isChest);if(i<0)return;
  const box=p.hand[i];box.left=Math.max(0,box.left-n);
  log({type:'chest-tick',left:box.left,amount:n});
  if(box.left===0){
    // Reward is generated at opening tier. It does not borrow three physical copies from the pool.
    const c={...pick(CARDS.filter(x=>x.tier<=Math.min(6,p.tier)&&lobby(x,p.activeTribes,!!p.partner)),r),stockCopies:0};
    gild(c);p.hand.splice(i,1);give(p,c,r,board);
    log({type:'chest-open',card:c.name,tier:c.tier,openingTier:p.tier,golden:c.golden});
  }
}
export function boxOrAdvance(p,src,r,board,log){
  if(p.hand.some(isChest))advanceChest(p,m(src),r,board,log);
  else log({type:'chest-gain',left:5,fit:give(p,{...CHEST},r,board)});
}
export function spend(p,n,r,log,ctx){
  if(!n)return; bruteSpend(p,n,r,log,ctx);
  p.turnSpent=(p.turnSpent??0)+n;
  for(const u of p.board){
    const limit=u.tag==='courier'?5:u.tag==='rogers'?9:0;if(!limit)continue;
    const total=(u.spentProgress??0)+n;u.spentProgress=total%limit;
    for(let i=0;i<Math.floor(total/limit);i++){
      if(u.tag==='courier')for(const x of p.board.filter(pirate))buff(x,3*m(u),m(u));
      else for(let k=0;k<m(u);k++)give(p,bounty(r),r);
      log({type:'spend-trigger',source:u.name,threshold:limit});
    }
  }
}
export function onPurchase(p,cost){if(cost>2)return;for(const u of p.board.filter(u=>u.tag==='freedom'))for(const x of p.board.filter(pirate))buff(x,4*m(u),4*m(u));}
export function startPirates(p,r){
  p.turnSpent=0;
  for(const u of p.board.filter(u=>u.tag==='haggler'))for(const c of some(p.shop.filter(Boolean),2,r))c.discount=(c.discount??0)+m(u);
}
export function endSurfer(p,u){
  const i=p.board.indexOf(u),a=2*m(u)*(1+p.board.filter(v=>v.golden).length);
  for(const j of [i-1,i+1])if(p.board[j])buff(p.board[j],a,0);
}
export function endPirates(p,r,turn,log,pass=0,{surfers=true}={}){
  for(const u of p.board){
    if(surfers&&u.tag==='surfer')endSurfer(p,u);
    if(u.tag==='cannon'&&!u.missionDone&&u.atk>=7){u.missionDone=true;p.capBonus=(p.capBonus??0)+m(u);log({type:'gold-cap',bonus:p.capBonus});}
  }
  // One tick per distinct end-of-turn trigger (normal Drakkari: 2; golden: 3).
  if(p.lastChestTick!==turn||pass>(p.lastChestPass??0)){p.lastChestTick=turn;p.lastChestPass=pass;advanceChest(p,1,r,p.board,log);}
}
export function playedPirate(p,u,targets,r,log){
  if(u.tag==='goldrunner')gild(u);
  if(u.tag==='blaster')boxOrAdvance(p,u,r,p.board,log);
  if(u.tag==='wreck')for(let k=0;k<m(u);k++)give(p,bounty(r),r);
  if(u.tag==='ballad'&&targets[0])buff(targets[0],0,(2+(p.turnSpent??0))*m(u));
  if(u.tag==='sanders')for(const c of targets)if(c && c!==u && c.tier<=6)gild(c);
}
export function discovered(p){
  for(const u of p.board.filter(x=>x.tag==='hooktusk'))for(const c of p.board.filter(x=>x!==u&&pirate(x))){
    const n=(2+(p.goldPlayed??0))*m(u);buff(c,n,n);}
}
export function onSpell(p,ctx=null){const row=ctx?ctx.live():p.board, apply=ctx?(c,a,h)=>ctx.buff(c,a,h,false):buff;for(const u of row){
  if(u.tag==='hooktail')for(const c of row)apply(c,m(u),0);
  if(u.tag==='captain')for(const c of row.filter(pirate))apply(c,3*m(u),2*m(u));
}}
export function castPirateSpell(p,c,r,stock,after,log,receive,before=()=>{}){
  if(c.tag==='touch'){before();const a=p.shop.filter(x=>minion(x)&&!x.golden);if(a.length)gild(pick(a,r));after();return;}
  if(!c.bounty)throw Error('Invalid pirate spell');
  const reps=Math.max(1,...p.board.filter(x=>x.tag==='privateer').map(x=>x.golden?3:2));
  for(let k=0;k<reps;k++){
    before();
    if(c.tag==='bounty0'||c.tag==='bounty1')for(const u of some(p.board,4,r))spellBuff(p,u,c.tag==='bounty1'?4:0,c.tag==='bounty0'?4:0);
    if(c.tag==='bounty2'&&p.board.length)spellBuff(p,p.board[0],6,6);
    if(c.tag==='bounty3'){
      const counts=new Map();for(const u of p.board)for(const t of u.tribes??[u.tribe])if(t)counts.set(t,(counts.get(t)??0)+1);
      const max=Math.max(...counts.values()),a=[...counts.keys()].filter(t=>counts.get(t)===max),type=a.length?pick(a,r):null;
      if(p.hand.length<10){const card=stock.draw(x=>x.tier<=p.tier&&(!type||hasType(x,type)),r);if(card)receive(card);}
    }
    if(c.tag==='bounty4')p.gold+=2;
    log({type:'bounty-resolve',card:c.name,copy:k+1,total:reps});after();
  }
}
export function pirateDeath(ctx,u){
  if(u.tag==='mutineer')boxOrAdvance(ctx.p,u,ctx.r,ctx.live(),e=>ctx.log(e.type,u,e));
  if(u.tag==='wreck')for(let k=0;k<m(u);k++)ctx.give(bounty(ctx.r),u,'wreck-bounty');
}
export function parrotDamage(ctx,u,amount){
  if(u.tag!=='parrot'||u.missionDone||amount<=0)return;
  ctx.set(u,'progress',(u.progress??0)+amount);
  if(u.progress>=35){ctx.set(u,'missionDone',true);for(let k=0;k<m(u);k++)ctx.give({...TOUCH},u,'parrot-touch');}
}
