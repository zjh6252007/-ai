import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {DIM,newModel,update,weightHash} from './learned-policy.mjs';
import {train,loadModel,saveModel} from './selfplay.mjs';
import {summarize} from './one-vs-seven.mjs';

test('教练赢了也不取它的轨迹；学习席奖励使用八人真实名次',()=>{
  const model=newModel(),ps=Array.from({length:8},()=>({trace:new Float64Array(DIM)}));
  ps[0]={get trace(){throw Error('read fixed teacher trace');}};
  ps[3].trace[20]=7;ps[4].trace[21]=7;
  assert.equal(update(model,[0,1,2,3,4,5,6,7],ps,[1,2,3,4,5,6,7]),1);
  assert.equal(model.w[20],0);assert(model.w[21]<0); // Fourth scores 0; fifth scores -1, even when a teacher wins.
  assert.throws(()=>update(model,[0,1,2,3,4,5,6,7],ps,[]));
});
test('混合桌轮换、断点继承及返回纯自对弈',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tavern-mixed-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const pathTo=path.join(dir,'checkpoint.json'),seats=[],a=newModel(207),b=newModel(207);
  const mix={curveSeats:1,lobby:'five-no-naga'};
  const collect=g=>{seats.push(g.ruleSeats[0]);assert.equal(g.ruleSeats.length,1);assert(!g.activeTribes.includes('纳迦'));};
  train(a,8,collect,mix);assert.deepEqual(seats,[0,1,2,3,4,5,6,7]);
  train(b,3,undefined,mix);saveModel(pathTo,b);const c=loadModel(pathTo);train(c,5);
  assert.equal(weightHash(c),weightHash(a));assert.equal(c.choices,a.choices);assert.equal(c.curveTrainingGames,8);
  train(c,1,g=>assert.deepEqual(g.ruleSeats,[]),{curveSeats:0});assert.equal(c.curveTrainingGames,8);
  assert.throws(()=>train(c,1,undefined,{curveSeats:8}));
});
test('有陪练评估：只对照七个学习座位，不把陪练算作旧模型',()=>{
  const order=[1,2,3,4,5,6,7,8],block={ruleSeat:1,controlRankByFinish:order,games:order.slice(1).map(newSeat=>({newSeat,rankByFinish:order}))};
  const s=summarize([block,block]);
  assert.equal(s.fixedRule.winRate,1);assert.equal(s.sixOldOpponents.entries,84);assert.equal(s.matchedControl.entries,14);
  assert.equal(s.matchedControl.top4Rate,3/7);assert.equal(s.candidate.winRate,0);assert.deepEqual(s.differences.top4Rate.approx95,[0,0]);
});
test('四陪练轮换覆盖所有座位，评估分开统计 1 个实验席 / 3 个旧版 / 4 个规则席',()=>{
  const old=newModel(22),seatCount=Array(8).fill(0);
  train(old,8,g=>{assert.equal(new Set(g.ruleSeats).size,4);for(const seat of g.ruleSeats)seatCount[seat]++;},{curveSeats:4,lobby:'five-no-naga'});
  assert.deepEqual(seatCount,Array(8).fill(4));assert.equal(old.trainCurveSeats,4);
  const order=[1,2,3,4,5,6,7,8],block={ruleSeats:[7,8,1,2],controlRankByFinish:order,games:[3,4,5,6].map(newSeat=>({newSeat,rankByFinish:order}))};
  const s=summarize([block,block]);assert.equal(s.candidate.entries,8);assert.equal(s.matchedControl.entries,8);assert.equal(s.threeOldOpponents.entries,24);
  assert.equal(s.fixedRule.entries,32);assert.equal(s.matchedControl.top4Rate,.5);assert.equal(s.fixedRule.winRate,.25);
});
