import {readFileSync} from 'node:fs';

const rows=JSON.parse(readFileSync(new URL('./beast37.json',import.meta.url),'utf8'));
export const beastCards=rows.map(c=>({...c,tribe:'野兽'}));
export const BEASTS=beastCards.filter(c=>c.kind!=='token');
export const beast=Object.fromEntries(beastCards.map(c=>[c.tag,c]));
export const isBeast=c=>c?.tribe==='野兽'||!!c?.tribes?.includes('野兽');
export function generatedBeast(tag,golden=false){
  const c=beast[tag],m=golden?2:1;
  return {...c,golden,atk:c.atk*m,hp:c.hp*m,stockCopies:0};
}
