import {readFileSync} from 'node:fs';
import {hasType} from './pirate-cards.mjs';

export const DLIST=JSON.parse(readFileSync(new URL('./demon37.json',import.meta.url),'utf8'));
export const DEMONS=DLIST.map(({id,name,tier,atk,hp,tag,tribes,goldId})=>({
  id,name,tier,atk,hp,tag,tribes,goldId,tribe:'恶魔',
  ...(['hellhound','impemperor','sleepy'].includes(tag)?{resilient:true}:{}),
  ...(['impemperor','shadowdancer'].includes(tag)?{taunt:true}:{})
}));
export const isDemon=c=>hasType(c,'恶魔');
export const FODDER={id:'BG35_150t',goldId:'BG35_150t_G',name:'恶魔饲料',kind:'token',
  tag:'fodder',tier:1,atk:2,hp:2,tribe:'恶魔',stockCopies:0};
import {spell} from './spell-cards.mjs';
export const STAFF=spell.staff,MADNESS=spell.madness;
