// Public card state only. Never serialize hidden stock, seat RNG, study labels or internal object references.
const numbers='rituals bloodAtk bloodHp endAtk endHp craftAtk craftHp progress spentProgress avenge improvements scoutTier music ossUses rollsUsed kodoUses wounds shopPrice buyCost discount'.split(' ');
const flags='missionDone magnetic'.split(' ');
const stamps=['usedTurn','rollTurn','ossTurn','unlockTurn','doomTurn'];
const keys=['taunt','shield','reborn','wind','venom','resilient','stealth'];
const publicEffects=xs=>xs.map(m=>{const x={tag:m.tag,golden:!!m.golden};for(const k of [...numbers,...flags])if(m[k]!==undefined)x[k]=m[k];return x;});
export const isStateMinion=c=>!!c&&!['spell','chest','power'].includes(c.kind)&&c.id!=='BG36_520t';
export function statusOf(c,turn){
 const out={};
 for(const k of numbers)if(Number.isFinite(c[k])&&c[k]!==0)out[k]=c[k];
 for(const k of flags)if(c[k])out[k]=true;
 const permanent=keys.filter(k=>k==='shield'?(c.shield??(c.divine||c.tag==='shield')):k==='taunt'?(c.taunt??(c.tag==='taunt')):c[k]);
 if(permanent.length)out.keywords=permanent;if(c.tempKeys?.length)out.temporary=[...c.tempKeys];
 for(const k of stamps)if(c[k]!==undefined)out[k]=c[k];
 if(c.shopPrice===0||c.buyCost===0)out.freeMinion=true;
 if(turn!=null&&c.usedTurn===turn)out.usedThisTurn=true;
 if(c.modules?.length)out.modules=publicEffects(c.modules);
 if(c.copiedRattles?.length)out.copiedRattles=publicEffects(c.copiedRattles);
 if(c.bread?.length)out.bread=c.bread.map(pair=>[...pair]);
 if(c.saved?.length)out.storedMinions=c.saved.map(x=>({name:x.name,atk:x.atk,hp:x.hp,golden:!!x.golden,status:statusOf({...x,saved:undefined},turn)}));
 if(c.keys?.length)out.linkedEffects=c.keys.length;
 return out;
}
export function publicCard(c,turn){
 return {name:c.name,id:c.id??c.name,tier:c.tier,tribes:c.tribes??(c.tribe?[c.tribe]:[]),atk:c.atk,hp:c.hp,golden:!!c.golden,...(c.tag?{effect:c.tag}:{}),...statusOf(c,turn)};
}
// Public numeric/categorical features. Encode effect identities and multiplicity, not internal instance IDs.
export function visitState(s,emit,prefix=''){
 for(const [k,value] of Object.entries(s)){
  const path=prefix+k;
  if(typeof value==='number')emit(path,Math.sign(value)*Math.log1p(Math.abs(value)));
  else if(value===true)emit(path,1);
  else if(typeof value==='string')emit(path+'/'+value,1);
  else if(Array.isArray(value))for(const item of value){
   if(typeof item==='string')emit(path+'/'+item,1);
   else if(Array.isArray(item))item.forEach((v,i)=>emit(path+'/'+i,Math.sign(v)*Math.log1p(Math.abs(v))));
   else if(item&&typeof item==='object')visitState(item,emit,path+'/'+(item.tag??'item')+'/');
  }else if(value&&typeof value==='object')visitState(value,emit,path+'/');
 }
}
export function makeIdentities(){
 let next=0;const ids=new WeakMap();const id=c=>{if(!ids.has(c))ids.set(c,++next);return ids.get(c);};
 return {id,inherit:(from,to)=>ids.set(to,id(from))};
}
export const zones=['board','hand','shop','discover'];
// Lossless delta snapshots: start with an empty map, erase removed IDs then upsert set entries by instance.
export function stateTimeline(){
 let prev=new Map();const frames=[];
 return {frames,save(when,rows,force=false){
  const set=[],removed=[],now=new Map();
  for(const x of rows){const encoded=JSON.stringify(x);now.set(x.instance,encoded);if(prev.get(x.instance)!==encoded)set.push(x);}
  for(const id of prev.keys())if(!now.has(id))removed.push(id);
  if(force||set.length||removed.length)frames.push({...when,set,removed});
  prev=now;
 }};
}
export function recruitRows(p,v,ids){return zones.flatMap(zone=>v[zone].flatMap((c,slot)=>isStateMinion(c)?[{instance:ids.id(p[zone][slot]),zone,slot,...publicCard(c,v.turn)}]:[]));}
export function restoreFrame(frames,index=frames.length-1){
 const current=new Map();for(const f of frames.slice(0,index+1)){for(const id of f.removed)current.delete(id);for(const x of f.set)current.set(x.instance,x);}return [...current.values()].sort((a,b)=>a.zone.localeCompare(b.zone)||a.slot-b.slot);
}
