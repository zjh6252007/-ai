import {menagerie,mult} from './neutral.mjs';
import {power} from './mech-cards.mjs';
import {hasType} from './pirate-cards.mjs';
import {boarEnd} from './quilboar.mjs';
import {demonEnd} from './demons.mjs';
import {elementEnd} from './elementals.mjs';
import {mechEnd} from './mechs.mjs';
import {endSpells} from './spell-effects.mjs';
import {endSurfer} from './piracy.mjs';
import {dragonEnd} from './dragons.mjs';

const innate=new Set(['musician','surfer','rebornfarmer','shaman','feldrake','tichondrius','waveSurfer','tideWatcher',
  'emeraldrake','futureFighter','twilightDrake','netherDrake','ignition','felDragon']);
export const hasEnd=u=>innate.has(u.tag)||power(u,'growth')||power(u,'lullabot')||power(u,'reinforcement')||u.endAtk||u.endHp;
// Used both by the turn boundary and by Efficient Engineer. The latter isn't a turn
// boundary: targets keep their real neighbours and the hand/chest clock never ticks.
export function endUnit(ctx,stock,u){
  const {p,r}=ctx,one=[u];
  if(u.tag==='musician'){
    const n=(3+(u.music??0))*mult(u),group=menagerie(p.board,r);for(const c of group)ctx.buff(c,n,n,true);
    u.music=(u.music??0)+1;ctx.log('music',u,{amount:n,targets:group.map(c=>c.name)});
  }
  const growth=power(u,'growth');if(growth&&p.board.some(c=>c!==u&&hasType(c,u.tribe)))ctx.buff(u,growth,growth,true);
  endSpells(p,one);boarEnd(ctx,one);demonEnd(ctx,stock,one);elementEnd(ctx,one);mechEnd(ctx,one);
  if(u.tag==='surfer')endSurfer(p,u);
  dragonEnd(ctx,u);
}

