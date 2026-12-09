// Versioned actors share features, terminal rewards and the optimizer; legacy checkpoints retain their policy.
import {ATTENTION,BOARD_ATTENTION,BOARD_SIZE,STATE_ATTENTION,STATE_SIZE,initialBoardWeights,BASE,SIZE,initialWeights,stateTokens,attentionChoice} from './attention-policy.mjs';
import {createHash} from 'node:crypto';
import {RULESET} from './rules.mjs';
import {price} from './undead.mjs';
import {OBJECTIVE,rankReward} from './top4-objective.mjs';
export {rankReward};
export const SCHEMA='rank-selfplay-v1', DIM=BASE, EPS=.06;
const OPS=['end','freeze-end','level','roll','buy','sell','play','cast','activate','discover','power','order'];
const keys=['taunt','divine','reborn','wind','venom','resilient','stealth'];
const tribes=['亡灵','海盗','野猪人','机械','鱼人','野兽','龙'];
const ids=new Map();function hashed(s){let k=ids.get(s);if(k!==undefined)return k;let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
 k=1536+(h>>>0)%(DIM-1536);ids.set(s,k);return k;}
const unit=x=>!!x&&x.kind!=='spell'&&x.kind!=='chest';
const stat=x=>Math.min(2,Math.log1p(Math.max(0,x??0))/4);
const cardID=c=>c.id??c.name;
const put=(f,k,v)=>{if(v)f.push(k,v);};
function facts(v){
 const board=v.board.filter(Boolean),own=new Map(),types=new Map();for(const c of [...board,...v.hand])if(unit(c)&&!c.golden)own.set(c.name,(own.get(c.name)??0)+1);
 for(const c of board)for(const t of c.tribes??[c.tribe])types.set(t,(types.get(t)??0)+1);
 const a=v.shop.filter(unit),ctx=[1,v.gold/10,v.hp/36,v.tier/6,Math.min(v.turn,20)/16,board.length/7,v.hand.length/10,(v.cost??0)/10,
  Number(board.length===7),Number(!board.length),Number(!v.hand.length),Number(v.gold<3),Number(v.gold>=3),Number(v.gold>=6),Number(v.tier<6&&v.gold>=v.cost),
  Number(v.hand.some(unit)),Math.min(1,v.clock?.remainingMs/100000||0),stat(Math.max(0,...a.map(c=>c.atk))),stat(Math.max(0,...a.map(c=>c.hp))),
  a.filter(c=>price(c)<=v.gold).length/7,Number(v.turn<=3),Number(v.turn>=8),Number(board.length<4),Number(v.hp<15),Math.min(3,(v.gemAtk??0)/5)];
 return {own,types,ctx,tavernCasts:v.tavernCasts??0};
}
function describe(f,base,op,c,o,role){if(!c)return;
 put(f,base,1);put(f,base+1,stat(c.atk));put(f,base+2,stat(c.hp));put(f,base+3,(c.tier??0)/7);
 put(f,base+4,Number(!!c.golden));put(f,base+5,Number(c.kind==='spell'));put(f,base+6,Number(c.kind==='chest'));
 put(f,base+7,Math.min(2,o.own.get(c.name)??0)/2);put(f,base+8,Number((o.own.get(c.name)??0)>=2));
 for(let i=0;i<keys.length;i++)put(f,base+9+i,Number(!!c[keys[i]]||c.tag===keys[i]||(keys[i]==='divine'&&c.tag==='shield')));
 let same=0;for(const t of c.tribes??[c.tribe]){const i=tribes.indexOf(t);if(i>=0)put(f,base+16+i,1);
  else if(t==='恶魔'||t==='元素')put(f,hashed(op+'/'+role+'/tribe/'+t),1);
  if(t)same=Math.max(same,o.types.get(t)??0);}
 if(c.tag==='ucha')put(f,hashed(op+'/'+role+'/ucha-spells'),stat(o.tavernCasts));
 put(f,base+23,same/7);put(f,hashed(op+'/'+role+'/'+cardID(c)),1);
}
export function actionFeatures(v,allowed){
 const obs=facts(v);return allowed.map(a=>{const [op,i,zone,j,k]=a.split(':'),index=OPS.indexOf(op);if(index<0)throw Error('unknown legal operation '+op);
  const off=index*128,f=[];for(let n=0;n<obs.ctx.length;n++)put(f,off+n,obs.ctx[n]);
  if(v.power){put(f,hashed(op+'/power/'+v.power),1);put(f,hashed(op+'/armor'),(v.armor??0)/20);put(f,hashed(op+'/progress'),Math.min(v.heroBuys??0,20)/12);put(f,hashed(op+'/nextGold'),(v.nextGold??0)/10);}
  const c=op==='buy'?v.shop[i]:op==='sell'||op==='activate'?v.board[i]:op==='discover'?v.discover[i]:op==='play'||op==='cast'?v.hand[i]:null;
  describe(f,off+32,op,c,obs,'from');if(op==='buy')put(f,off+26,price(c)/5);
  if(zone){put(f,hashed(op+'/zone/'+zone),1);if(zone==='mode')put(f,hashed(op+'/mode/'+j),1);else{
   describe(f,off+60,op,(zone==='magnet'?v.board:v[zone])?.[j],obs,'to');if(k==='reborn'||k==='wind')put(f,hashed(op+'/choice/'+k),1);
   else if(k!==undefined)describe(f,off+90,op,v[zone]?.[k],obs,'to2');}}
  return f;
 });
}
export function distribution(w,rows){const z=rows.map(f=>{let x=0;for(let j=0;j<f.length;j+=2)x+=w[f[j]]*f[j+1];return x;});
 const mx=Math.max(...z);let total=0;for(let i=0;i<z.length;i++){z[i]=Math.exp(z[i]-mx);total+=z[i];}
 const soft=z.map(x=>x/total);return {soft,p:soft.map(x=>(1-EPS)*x+EPS/z.length)};
}
// Exact derivative of log((1-eps)*softmax + eps/|legal|). Trace belongs to ONE seat only.
export function scoreChoice(w,rows,r,trace){if(rows.length===1)return {index:0,prob:1};
 const {soft,p}=distribution(w,rows);let i=0,u=r();while(i<p.length-1&&(u-=p[i])>=0)i++;
 if(trace){const alpha=(1-EPS)*soft[i]/p[i];for(let a=0;a<rows.length;a++){
  const coef=alpha*(Number(a===i)-soft[a]),f=rows[a];for(let j=0;j<f.length;j+=2)trace[f[j]]+=coef*f[j+1];}}
 return {index:i,prob:p[i]};
}
export function newModel(seed=1000,lr=.012){return {schema:SCHEMA,ruleset:RULESET,seed,lr,games:0,w:new Float64Array(DIM),m:new Float64Array(DIM),v:new Float64Array(DIM)};}
export function policySize(schema){if(schema===SCHEMA)return DIM;if(schema===ATTENTION)return SIZE;if(schema===BOARD_ATTENTION)return BOARD_SIZE;if(schema===STATE_ATTENTION)return STATE_SIZE;throw Error('unknown policy architecture: '+schema);}
export function newAttentionModel(seed=1000,lr=.002,parent=null){
 if(parent&&parent.schema!==SCHEMA)throw Error('warm-start requires a linear checkpoint');
 const w=initialWeights(seed);
 if(parent)w.set(parent.w);
 return {schema:ATTENTION,ruleset:RULESET,seed,lr,games:0,w,m:new Float64Array(SIZE),v:new Float64Array(SIZE),
  ...(parent?{parent:{schema:parent.schema,games:parent.games,weightHash:weightHash(parent)}}:{})};
}
export function newBoardModel(seed=1000,lr=.002,parent=null){
 if(parent&&parent.schema!==ATTENTION)throw Error('board warm-start requires a v2 cross-attention checkpoint');
 const w=initialBoardWeights(seed,parent?.w);
 return {schema:BOARD_ATTENTION,ruleset:RULESET,seed,lr,games:0,w,m:new Float64Array(BOARD_SIZE),v:new Float64Array(BOARD_SIZE),
  ...(parent?{parent:{schema:parent.schema,games:parent.games,weightHash:weightHash(parent)}}:{})};
}
export function newStateModel(seed=1000,lr=.002,parent=null){
 if(parent&&parent.schema!==BOARD_ATTENTION)throw Error('state warm-start requires a v3 board-attention checkpoint');
 const w=new Float64Array(STATE_SIZE);w.set(parent?.w??initialBoardWeights(seed));
 return {schema:STATE_ATTENTION,ruleset:RULESET,seed,lr,games:0,w,m:new Float64Array(STATE_SIZE),v:new Float64Array(STATE_SIZE),
  ...(parent?{parent:{schema:parent.schema,games:parent.games,weightHash:weightHash(parent)}}:{})};
}
export const weightHash=model=>createHash('sha256').update(JSON.stringify(Array.from(model.w))).digest('hex');
export function actor(model,learn=false){const states=model.schema===STATE_ATTENTION,att=states||model.schema===ATTENTION||model.schema===BOARD_ATTENTION,trace=learn?new Float64Array(policySize(model.schema)):null;let choices=0;
 const choose=(rows,r,tokens,labels)=>{choices+=Number(rows.length>1);return att?attentionChoice(model.w,rows,tokens,labels,r,trace,EPS):scoreChoice(model.w,rows,r,trace);};
 return {name:states?'随从状态自注意力策略':model.schema===BOARD_ATTENTION?'战场自注意力策略':att?'注意力自博弈策略':'自博弈策略',trace,get choices(){return choices;},
  hero(offer,r){return offer[choose(offer.map(h=>[hashed('hero/'+h.id),1]),r,att&&stateTokens({},offer),att&&offer.map(h=>h.id)).index].id;},
  act(v,legal,r){if(legal.length===1)return {action:legal[0],reason:'唯一合法动作'};
   const q=choose(actionFeatures(v,legal),r,att&&stateTokens(v,null,null,states),legal);return {action:legal[q.index],reason:'模型在 '+legal.length+' 个合法动作中采样（概率 '+q.prob.toFixed(3)+'）'};},
  order(v,r){const o=facts(v),rest=v.board.flatMap((c,i)=>c?[i]:[]),out=[];
   while(rest.length>1){const pos=out.length===0?'front':out.length>=3?'back':'middle';
    const rows=rest.map(i=>{const f=[];describe(f,11*128+32,'order/'+pos,v.board[i],o,'unit');put(f,hashed('order/'+pos+'/atk'),stat(v.board[i].atk));put(f,hashed('order/'+pos+'/hp'),stat(v.board[i].hp));return f;});
    out.push(rest.splice(choose(rows,r,att&&stateTokens(v,null,out,states),att&&rest.map(i=>'order/'+pos+'/'+i)).index,1)[0]);}return out.concat(rest);}
 };
}
export function update(model,rank,seats,learningSeats=[0,1,2,3,4,5,6,7]){
 if(rank.length!==8||new Set(rank).size!==8||rank.some(x=>!Number.isInteger(x)||x<0||x>7)||seats.length!==8)throw Error('invalid eight-seat rank');
 const learners=new Set(learningSeats);
 if(!learners.size||learners.size!==learningSeats.length||learningSeats.some(s=>!rank.includes(s)))throw Error('invalid learning seats');
 const dim=policySize(model.schema),g=new Float64Array(dim);let norm=0;for(let place=0;place<8;place++){if(!learners.has(rank[place]))continue;
  const t=seats[rank[place]].trace,R=rankReward(place+1)/learners.size;if(t?.length!==dim)throw Error('missing seat trajectory');
  for(let j=0;j<dim;j++)g[j]+=R*t[j];}
 for(const x of g)norm+=x*x;const clip=Math.min(1,10/(Math.sqrt(norm)||1)),t=++model.games;
 // Record the first completed game under these rewards, not the first game under a previous objective.
 if(model.rewardObjective!==OBJECTIVE)model.rewardFromGame=t;
 model.rewardObjective=OBJECTIVE;
 const a=1-Math.pow(.9,t),b=1-Math.pow(.999,t);
 for(let j=0;j<dim;j++){const x=g[j]*clip;model.m[j]=.9*model.m[j]+.1*x;model.v[j]=.999*model.v[j]+.001*x*x;
 model.w[j]+=model.lr*(model.m[j]/a)/(Math.sqrt(model.v[j]/b)+1e-8);}
 return Math.sqrt(norm);
}
