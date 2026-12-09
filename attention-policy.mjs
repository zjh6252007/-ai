// Action-conditioned cross-attention. Only the acting seat's observation enters this module.
// Flat arrays make checkpoints and Adam portable; the first 4096 entries are a v1 linear skip connection.
import {statusOf,isStateMinion,visitState} from './minion-state.mjs';
import {EXTRA,initializeBoard,boardForward,boardBackward} from './board-attention.mjs';
import {rng} from './rules.mjs';
export const ATTENTION='rank-cross-attention-v2';
export const BASE=4096, HEADS=2, KEY_SIZE=4, Q_BUCKETS=256, TOKEN_BUCKETS=512;
const QWIDTH=HEADS*KEY_SIZE, TWIDTH=QWIDTH+HEADS;
export const Q_START=BASE, KV_START=BASE+Q_BUCKETS*QWIDTH, SIZE=KV_START+TOKEN_BUCKETS*TWIDTH;
export const BOARD_ATTENTION='rank-board-self-attention-v3',BOARD_SIZE=SIZE+EXTRA;
export const STATE_ATTENTION='rank-board-state-v4',STATE_BUCKETS=256,STATE_SIZE=BOARD_SIZE+STATE_BUCKETS*TWIDTH;
const STATE_OFFSET=(BOARD_SIZE-KV_START)/TWIDTH; // the board matrices stay at their v3 offsets
function addState(f,key,val){if(val)f.push(STATE_OFFSET+(key==='rituals'?0:1+hash('state/'+key)%(STATE_BUCKETS-1)),val);}
export function initialBoardWeights(seed,parent){
 const w=new Float64Array(BOARD_SIZE);w.set(parent??initialWeights(seed));initializeBoard(w,SIZE,rng((seed^0x1b0452d7)>>>0));return w;
}
const scale=1/Math.sqrt(KEY_SIZE);
export function initialWeights(seed){
 const w=new Float64Array(SIZE),r=rng((seed^0x592fa635)>>>0);
 for(let i=Q_START;i<KV_START;i++)w[i]=(r()-.5)*.4;
 for(let i=KV_START;i<SIZE;i+=TWIDTH)for(let d=0;d<QWIDTH;d++)w[i+d]=(r()-.5)*.4;
 // Values start at zero: warm-start exactly reproduces the old logits. V learns on
 // the first update; then Q and K receive gradients. Fresh models start uniform.
 return w;
}
const buckets=new Map();
function hash(s){let x=buckets.get(s);if(x!==undefined)return x;
 x=2166136261;for(let i=0;i<s.length;i++)x=Math.imul(x^s.charCodeAt(i),16777619);x=(x^(x>>>16))>>>0;buckets.set(s,x);return x;}
const put=(f,s,v=1)=>{if(v)f.push(hash(s)%TOKEN_BUCKETS,v);};
const features=['taunt','divine','shield','reborn','wind','venom','resilient','stealth'];
const stat=n=>Math.min(2,Math.log1p(Math.max(0,n??0))/4);
function cardToken(c,zone,i,len){
 const f=[];put(f,'zone/'+zone);put(f,'slot/'+zone+'/'+i);put(f,'front',Number(i===0));put(f,'back',Number(i===len-1));
 put(f,'id/'+(c.id??c.name));put(f,'kind/'+(c.kind??'minion'));put(f,'tier',(c.tier??0)/7);put(f,'atk',stat(c.atk));put(f,'hp',stat(c.hp));put(f,'golden',Number(!!c.golden));
 for(const t of c.tribes??[c.tribe])if(t)put(f,'tribe/'+t);
 for(const k of features)if(c[k])put(f,'kw/'+k);
 return f;
}
export function stateTokens(v={},offer,chosen,withStates=false){
 const f=[];put(f,'global');put(f,'gold',(v.gold??0)/10);put(f,'level',(v.tier??0)/6);
 put(f,'life',(v.hp??0)/30);put(f,'armor',(v.armor??0)/20);put(f,'turn',Math.min(v.turn??0,30)/15);
 if(v.hero)put(f,'hero/'+v.hero);if(v.power)put(f,'power/'+v.power);for(const t of v.activeTribes??[])put(f,'active/'+t);
 if(withStates)addState(f,'global/undeadAtk',Math.log1p(Math.max(0,v.undeadAtk??0)));
 const tokens=[f];tokens.boardSlots=[]; // original slots, in token order directly after the global token
 for(const zone of ['board','shop','hand','discover']){const cards=v[zone]??[];
  const len=zone==='board'?cards.findLastIndex(Boolean)+1:cards.length;
  cards.forEach((c,i)=>{if(!c)return;const token=cardToken(c,zone,i,len);
   if(withStates&&isStateMinion(c))visitState(statusOf(c,v.turn),(k,n)=>addState(token,k,n));
   if(zone==='board')tokens.boardSlots.push(i);
   if(chosen&&zone==='board'){const pos=chosen.indexOf(i);if(pos>=0)put(token,'placed/'+pos);}
   tokens.push(token);});
 }
 for(const [i,h] of (offer??[]).entries())tokens.push(cardToken(h,'hero-offer',i,offer.length));
 return tokens;
}
const remap=Array.from({length:BASE},(_,i)=>hash('query-feature/'+i)%Q_BUCKETS);
function queryRows(rows,labels){return rows.map((f,i)=>{
 const x=[];for(let j=0;j<f.length;j+=2)x.push(remap[f[j]],f[j+1]);
 if(labels)x.push(hash('action/'+labels[i])%Q_BUCKETS,1);return x;
});}
function project(w,start,width,f){
 const x=new Float64Array(width);for(let i=0;i<f.length;i+=2){const base=start+width*f[i],v=f[i+1];for(let d=0;d<width;d++)x[d]+=v*w[base+d];}return x;
}
function addGradient(trace,start,width,f,g){
 for(let i=0;i<f.length;i+=2){const base=start+width*f[i],v=f[i+1];for(let d=0;d<width;d++)trace[base+d]+=v*g[d];}
}
function softmax(x){let max=-Infinity;for(const v of x)if(v>max)max=v;let z=0;for(let i=0;i<x.length;i++)z+=(x[i]=Math.exp(x[i]-max));for(let i=0;i<x.length;i++)x[i]/=z;return x;}
// Each legal action queries all visible tokens separately; the same Q/K/V parameters
// are reused for draft, recruiting and sequential formation choices.
export function attentionForward(w,rows,tokens,labels,eps){
 const qf=queryRows(rows,labels),qs=qf.map(f=>project(w,Q_START,QWIDTH,f)),kv=tokens.map(f=>project(w,KV_START,TWIDTH,f));
 const n=tokens.boardSlots?.length??0,board=(w.length===BOARD_SIZE||w.length===STATE_SIZE)&&n?boardForward(w,SIZE,kv.slice(1,1+n)):null;
 if(board)board.y.forEach((y,i)=>{kv[1+i]=y;});
 const align=[],means=[],logits=rows.map((f,i)=>{
  const q=qs[i],as=[],ms=[];let score=0;for(let j=0;j<f.length;j+=2)score+=w[f[j]]*f[j+1];
  for(let h=0;h<HEADS;h++){const start=h*KEY_SIZE,weights=new Float64Array(kv.length);
   for(let j=0;j<kv.length;j++){let z=0;for(let d=start;d<start+KEY_SIZE;d++)z+=q[d]*kv[j][d];weights[j]=z*scale;}
   softmax(weights);let mean=0;for(let j=0;j<kv.length;j++)mean+=weights[j]*kv[j][QWIDTH+h];
   as.push(weights);ms.push(mean);score+=mean/HEADS;}
  align.push(as);means.push(ms);return score;
 });
 const soft=softmax(logits.slice()),p=soft.map(x=>(1-eps)*x+eps/soft.length);
 return {logits,soft,p,align,means,qs,kv,qf,tokens,rows,eps,board,w};
}
export function attentionBackward(cache,index,trace){
 const {soft,p,align,means,qs,kv,qf,tokens,rows,eps}=cache;
 const beta=(1-eps)*soft[index]/p[index],dKV=tokens.map(()=>new Float64Array(TWIDTH));
 for(let i=0;i<rows.length;i++){
  const c=beta*(Number(i===index)-soft[i]),f=rows[i],dq=new Float64Array(QWIDTH),q=qs[i];
  for(let j=0;j<f.length;j+=2)trace[f[j]]+=c*f[j+1];
  for(let h=0;h<HEADS;h++)for(let j=0;j<kv.length;j++){
   const a=c*align[i][h][j]/HEADS,k=kv[j],g=dKV[j],v=QWIDTH+h;
   g[v]+=a;const dz=a*(k[v]-means[i][h])*scale;
   for(let d=h*KEY_SIZE;d<(h+1)*KEY_SIZE;d++){dq[d]+=dz*k[d];g[d]+=dz*q[d];}
  }
  addGradient(trace,Q_START,QWIDTH,qf[i],dq);
 }
 if(cache.board){
  const n=cache.board.x.length,dx=boardBackward(cache.w,SIZE,cache.board,dKV.slice(1,1+n),trace);
  dx.forEach((g,i)=>{dKV[i+1]=g;});
 }
 tokens.forEach((f,j)=>addGradient(trace,KV_START,TWIDTH,f,dKV[j]));
}
export function attentionChoice(w,rows,tokens,labels,r,trace,eps){
 if(rows.length===1)return {index:0,prob:1};
 const cache=attentionForward(w,rows,tokens,labels,eps),p=cache.p;
 let i=0,u=r();while(i<p.length-1&&(u-=p[i])>=0)i++;
 if(trace)attentionBackward(cache,i,trace);return {index:i,prob:p[i]};
}
