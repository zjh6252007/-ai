import {rng,shuffled} from './rules.mjs';
import {TRIBES} from './neutral.mjs';
export const eligible=Object.freeze(TRIBES.filter(t=>t!=='纳迦'));
export const drawTribes=seed=>shuffled(eligible,rng((seed^0x716fec31)>>>0)).slice(0,5);
