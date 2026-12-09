import {readFileSync} from 'node:fs';
const rows=JSON.parse(readFileSync(new URL('./dragon37.json',import.meta.url),'utf8'));
export const dragonCards=rows.map(c=>({...c,tribe:'龙'}));
export const DRAGONS=dragonCards.filter(c=>c.kind!=='token');
export const chromas=dragonCards.filter(c=>c.kind==='token');
export const isDragon=c=>c?.tribe==='龙'||!!c?.tribes?.includes('龙');

