import fs from 'node:fs';
import {elementKeywords} from './elementals.mjs';
import {types,kw,KEYS,grant,mult} from './neutral.mjs';
export const QLIST=JSON.parse(fs.readFileSync(new URL('./quilboar37.json',import.meta.url),'utf8'));
export const QUILBOARS=QLIST.map(({id,name,tier,atk,hp,tag,goldId})=>({id,name,tier,atk,hp,tag,goldId,tribe:'野猪人',...(['bonker','shaman'].includes(tag)?{wind:true}:{}),...(tag==='roogug'?{divine:true}:{})}));
export const GEM_BASE={id:'BG20_GEM',name:'鲜血宝石',kind:'spell',tag:'gem',cost:0,tavern:false};
export const GEM_REBORN={...GEM_BASE,id:'BG20_GEM_Reborn',gemKey:'reborn'};
export const GOLEM={id:'BG30_MagicItem_442t',name:'鲜血魔像',tier:1,kind:'token',tag:'blood-golem',atk:1,hp:1,stockCopies:0};
export const isBoar=c=>types(c).includes('野猪人');
export const RALLY=new Set(['bandit','comeback','shot','ra','camper','bonker','vine','gemsmith','prison','azureWhelp','timeMount','obsidian']);
export const bonusKeys=units=>KEYS.filter(k=>units.some(c=>kw(c,k)||c.tempKeys?.includes(k)));
export const gemPower=p=>[1+(p.gemAtk??0),1+(p.gemHp??0)];
export function improve(ctx,source,a,h){
 ctx.p.gemAtk=(ctx.p.gemAtk??0)+a;ctx.p.gemHp=(ctx.p.gemHp??0)+h;
 ctx.log('gem-power',source,{power:gemPower(ctx.p)});
}
export function spellOnWitch(ctx,c){
 if(c.tag!=='witch'||c.missionDone||!ctx.live().includes(c))return;
 ctx.set(c,'progress',(c.progress??0)+1);
 if(c.progress===8){ctx.set(c,'missionDone',true);improve(ctx,c,2*mult(c),3*mult(c));}
}
export function gained(ctx,target,keys){
 if(!keys.length||!ctx.live().includes(target))return;
 ctx.keepKeys?.(target,keys);
 ctx.log('keyword-gain',target,{keys});
 elementKeywords(ctx,target,keys);
 for(const _ of keys)for(const u of ctx.live().filter(x=>x.tag==='earthpriest'))gemsOn(ctx,u,ctx.live(),2*mult(u));
}
// Count each application separately: gem eight can upgrade the next gem in this batch.
export function gemsOn(ctx,source,targets,n=1,{permanent=false,key=null}={}){
 for(const c of targets)for(let i=0;i<n;i++){
  const [a,h]=gemPower(ctx.p);ctx.buff(c,a,h,permanent);
  if(!ctx.combat||permanent){ctx.set(c,'bloodAtk',(c.bloodAtk??0)+a);ctx.set(c,'bloodHp',(c.bloodHp??0)+h);}
  ctx.log('blood-gem',source,{target:c.name,atk:a,hp:h,permanent:!ctx.combat||permanent});
  spellOnWitch(ctx,c);
  if(key&&isBoar(c)){const fresh=!kw(c,key)&&!c.tempKeys?.includes(key);if(key==='shield'&&!ctx.combat)c.divine=true;else c[key]=true;if(fresh)gained(ctx,c,[key]);}
  if(c.tag==='roogug'&&ctx.live().includes(c)){const others=ctx.live().filter(v=>v.tag!=='roogug');
   if(others.length)gemsOn(ctx,c,[others[Math.floor(ctx.r()*others.length)]],mult(c));}
 }
}
export function giveGems(ctx,u,n,template=GEM_BASE){for(let i=0;i<n;i++)ctx.give({...template},u,'gem-gain');}
export function boarCry(ctx,u,target){
 const m=mult(u);
 if(u.tag==='geomancer')giveGems(ctx,u,2*m);
 if(u.tag==='champion')improve(ctx,u,m,m);
 if(u.tag==='adventurer'&&target&&isBoar(target)&&ctx.live().includes(target))gemsOn(ctx,u,[target],(2+bonusKeys(ctx.live()).length)*m);
}
export function boarDeath(ctx,u){
 const m=mult(u);
 if(u.tag==='piper')improve(ctx,u,m,0);
 if(u.tag==='champion')improve(ctx,u,m,m);
 if(u.tag==='piggies')gemsOn(ctx,u,ctx.live().filter(isBoar),3*m);
}
export function boarEnd(ctx,sources=ctx.live()){
 for(const u of sources){
  if(u.tag==='rebornfarmer')giveGems(ctx,u,mult(u),GEM_REBORN);
  if(u.tag==='shaman')for(let i=0,n=1+bonusKeys([u]).length;i<n;i++)gemsOn(ctx,u,ctx.live(),mult(u));
 }
}
export function boarRally(ctx,u){
 const m=mult(u);
 if(u.tag==='gemsmith')improve(ctx,u,m,m);
 if(u.tag==='camper')gemsOn(ctx,u,[u],m);
 if(u.tag==='vine')gemsOn(ctx,u,[u],4*m,{permanent:true});
 if(u.tag==='bonker')gemsOn(ctx,u,ctx.live().filter(c=>c!==u),m);
}
export function warlords(ctx,u){if(RALLY.has(u.tag))for(const w of ctx.live().filter(c=>c.tag==='warlord'))gemsOn(ctx,w,ctx.live(),3*mult(w));}
export function bruteSpend(p,n,r,log,context){
 const ctx=context??{p,r,combat:false,live:()=>p.board,buff(c,a,h){c.atk+=a;c.hp+=h;},set(c,k,v){c[k]=v;},give(c){if(p.hand.length<10)p.hand.push(c);},log:(type,u,fields)=>log({type,source:u.name,...fields})};
 for(const c of p.board.filter(u=>u.tag==='brute')){const total=(c.spentProgress??0)+n;c.spentProgress=total%5;
  for(let i=0;i<Math.floor(total/5);i++)gained(ctx,c,grant(c,mult(c),r,true));}
}
