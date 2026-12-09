import {readFileSync} from 'node:fs';
const rows=JSON.parse(readFileSync(new URL('./elemental37.json',import.meta.url),'utf8'));
export const elementalCards=rows.map(c=>({...c,tribe:'元素',
  ...(c.tag==='cyclone'?{divine:true,wind:true}:{}),
  ...(c.tag==='gentleDjinn'?{taunt:true}:{}),
  ...(c.tag==='surprise'?{divine:true,stockCopies:0}:{}),
  ...(c.tag==='droplet'?{kind:'token',stockCopies:0}:{})}));
export const ELEMENTALS=elementalCards.filter(c=>!['surprise','droplet'].includes(c.tag));
export const el=Object.fromEntries(elementalCards.map(c=>[c.tag,c]));
export const isElemental=c=>c?.tribe==='元素'||c?.tribes?.includes('元素');
