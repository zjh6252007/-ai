import {readFileSync} from 'node:fs';
import {el} from './elemental-cards.mjs';

// A single catalogue is shared by all shops, discoveries and random casts.
export const SPELLS=JSON.parse(readFileSync(new URL('./tavern-spells37.json',import.meta.url),'utf8')).map(c=>Object.freeze({...c,kind:'spell'}));
export const spell=Object.fromEntries(SPELLS.map(c=>[c.tag,c]));
export const spellById=new Map(SPELLS.map(c=>[c.id,c]));
export function eligibleSpell(c,active,paired=false){
  return c.tier<=6&&(!c.requiresTribe||active.includes(c.requiresTribe))&&(!c.duos||paired);
}
export const BOWLERS=[el.fireBaller,el.frostBaller];
// Spellcraft tokens are not Tavern spells. Unused tokens and temporary enchantments expire.
export const CRAFTS=[
  ['BG23_000t','迷你三叉戟',2,0],['BG23_004t','钓客的诱饵',2,6,'taunt'],
  ['BG23_008t','闪鳞头冠',0,0,'shield'],['BG26_171t','游就对了',3,4,'stealth'],
  ['BG26_501t','精彩即兴',0,0],['BG26_502t','深沉蓝调',2,2]
].map(([id,name,a,h,key])=>({id,name,a,h,key,tag:'spellcraft',kind:'spell',tavern:false,cost:0}));
export const BATTLECRIES=new Set('deathswarmer gargoyle maw blaster ballad wreck grounds robber reef performer herder geomancer adventurer champion labassistant percussionist puptrainer sargeras sanders ra dune tavernTempest blazingDjinn fireDancer rescueBot scrapmech alleycat youngMukla wolfCub synth reverb firescale drakeCaregiver blueChroma greenChroma blackChroma bronzeChroma redChroma'.split(' '));
