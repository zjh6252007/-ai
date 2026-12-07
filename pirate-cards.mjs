import {readFileSync} from 'node:fs';
export const LIST=JSON.parse(readFileSync(new URL('./pirate37.json',import.meta.url),'utf8'));
export const PIRATES=LIST.map(({id,name,tier,atk,hp,tag,tribes,goldId})=>({id,name,tier,atk,hp,tag,tribes,tribe:'海盗',goldId,
  ...(tag==='goldrunner'?{divine:true}:{}),...(tag==='crew'?{taunt:true,buyCost:2}:{})}));
const spell=(id,name,tier,cost,tag)=>({id,name,tier,cost,tag,kind:'spell'});
export const BOUNTIES=['生命悬赏令','敌对悬赏令','谋私悬赏令','友方悬赏令','财富悬赏令'].map((name,i)=>({...spell('BG33_'+(811+i),name,3,2,'bounty'+i),bounty:true}));
export const TOUCH=spell('BG28_830','点金之触',5,5,'touch');
export const isChest=c=>c?.id==='BG36_520t';
export const CHEST={id:'BG36_520t',name:'上锁宝箱',kind:'chest',left:5,stockCopies:0};
export const hasType=(u,t)=>u?.tribes?.includes(t)||u?.tribe===t;
export const pirate=u=>hasType(u,'海盗');
export const minion=u=>!!u && u.kind!=='spell' && !isChest(u);
