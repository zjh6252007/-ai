import {rng,shuffled} from './rules.mjs';
import {TRIBES} from './neutral.mjs';
export const eligible=Object.freeze(TRIBES.filter(t=>t!=='纳迦'));
export const drawTribes=seed=>shuffled(eligible,rng((seed^0x716fec31)>>>0)).slice(0,5);
// Conditional five-tribe lobby; the ordinary sampler remains untouched.
export const drawWithUndead=seed=>['亡灵',...shuffled(eligible.filter(t=>t!=='亡灵'),rng((seed^0x716fec31)>>>0)).slice(0,4)];
export const UNDEAD_LOBBY='five-no-naga-undead';
export function samplerFor(mode){
 if(mode===UNDEAD_LOBBY)return drawWithUndead;
 if(mode==='five-no-naga')return drawTribes;
 throw Error('Unknown sample lobby: '+mode);
}
