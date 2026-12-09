import assert from 'node:assert/strict';
import test from 'node:test';
import {onceFree,summary} from './free-tier-trial.mjs';
const view=(tier,cost)=>({tier,cost,clock:{nextAtMs:0},turn:6,hp:20,gold:8,shop:[{name:'test',tier:2}]});
const base=action=>({act:(v,list,r)=>{r();return {action};}});
test('exactly one free legal tier 1 decision changes, with normal RNG consumption in both arms',()=>{
  for(const force of [false,true]){
    let calls=0;const r=()=>++calls;
    const {policy,state}=onceFree(base('buy:0'),force);
    for(const [v,list] of [[view(1,1),['buy:0','level']],[view(1,0),['buy:0']],[view(2,0),['buy:0','level']]]){
      assert.equal(policy.act(v,list,r).action,'buy:0');assert.equal(state.opportunity,null);}
    assert.equal(policy.act(view(1,0),['level','buy:0'],r).action,force?'level':'buy:0');
    assert.equal(policy.act(view(1,0),['level','buy:0'],r).action,'buy:0');assert.equal(calls,5);
    assert.equal(state.overrides,Number(force));assert.equal(state.boughtHigher,force?1:2);
  }
});
test('natural level at first opportunity is not classified as a replaced action',()=>{
  const {policy,state}=onceFree(base('level'),true);
  assert.equal(policy.act(view(1,0),['buy:0','level'],()=>0).action,'level');assert.equal(state.overrides,0);
});
test('top four and wins are computed from within-pair outcomes; identical arms have zero interval width',()=>{
  assert.equal(summary([]),null);
  const pairs=[[5,4],[1,1],[4,5],[6,1]].map(([a,b])=>({control:{rank:a},forced:{rank:b}}));
  const a=summary(pairs);assert.equal(a.metrics.top4Rate.control,.5);assert.equal(a.metrics.top4Rate.forced,.75);
  assert.equal(a.metrics.top4Rate.increasedPairs,2);assert.equal(a.metrics.top4Rate.decreasedPairs,1);
  assert.equal(a.metrics.winRate.delta,.25);
  assert.deepEqual(summary(pairs.map(p=>({...p,forced:p.control}))).metrics.top4Rate.approx95,[0,0]);
});
