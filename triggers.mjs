// Shared dispatch: the recruit/combat adapters supply the board, persistence and summon rules.
import {QUILBOARS,GOLEM,boarDeath,gained} from './quilboar.mjs';
import {NEUTRALS,fillMission} from './neutral.mjs';
import {CARDS,pick} from './rules.mjs';
import {isUndead,UNDEAD,TOMBS,SKELETON,HAND} from './undead.mjs';
import {pirateDeath} from './piracy.mjs';
import {PIRATES} from './pirate-cards.mjs';
const prints=new Map([...CARDS,...UNDEAD,...PIRATES,...NEUTRALS,...QUILBOARS,GOLEM,SKELETON,HAND].map(c=>[c.name,c]));
export const multi=u=>u.golden?2:1;
const native=new Set(['scarlet','bonehead','handless','mummifier','corpse','winter','striker','salvager','wreck','mutineer','kangor','leeroy','ra','champion','piper','piggies']);
export const hasRattle=u=>native.has(u.tag)||u.rituals>0;
export function rebornOf(u){
  const c=prints.get(u.name);if(!c)throw Error('No Reborn template: '+u.name);
  return {...c,golden:!!u.golden,atk:c.atk*multi(u),hp:1,reborn:false,stockCopies:0};
}
export function summoned(ctx,card,overflow){
  if(!overflow)fillMission(ctx);
  const board=ctx.live();
  for(const u of board){const n=multi(u);
    if(u.tag==='thundering' && u!==card && isUndead(card)){
      const a=(overflow?6:2)*n;ctx.buff(u,a,a,true);ctx.log('thundering',u,{amount:a,overflow});
    }
    if(overflow && u.tag==='colossus'){
      const max=Math.max(...board.map(c=>c.hp)),target=pick(board.filter(c=>c.hp===max),ctx.r);
      ctx.buff(target,10*n,10*n,false);ctx.log('colossus',u,{target:target.name,amount:10*n});
    }
    if(overflow && u.tag==='crasher'){
      for(const v of board)ctx.buff(v,2*n,2*n,true);
      ctx.log('crasher',u,{amount:2*n});
    }
  }
}
export function died(ctx,dead){
  for(const u of ctx.live()){
    if(u.tag==='crawler' && !u.missionDone){
      ctx.set(u,'progress',(u.progress??0)+1);
      if(u.progress>=18){ctx.set(u,'missionDone',true);ctx.aura(10*multi(u),u,'mission');}
    }
    if(u.tag==='shade' && hasRattle(dead))ctx.aura(2*multi(u),u,'shade');
    if(u.tag==='striker' && ctx.combat){
      u.avenge=(u.avenge??0)+1;
      if(u.avenge===4){
        u.avenge=0; if(!u.keys?.length)ctx.set(u,'keys',[++ctx.p.keySeq]);
        for(let k=0;k<multi(u);k++){
          const x=ctx.randomUndead();if(!x)break;
          x.strikerKey=u.keys[0];ctx.give(x,u,'avenge-undead');
        }
      }
    }
  }
}
export function deathrattle(ctx,u,spawn){
  boarDeath(ctx,u);pirateDeath(ctx,u);
  if(u.tag==='kangor'&&ctx.combat)for(const c of ctx.mechDead.slice(0,2*multi(u)))spawn({...c},'kangor-summon');
  if(u.tag==='ra')for(let i=0;i<multi(u);i++){const c=ctx.six();if(c)ctx.give(c,u,'ra-six');}
  if(u.tag==='leeroy'&&ctx.combat)ctx.killSource(u);
  const n=multi(u);
  if(u.tag==='scarlet'){
    const a=ctx.live().filter(isUndead);
    if(a.length){const t=pick(a,ctx.r);ctx.buff(t,n,2*n,false);ctx.log('scarlet-buff',u,{target:t.name,attack:n,health:2*n});}
  }
  if(u.tag==='mummifier'){
    let a=ctx.live().filter(x=>x!==u && isUndead(x)&&!x.reborn);
    for(let i=0;i<n&&a.length;i++){const t=pick(a,ctx.r);t.reborn=true;if(!t.tempKeys?.includes('reborn'))gained(ctx,t,['reborn']);ctx.log('grant-reborn',u,{target:t.name});a=a.filter(x=>x!==t);}
  }
  if(u.tag==='corpse')ctx.aura((ctx.combat?2:4)*n,u,'corpse');
  if(u.tag==='winter')for(let i=0;i<n;i++)ctx.give({...TOMBS},u,'winter-spell');
  if(u.tag==='striker' && ctx.combat && u.keys?.length){
    for(const c of ctx.p.hand.filter(c=>u.keys.includes(c.strikerKey)))spawn({...c},'striker-hand');
  }
  if(u.tag==='salvager')for(const c of u.saved??[])spawn({...c},'salvaged-copy');
  if(u.tag==='handless')for(let i=0;i<n;i++)spawn({...HAND},'hand-summon');
  if(u.tag==='bonehead')for(let i=0;i<2*n;i++)spawn({...SKELETON},'bonehead-summon');
  for(let j=0;j<2*(u.rituals??0);j++)spawn({...SKELETON},'ritual-summon');
}
