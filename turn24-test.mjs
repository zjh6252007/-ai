import test from 'node:test';
import assert from 'node:assert/strict';
import {turn24} from './scheduled-level.mjs';
test('只在指定回合且合法时从指定等级升本，并保留原策略采样',()=>{
  let calls=0,events=[];const r={},orig={action:'end',reason:'normal'};
  const base={name:'test',hero:()=>2,order:()=>[1,0],act:(_v,_l,rng)=>{assert.equal(rng,r);calls++;return orig;}};
  const preset=turn24(base,e=>events.push(e));
  const action=(turn,tier,legal)=>preset.act({turn,tier,cost:4,gold:6,clock:{nextAtMs:0}},legal,r);
  assert.equal(action(2,1,['end','level']).action,'level');assert.equal(action(4,2,['level','end']).action,'level');
  for(const [turn,tier,l] of [[1,1,['level','end']],[3,2,['level','end']],[2,1,['end']],[2,2,['level','end']],[4,3,['level','end']],[5,2,['level','end']]])assert.equal(action(turn,tier,l),orig);
  assert.equal(calls,8);assert.deepEqual(events.map(e=>[e.turn,e.from,e.to]),[[2,1,2],[4,2,3]]);
  assert.equal(preset.hero,base.hero);assert.equal(preset.order,base.order);
});
