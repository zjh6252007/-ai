import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {CARDS,rng} from './rules.mjs';import {types} from './neutral.mjs';import {legal,runGame} from './engine.mjs';
import {IDS,makeProfile} from './rule-profiles.mjs';
import {newModel,weightHash} from './learned-policy.mjs';import {train,saveModel,loadModel} from './selfplay.mjs';
const by=k=>({...CARDS.find(c=>c.id===k||c.name===k)}),drake=by('BG28_590'),rider=by('BG25_001'),crew=by('BG37_238'),haggler=by('BG37_031'),artisan=by('BG37_001');
const v={turn:1,tier:1,gold:10,cost:1,hp:30,armor:15,shop:[],hand:[],board:[],discover:[],activeTribes:['龙','海盗','亡灵']};
const pick=(p,opts,...allowed)=>{const s={...v,...opts};return p.act(s,allowed.length?allowed:legal(s),rng(7)).action;};
test('标准 / 综合：不提前升本；因跳过或钱不足耽误时补升；六本的血量不计护甲',()=>{
 for(const [id,turns] of [['standard',[2,5,7,10]],['balanced',[2,4,6,8]]]){
  const p=makeProfile(id);for(const [i,t] of turns.entries()){
   assert.notEqual(pick(p,{tier:i+1,turn:t-1},'level','end'),'level');
   assert.equal(pick(p,{tier:i+1,turn:t},'level','end'),'level');assert.equal(pick(p,{tier:i+1,turn:t,gold:0},'end'),'end');
   assert.equal(pick(p,{tier:i+1,turn:t+1},'level','end'),'level');
  }
  for(const hp of [14,15,16])assert.equal(pick(p,{tier:5,turn:13,hp,armor:100},'level','end'),id==='balanced'&&hp===16?'level':'end');
  assert.equal(pick(p,{tier:5,turn:12,hp:30,gold:0,cost:5},'end'),'end');
 }
});
test('激进有钱必升直到六本；快攻买得起先买，零费以外绝不升本',()=>{
 const a=makeProfile('aggressive'),r=makeProfile('rush');
 for(let tier=1;tier<=5;tier++)assert.equal(pick(a,{shop:[crew],tier},'buy:0','end','level'),'level');
 assert.equal(pick(a,{tier:6,shop:[crew]},'buy:0','end'),'buy:0');
 assert.equal(pick(r,{shop:[crew],cost:0},'level','end','buy:0'),'buy:0');
 assert.equal(pick(r,{cost:0},'level','end'),'level');
 for(const cost of [1,2,7])assert.equal(pick(r,{cost},'level','end'),'end');
 const x={id:'x',name:'test',tier:1,atk:20,hp:20};for(const p of [a,r,makeProfile('standard')])
  assert.equal(pick(p,{tier:4,board:[x,x],shop:[artisan,x]},'buy:0','buy:1','end'),'buy:1');
});
test('综合：首回合之后一本规则不变；二本优先工匠，其余随从按攻+血+星',()=>{
 for(const c of [drake,rider,artisan,haggler])assert.ok(c.name);
 const p=makeProfile('balanced',{}),big={...crew,atk:15,hp:15};
 for(const c of [rider,drake])assert.equal(pick(p,{turn:3,shop:[big,c]},'buy:0','buy:1'),'buy:1');
 assert.equal(pick(p,{tier:2,turn:3,shop:[{...haggler,atk:100},artisan]},'buy:0','buy:1'),'buy:1');
 assert.equal(pick(p,{tier:2,turn:3,shop:[haggler,big]},'buy:0','buy:1'),'buy:1');
 assert.equal(pick(p,{tier:2,turn:3,shop:[artisan,haggler,big]},'buy:1','buy:2'),'buy:2');
 assert.equal(pick(p,{turn:3,shop:[crew,big]},'buy:0','buy:1'),'buy:1');
 const x={...crew,atk:4,hp:3,tier:1},y={...rider,atk:3,hp:3,tier:2},z={...rider,atk:4,hp:3,tier:2};
 assert.equal(pick(p,{turn:3,tier:2,shop:[y,x,z]},'buy:0','buy:1','buy:2'),'buy:2');
 p.onBought(drake);assert.equal(p.lockedTribe,null); // opener preference alone never establishes a tribe lock
});
test('综合：第一回合按可买随从格子均匀抽样，不按身材、三连、触发牌或法术加权',()=>{
 const p=makeProfile('balanced',{'龙':{triggers:[drake.id]}}),spell={id:'s',kind:'spell',name:'法术',cost:1};
 const s={...v,gold:3,board:[drake,drake],shop:[spell,drake,null,{...crew,atk:100},rider,{...haggler,buyCost:9}]};
 const allowed=legal(s),choose=r=>p.act(s,allowed,r).action;
 for(const [u,i] of [[0,1],[.3333,1],[1/3,3],[.6666,3],[2/3,4],[.99999,4]])assert.equal(choose(()=>u),'buy:'+i);
 const draws=seed=>{const r=rng(seed);return Array.from({length:30},()=>choose(r));};
 assert.deepEqual(draws(42),draws(42));assert.notDeepEqual(draws(42),draws(43));
 const noDraw=()=>{throw Error('single or zero candidates must not sample');};
 assert.equal(p.act(s,['end','buy:0','buy:3'],noDraw).action,'buy:3');assert.equal(p.act(s,['end','buy:0'],noDraw).action,'end');
 p.onBought(drake);assert.equal(choose(noDraw),'buy:1'); // a tribe lock still applies to subsequent same-turn buys
});
const fixture={'海盗':{triggers:[crew.name],priority:[haggler.id]},'龙':{triggers:[drake.id]}};
test('综合：只在实际买入时锁族；双种族可买，不为异族凑三连；满场先换异族',()=>{
 const p=makeProfile('balanced',fixture);
 assert.equal(pick(p,{turn:3,tier:2,shop:[artisan,crew]},'buy:0','buy:1'),'buy:1');assert.equal(p.lockedTribe,null);
 assert.equal(pick(p,{shop:[crew],gold:0},'freeze-end','end'),'freeze-end');assert.equal(p.lockedTribe,null);
 assert.equal(pick(p,{discover:[crew]},'discover:0'),'discover:0');assert.equal(p.lockedTribe,null);
 p.onBought(crew);assert.equal(p.lockedTribe,'海盗');
 const dual={...crew,name:'两族测试随从',id:'dual',tribes:['龙','海盗']};
 assert.equal(pick(p,{shop:[drake,dual],board:[drake,drake]},'buy:0','buy:1','end'),'buy:1');
 assert.equal(pick(p,{shop:[drake]},'buy:0','end'),'end');
 assert.equal(pick(p,{turn:3,shop:[crew,haggler]},'buy:0','buy:1','end'),'buy:1');
 const board=[{...drake,atk:999,hp:999},...Array(6).fill(crew)];
 assert.equal(pick(p,{board,hand:[haggler]},'sell:0','sell:1','end'),'sell:0');
 assert.equal(pick(p,{board:board.slice(1),hand:[haggler]},'play:0','end'),'play:0');
 assert.equal(pick(p,{board,hand:[]},'sell:0','end'),'end');
 assert.equal(p.forSeat().lockedTribe,null);p.onBought(drake);assert.equal(p.lockedTribe,'海盗');
});
test('种族配置检查：核对卡池、拒绝中立触发牌、拒绝歧义',()=>{
 assert.throws(()=>makeProfile('balanced',{'海盗':{triggers:[artisan.id]}}),/该种族/);
 assert.throws(()=>makeProfile('balanced',{'龙':{triggers:['missing']}}),/该种族/);
 const dual=CARDS.find(c=>types(c).length===2);assert(dual);
 const [a,b]=types(dual);assert.throws(()=>makeProfile('balanced',{[a]:{triggers:[dual.id]},[b]:{triggers:[dual.id]}}),/一个锁定种族/);
});
test('真实混合对局跑完：记录确认买入后的过滤，席位和下一局相互独立',()=>{
 const policies=IDS.map(id=>makeProfile(id,fixture)),seatPolicy=[...policies,...policies];
 const opt={auditStock:true,activeTribes:['海盗','亡灵','龙','恶魔','机械']};const g=runGame(42,seatPolicy,opt);
 assert.equal(g.rank.length,8);assert.equal(g.end,'last-standing');assert.deepEqual(g.seats.map(s=>s.policy),seatPolicy.map(p=>p.name));
 let nLocked=0,nVerified=0;
 for(const seat of [3,7]){
  let locked=null;for(const h of g.history)for(const r of h.recruit.filter(r=>r.seat===seat))for(const d of r.decisions.filter(d=>d.action.startsWith('buy:'))){
   const c=by(d.card.replace(/^金色·/,''));assert.ok(c.name);
   if(locked){assert(types(c).includes(locked),d.card);nVerified++;}
   if(!locked&&(c.id===crew.id||c.id===drake.id)){locked=types(c)[0];nLocked++;}
  }
 }
 assert(nLocked>0&&nVerified>0);assert.equal(policies[3].lockedTribe,null);
 assert.deepEqual(runGame(42,seatPolicy,{...opt,record:false}).rank,g.rank);
});
test('训练：四个固定陪练不参与更新，轮换与断点继承，显式设 0 可切回纯自博弈',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rule-roster-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const f=path.join(dir,'m.json'),a=newModel(220),b=newModel(220),opts={rulePolicies:IDS,tribeRules:fixture};
 const rosters=[];train(a,2,g=>rosters.push(g.ruleSeats),opts);assert.deepEqual(rosters,[[0,1,2,3],[1,2,3,4]]);
 train(b,1,undefined,opts);saveModel(f,b);const c=loadModel(f);assert.deepEqual(c.trainRulePolicies,IDS);assert.deepEqual(c.trainTribeRules,fixture);
 train(c,1);assert.equal(weightHash(c),weightHash(a));assert.equal(c.choices,a.choices);
 train(c,1,g=>assert.deepEqual(g.ruleSeats,[]),{curveSeats:0});assert.equal(c.trainRulePolicies,undefined);
 assert.throws(()=>train(c,1,undefined,{curveSeats:2,rulePolicies:['rush']}),/只指定/);
 assert.throws(()=>train(c,1,undefined,{rulePolicies:Array(8).fill('rush')}),/1 到 7/);
});
