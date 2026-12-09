import {generatedBeast,isBeast} from './beast-cards.mjs';
import {spell} from './spell-cards.mjs';
import {kw,mult} from './neutral.mjs';
import {gained} from './quilboar.mjs';
import {pick} from './rules.mjs';
import {sevens} from './stock.mjs';

function giveSpell(ctx,src,card,count){
  for(let i=0;i<count;i++)ctx.give({...card},src,'beast-spell');
}
export function beastCry(ctx,u,spawn){
  if(u.tag==='alleycat')spawn(generatedBeast('tabby',!!u.golden),'tabby-summon');
  if(u.tag==='youngMukla')giveSpell(ctx,u,spell.banana,2*mult(u));
  if(u.tag==='wolfCub')giveSpell(ctx,u,spell.goldrinn,mult(u));
}
export function scarabChoice(ctx,src,target,key){
  const m=mult(src);
  ctx.buff(target,(key==='reborn'?1:4)*m,key==='reborn'?m:0,true);
  const fresh=!kw(target,key)&&!target.tempKeys?.includes(key);
  target[key]=true;if(fresh)gained(ctx,target,[key]);
}
export function beastAura(ctx,n){
  ctx.p.beastBonus=(ctx.p.beastBonus??0)+n;
  // In the tavern the aura is projected on read, not written into each card.
  if(ctx.combat)for(const x of ctx.live().filter(isBeast)){
    ctx.buff(x,n,n,false);x.appliedBeastAura=ctx.p.beastBonus;
  }
}
export function hummingbirdStart(ctx,u){
  const n=mult(u);ctx.birdAttack=(ctx.birdAttack??0)+n;
  for(const x of ctx.live().filter(isBeast)){
    ctx.buff(x,n,0,false);x.appliedBirdAura=ctx.birdAttack;
  }
  ctx.log('hummingbird-aura',u,{amount:n});
}
export function beastSummoned(ctx,child){
  const row=ctx.live(),beast=isBeast(child);
  if(ctx.combat&&beast){
    const bird=ctx.birdAttack??0;
    ctx.buff(child,bird-(child.appliedBirdAura??0),0,false);child.appliedBirdAura=bird;
  }
  for(const src of row){
    if(src===child)continue;
    if(beast&&src.tag==='leviathan'){
      const count=src.improvements??0,n=2*mult(src)*(1+count);
      ctx.buff(child,n,0,false);ctx.set(src,'improvements',count+1);
      ctx.log('leviathan-buff',src,{target:child.name,amount:n});
    }
    if(ctx.combat&&src.tag==='kodo'&&child.tag!=='kodo'&&(src.kodoUses??0)<3){
      src.kodoUses=(src.kodoUses??0)+1;
      const m=src.golden?3:2,a=src.atk*m,h=(src.hp+(src.wounds??0))*m;
      ctx.buff(child,a,h,false);ctx.log('kodo-buff',src,{target:child.name,atk:a,hp:h,use:src.kodoUses});
    }
  }
  if(ctx.combat&&beast)for(const src of row)if(src!==child&&src.tag==='slamma'){
    const gain=child.atk*mult(src);ctx.buff(child,gain,0,false);ctx.log('slamma',src,{target:child.name,amount:gain});
  }
}
export const beastRattles=new Set(['manasaber','sewerRat','flyingMonkey','ucha','ghastcoiler','sewerLord','greatWolf']);
export function beastDeath(ctx,u,spawn){
  const m=mult(u);
  switch(u.tag){
    case 'manasaber':for(let i=0;i<2*m;i++)spawn(generatedBeast('cub'),'cub-summon');break;
    case 'sewerRat':spawn(generatedBeast('turtleToken',!!u.golden),'turtle-summon');break;
    case 'flyingMonkey':giveSpell(ctx,u,spell.banana,2*m);break;
    case 'ucha':{
      const monkey=generatedBeast('monkeyToken',!!u.golden);
      monkey.atk=monkey.hp=2*m*(1+(ctx.p.tavernCasts??0));spawn(monkey,'monkey-summon');break;
    }
    case 'ghastcoiler':for(let i=0;i<2*m;i++){const c=ctx.randomRattle();if(c)spawn(c,'coiler-summon');}break;
    case 'sewerLord':for(let i=0;i<2;i++)spawn(generatedBeast('sewerRat',!!u.golden),'rat-summon');break;
    case 'greatWolf':beastAura(ctx,5*m);ctx.log('great-wolf-aura',u,{amount:5*m});break;
  }
}
export function beastRally(ctx,u,triggerLeft){
  if(u.tag==='macaw')triggerLeft(mult(u));
  if(u.tag==='direwolf')giveSpell(ctx,u,spell.goldrinn,mult(u));
  if(u.tag==='gryphon')for(let i=0;i<mult(u);i++){
    const c=ctx.randomBeast();if(c)ctx.give(c,u,'gryphon-gain');
  }
}
export function lotiDamage(ctx,u,amount){
  if(u.tag!=='loti'||u.missionDone||amount<=0)return;
  ctx.set(u,'progress',(u.progress??0)+amount);
  if(u.progress<60)return;
  ctx.set(u,'missionDone',true);
  const pool=sevens(ctx.p.activeTribes);
  for(let i=0;i<mult(u)&&pool.length;i++)ctx.give({...pick(pool,ctx.r),stockCopies:0},u,'loti-seven');
}
export function beastAvenge(ctx,u){
  if(!ctx.combat||u.tag!=='ribbit')return;
  u.avenge=((u.avenge??0)+1)%4;
  if(!u.avenge){
    ctx.p.spellAtk=(ctx.p.spellAtk??0)+mult(u);ctx.p.spellHp=(ctx.p.spellHp??0)+2*mult(u);
    ctx.log('ribbit-avenge',u);
  }
}
