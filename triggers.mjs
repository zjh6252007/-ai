// Shared dispatch: the recruit/combat adapters supply the board, persistence and summon rules.
import {dragonReward} from './dragons.mjs';
import {boarDeath,gained} from './quilboar.mjs';
import {fillMission} from './neutral.mjs';
import {pick} from './rules.mjs';
import {isUndead,TOMBS,SKELETON,HAND} from './undead.mjs';
import {pirateDeath} from './piracy.mjs';
import {baseOf} from './stock.mjs';
import {demonDeath} from './demons.mjs';
import {mechRattles,mechDeath,mechSummoned} from './mechs.mjs';
import {beastDeath,beastSummoned,beastAvenge,beastRattles} from './beasts.mjs';
import {elementDeath} from './elementals.mjs';
export const multi=u=>u.golden?2:1;
const native=new Set(['scarlet','bonehead','handless','mummifier','corpse','winter','striker','salvager','wreck','mutineer','kangor','leeroy','ra','champion','piper','piggies','bellimp','illusionist','shadowdancer','sargeras','timeMount','firescale','drakeCaregiver']);
for(const tag of ['wavelet','freshwater','fireDancer','gentleDjinn','landUpheaver'])native.add(tag);
export const hasRattle=u=>beastRattles.has(u.tag)||!!u.copiedRattles?.length||native.has(u.tag)||mechRattles.includes(u.tag)||u.modules?.some(s=>mechRattles.includes(s.tag))||u.rituals>0;
export function coilerSpawnFrom(pool,r){
  const eligible=pool.filter(c=>c.tag!=='ghastcoiler'&&hasRattle(c));
  return eligible.length?{...pick(eligible,r),stockCopies:0}:null;
}
export function rebornOf(u){
  const c=baseOf(u);if(!c)throw Error('No Reborn template: '+u.name);
  return {...c,golden:!!u.golden,atk:c.atk*multi(u),hp:1,reborn:false,stockCopies:0};
}
export function summoned(ctx,card,overflow){
  let paid=false;
  if(!overflow){mechSummoned(ctx,card);beastSummoned(ctx,card);fillMission(ctx);}
  const board=ctx.live();
  for(const u of board){const n=multi(u);
    if(u.tag==='thundering' && u!==card && isUndead(card)){
      paid=overflow;const a=(overflow?6:2)*n;ctx.buff(u,a,a,true);ctx.log('thundering',u,{amount:a,overflow});
    }
    if(overflow && u.tag==='colossus'){paid=true;
      const max=Math.max(...board.map(c=>c.hp)),target=pick(board.filter(c=>c.hp===max),ctx.r);
      ctx.buff(target,10*n,10*n,false);ctx.log('colossus',u,{target:target.name,amount:10*n});
    }
    if(overflow && u.tag==='crasher'){paid=true;
      for(const v of board)ctx.buff(v,2*n,2*n,true);
      ctx.log('crasher',u,{amount:2*n});
    }
  }
  return paid; // true once per failed summon regardless of the number of payoff minions
}
export function died(ctx,dead){
  for(const u of ctx.live()){
    beastAvenge(ctx,u);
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
  resolveRattle(ctx,u,spawn,u);
  for(const effect of u.copiedRattles??[]){
    // Copy the selected text, not the donor body or its stock. The killer remains the host's.
    resolveRattle(ctx,{...u,...effect,modules:[],rituals:0},spawn,u);
  }
}
function resolveRattle(ctx,u,spawn,owner){
  if(['timeMount','firescale','drakeCaregiver'].includes(u.tag))dragonReward(ctx,u);
  beastDeath(ctx,u,spawn);
  boarDeath(ctx,u);pirateDeath(ctx,u);demonDeath(ctx,u);elementDeath(ctx,u);mechDeath(ctx,u,spawn);
  if(u.tag==='kangor'&&ctx.combat)for(const c of ctx.mechDead.slice(0,2*multi(u)))spawn({...c},'kangor-summon');
  if(u.tag==='ra')for(let i=0;i<multi(u);i++){const c=ctx.six();if(c)ctx.give(c,u,'ra-six');}
  if(u.tag==='leeroy'&&ctx.combat)ctx.killSource(owner);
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
