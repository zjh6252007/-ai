import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';import path from 'node:path';import fs from 'node:fs';
import {DIM,newModel,rankReward,scoreChoice,actor,distribution,update,weightHash,actionFeatures} from './learned-policy.mjs';
import {train,loadModel,saveModel,evaluate,TRAIN_END} from './selfplay.mjs';
import {runGame} from './engine.mjs';import {rng,CARDS} from './rules.mjs';
import {OBJECTIVE,TOP4_OBJECTIVE,assessTop4First} from './top4-objective.mjs';
const table=[0,1,2,3,4,5,6,7];
test('signed placement points are applied in full by final rank, not seat number',()=>{
 const points=[4,2,1,0,-1,-2,-3,-4];assert.deepEqual(table.map(i=>rankReward(i+1)),points);
 for(const i of [0,9,2.5,NaN])assert.throws(()=>rankReward(i));
 const m=newModel(),seats=table.map(()=>actor(m,true)),rank=[3,1,2,0,7,6,4,5];
 for(const i of table)seats[i].trace[i]=1;
 update(m,rank,seats);
 rank.forEach((seat,p)=>{assert.equal(m.m[seat],.1*points[p]/8);assert.equal(Math.sign(m.w[seat]),Math.sign(points[p]));});
});
test('the top-four gate is strict and a higher win rate never rescues a failed gate',()=>{
 const gate=(top,lo,hi)=>assessTop4First({top4Rate:{approx95:[top,.1]},winRate:{approx95:[lo,hi]}});
 assert.deepEqual(gate(-.01,.02,.06),{margin:-.01,top4Passed:false,secondary:'not-tested'});
 assert.equal(gate(-.009,.01,.04).secondary,'improved');assert.equal(gate(-.009,-.01,.02).secondary,'inconclusive');
 assert.equal(gate(.02,-.05,-.01).secondary,'worse');
});
test('score of chosen epsilon-softmax action agrees with finite differences; forced action produces zero gradient',()=>{
 const m=newModel(),rows=[[12,1,4,.7],[12,-2],[3,.4,4,-1]];m.w[12]=.8;m.w[4]=-.4;
 const tr=new Float64Array(DIM),idx=scoreChoice(m.w,rows,()=>.1,tr).index;
 for(const j of [3,4,12]){const x=m.w[j],h=1e-6;m.w[j]=x+h;const a=Math.log(distribution(m.w,rows).p[idx]);m.w[j]=x-h;const b=Math.log(distribution(m.w,rows).p[idx]);m.w[j]=x;assert.ok(Math.abs((a-b)/(2*h)-tr[j])<2e-8);}
 const one=new Float64Array(DIM);assert.equal(scoreChoice(m.w,[rows[0]],()=>0,one).prob,1);assert.ok(one.every(x=>x===0));
});
test('zero weights imply uniform over legal actions, hidden information and final ranks are not policy inputs',()=>{
 const v={turn:2,gold:4,hp:30,tier:1,cost:4,shop:[CARDS[0]],board:[CARDS[1]],hand:[],discover:[]},a=['buy:0','sell:0','end'];
 const f=actionFeatures(v,a);assert.deepEqual(f,actionFeatures({...v,seat:4,opponents:[CARDS[5]],futureRank:1},a));
 const model=newModel();for(const x of distribution(model.w,f).p)assert.ok(Math.abs(x-1/3)<1e-10);
 const agent=actor(model);for(let i=0;i<50;i++)assert.ok(a.includes(agent.act(v,a,rng(i)).action));
 assert.equal(agent.trace,null);
});
test('8 actors share frozen weights during match but not seat traces; ranking alone updates after finish; same seed reproduces update',()=>{
 const m=newModel(12),s=table.map(()=>actor(m,true)),before=weightHash(m);
 assert.notEqual(s[0].trace,s[1].trace);const g=runGame(12,s,{record:false,auditStock:true});assert.equal(weightHash(m),before);assert.ok(s.every(a=>a.choices>0));
 update(m,g.rank,s);assert.notEqual(weightHash(m),before);const another=newModel(12);train(another,1);assert.equal(weightHash(m),weightHash(another));assert.equal(m.games,1);
});
test('resume preserves Adam state and next unused game seed, exactly matching uninterrupted training',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tavern-rank-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const f=path.join(dir,'model.json'),a=newModel(55),b=newModel(55);train(a,4);
 train(b,2);saveModel(f,b);const c=loadModel(f),seeds=[];train(c,2,x=>seeds.push(x.seed));assert.deepEqual(seeds,[57,58]);for(const k of ['w','m','v'])assert.deepEqual(c[k],a[k]);assert.equal(c.choices,a.choices);
 assert.equal(c.rewardObjective,OBJECTIVE);assert.equal(c.rewardFromGame,1);
 const legacy=JSON.parse(fs.readFileSync(f,'utf8'));delete legacy.rewardObjective;delete legacy.rewardFromGame;
 fs.writeFileSync(f,JSON.stringify(legacy));const resumed=loadModel(f);train(resumed,1);saveModel(f,resumed);assert.equal(loadModel(f).rewardFromGame,3);
 const data=JSON.parse(fs.readFileSync(f,'utf8'));data.w[0]+=1;fs.writeFileSync(f,JSON.stringify(data));assert.throws(()=>loadModel(f),/hash/);assert.throws(()=>train(newModel(TRAIN_END-1),2));
});
test('resuming the old top-four checkpoint switches the objective once; inference leaves it unchanged',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tavern-points-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'continued.json'),old=new URL('./model-v14-top4-3584-curve4-no-naga.json',import.meta.url);
 const c=loadModel(old);assert.equal(c.rewardObjective,TOP4_OBJECTIVE);assert.equal(c.rewardFromGame,2049);
 train(c,1);saveModel(file,c);const next=loadModel(file);assert.equal(next.games,3585);
 assert.equal(next.rewardObjective,OBJECTIVE);assert.equal(next.rewardFromGame,3585);
 train(next,1);assert.equal(next.rewardFromGame,3585);assert.equal(loadModel(old).rewardObjective,TOP4_OBJECTIVE);
 const broken=JSON.parse(fs.readFileSync(file));broken.rewardObjective='unknown';fs.writeFileSync(file,JSON.stringify(broken));assert.throws(()=>loadModel(file),/unknown training reward/);
});
test('held-out paired opponents, rotated seats, reproducible and frozen evaluation, rejects training-region seeds',()=>{
 const m=newModel(91);train(m,2);const hash=weightHash(m),out=evaluate(m,2,TRAIN_END);assert.equal(m.games,2);assert.equal(weightHash(m),hash);
 assert.deepEqual(evaluate(m,2,TRAIN_END),out);for(const x of Object.values(out.comparisons)){assert.equal(x.beforeRanks.length,2);assert.equal(x.after.meanPoints,x.afterRanks.reduce((n,p)=>n+rankReward(p),0)/2);assert.ok([...x.beforeRanks,...x.afterRanks].every(n=>n>=1&&n<=8));}
 assert.throws(()=>evaluate(m,2,91));
});
