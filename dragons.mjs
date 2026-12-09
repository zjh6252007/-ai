import {chromas,isDragon} from './dragon-cards.mjs';
import {pick} from './rules.mjs';
import {mult,kw} from './neutral.mjs';
import {gained} from './quilboar.mjs';
import {spell,BATTLECRIES} from './spell-cards.mjs';
import {tavernSpells} from './stock.mjs';

const add=(p,k,n)=>{p[k]=(p[k]??0)+n;};
function buffDragons(ctx,a,h,except){for(const c of ctx.live())if(isDragon(c)&&c!==except)ctx.buff(c,a,h,false);}
function give(ctx,u,count,draw){for(let i=0;i<count;i++){const c=draw();if(c)ctx.give({...c},u,'dragon-gain');}}
const pool=ctx=>tavernSpells(ctx.p.tier,ctx.p.activeTribes,!!ctx.p.partner,ctx.p.heroes);
export function dragonReward(ctx,u){
  const m=mult(u);
  if(u.tag==='drakeCaregiver'||u.tag==='twilightDrake')give(ctx,u,m,()=>pick(chromas,ctx.r));
  if(u.tag==='firescale')give(ctx,u,m,()=>spell.ring);
  if(u.tag==='timeMount')give(ctx,u,m,()=>spell.roar);
}
export function dragonCry(ctx,u,target,cast){
  const m=mult(u);
  switch(u.tag){
    case 'synth':buffDragons(ctx,m,m,u);break;
    case 'reverb':if(target)for(let i=0;i<m;i++)cast(spell.roar,'board',ctx.live().indexOf(target));break;
    case 'firescale':case 'drakeCaregiver':dragonReward(ctx,u);break;
    case 'blueChroma':{const cards=pool(ctx).filter(c=>c.cost===2);if(cards.length)give(ctx,u,m,()=>pick(cards,ctx.r));break;}
    case 'greenChroma':buffDragons(ctx,m,3*m,u);break;
    case 'bronzeChroma':buffDragons(ctx,3*m,m,u);break;
    case 'blackChroma':add(ctx.p,'spellHp',m);break;
    case 'redChroma':add(ctx.p,'spellAtk',m);break;
  }
}
export function afterBattlecry(ctx,u){
  if(BATTLECRIES.has(u.tag))for(const k of ctx.live())if(k.tag==='kalecgos')buffDragons(ctx,2*mult(k),2*mult(k));
}
export function dragonEnd(ctx,u){
  const m=mult(u);
  switch(u.tag){
    case 'emeraldrake':ctx.buff(u,m,m,true);break;
    case 'futureFighter':{const q=ctx.p.cryDiscounts??=[];for(let i=0;i<m;i++)q[i]=(q[i]??0)+1;break;}
    case 'twilightDrake':dragonReward(ctx,u);break;
    case 'netherDrake':{const n=2*m*(1+(u.improvements??0));buffDragons(ctx,n,n);add(u,'improvements',1);break;}
    case 'ignition':{const cards=pool(ctx);if(cards.length)give(ctx,u,2*m,()=>pick(cards,ctx.r));break;}
    case 'felDragon':add(ctx.p,'spellAtk',m);add(ctx.p,'spellHp',m);break;
  }
}
export const dragonStarts=new Set(['synth','amberGuardian','runicArcanist','evoker']);
export function dragonStart(ctx,u,castRing){
  const m=mult(u);
  if(u.tag==='synth')buffDragons(ctx,m,m,u);
  if(u.tag==='amberGuardian'){
    const candidates=ctx.live().filter(c=>c!==u&&isDragon(c));
    for(let i=0;i<m&&candidates.length;i++){
      const [c]=candidates.splice(Math.floor(ctx.r()*candidates.length),1);ctx.buff(c,2,2,false);
      if(!kw(c,'shield')){c.shield=true;gained(ctx,c,['shield']);}
    }
  }
  if(u.tag==='runicArcanist')for(let i=0;i<2*m;i++)castRing();
  if(u.tag==='evoker'){const n=2*m*(1+(u.improvements??0));buffDragons(ctx,n,n);}
  ctx.log('dragon-start',u);
}
export function dragonCast(ctx){
  for(const c of ctx.live())if(c.tag==='evoker')ctx.set(c,'improvements',(c.improvements??0)+1);
}
export function dragonMission(ctx,c){
  if(c.tag!=='survivalDrake'||c.missionDone||c.atk<6)return;
  const fresh=!kw(c,'shield');ctx.set(c,'missionDone',true);ctx.set(c,'divine',true);
  if(ctx.combat)c.shield=true;
  if(fresh)gained(ctx,c,['shield']);
  ctx.log('dragon-mission',c);
}
// Evaluate adjacency when an enchantment lands, not when the battle ends.
// A shield being broken / HP being lost is not an enchantment to retain.
export function retention(row,c){
  if(!isDragon(c))return 0;
  const i=row.indexOf(c);if(i<0)return 0;
  return Math.max(c.tag==='tarecgosa'?mult(c):0,...[row[i-1],row[i+1]].map(x=>x?.tag==='poet'?mult(x):0));
}

