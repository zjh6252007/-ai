import {readFileSync} from 'node:fs';

const rows=JSON.parse(readFileSync(new URL('./mech37.json',import.meta.url),'utf8'));
export const mechCards=rows.map(c=>({...c,tribe:'机械',
  ...(c.tag==='prosthetic'?{tribes:['亡灵','机械']}:{}),
  ...(c.tag==='microbot'?{kind:'token',stockCopies:0}:{})}));
export const MECHS=mechCards.filter(c=>c.kind!=='token');
export const mech=Object.fromEntries(mechCards.map(c=>[c.tag,c]));
export const isMech=c=>c?.tribe==='机械'||!!c?.tribes?.includes('机械');
export const canMagnet=(donor,host)=>!!donor.magnetic&&(isMech(host)||
  donor.tag==='prosthetic'&&(host?.tribe==='亡灵'||host?.tribes?.includes('亡灵')));

// Each magnetic enchantment keeps its own normal/golden text and counters.
export function sources(host,tag){
  return [...(host.tag===tag?[host]:[]),...(host.modules??[]).filter(m=>m.tag===tag)];
}
export function power(host,tag){
  let n=host.tag===tag?(host.golden?2:1):0;
  if(host.modules)for(const m of host.modules)if(m.tag===tag)n+=m.golden?2:1;
  return n;
}
export const astralBonus=(u,count)=>sources(u,'astral').reduce((a,s)=>a+Math.max(0,count-Number(!!s.astralCounted))*(s.golden?2:1),0);
export function summonedMech(tag,golden=false){
  const c=mech[tag],n=golden?2:1;return {...c,golden,atk:c.atk*n,hp:c.hp*n,stockCopies:0};
}
