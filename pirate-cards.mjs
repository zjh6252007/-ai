import {readFileSync} from 'node:fs';
export const LIST=JSON.parse(readFileSync(new URL('./pirate37.json',import.meta.url),'utf8'));
export const PIRATES=LIST.map(({id,name,tier,atk,hp,tag,tribes,goldId})=>({id,name,tier,atk,hp,tag,tribes,tribe:'海盗',goldId,
  ...(tag==='goldrunner'?{divine:true}:{}),...(tag==='crew'?{taunt:true,buyCost:2}:{})}));
import {spell,SPELLS} from './spell-cards.mjs';
export const BOUNTIES=SPELLS.filter(c=>c.bounty), TOUCH=spell.touch;
export const isChest=c=>c?.id==='BG36_520t';
export const CHEST={id:'BG36_520t',name:'上锁宝箱',kind:'chest',left:5,stockCopies:0};
export const hasType=(u,t)=>u?.tribes?.includes(t)||u?.tribe===t;
export const pirate=u=>hasType(u,'海盗');
export const minion=u=>!!u && u.kind!=='spell' && !isChest(u);
