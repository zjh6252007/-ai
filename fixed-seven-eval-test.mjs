import test from 'node:test';import assert from 'node:assert/strict';
import {tableAt,pairedCheck} from './fixed-seven-eval.mjs';
import {newStateModel,weightHash,rankReward} from './learned-policy.mjs';
const expected={aggressive:1,balanced:3,model:1,rush:1,standard:2};
test('每局恰好一个模型和 3/2/1/1 个规则对手；连续 8 局各席位都坐过模型',()=>{
 const visits=Array(8).fill(0);
 for(let i=0;i<56;i++){
  const t=tableAt(i);assert.equal(t.length,8);assert.deepEqual(Object.fromEntries(Object.keys(expected).map(k=>[k,t.filter(x=>x===k).length])),expected);
  assert.equal(t.indexOf('model'),i%8);visits[t.indexOf('model')]++;
 }assert.deepEqual(visits,Array(8).fill(7));
});
test('两桌使用相同阵容与座位；冻结同一模型时逐局名次完全复现，不产生训练步骤',()=>{
 const m=newStateModel(123);const before=weightHash(m);const d=pairedCheck(m,m,3912000000,8);
 assert.deepEqual(d.opponentCounts,{balanced:3,standard:2,aggressive:1,rush:1});assert.equal(d.heroes,false);assert.deepEqual(d.before,d.after);
 assert.equal(d.after.meanPoints,d.rows.reduce((n,r)=>n+rankReward(r.after),0)/8);
 for(const [i,row] of d.rows.entries()){assert.deepEqual(row.oldFinish,row.newFinish);assert.deepEqual([...row.newFinish].sort(),[1,2,3,4,5,6,7,8]);
  assert.equal(row.after,row.newFinish.indexOf(row.seat)+1);assert.equal(row.table[row.seat-1],'model');assert.deepEqual(row.table,tableAt(i));}
 assert.equal(m.games,0);assert.equal(weightHash(m),before);
});
