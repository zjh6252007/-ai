import assert from 'node:assert/strict';
import test from 'node:test';
import {drawTribes} from './lobby-sampling.mjs';
import {summarize} from './one-vs-seven.mjs';
import {newModel,weightHash} from './learned-policy.mjs';
import {train} from './selfplay.mjs';
const order=[1,2,3,4,5,6,7,8];
test('rotate new seat all eight ways; zero change vs identical seat baseline, ties handled by game rank',()=>{
  const block={allOldRankByFinish:order,games:order.map(newSeat=>({newSeat,rankByFinish:order,ending:'last-standing'}))};
  const s=summarize([block,block]);assert.equal(s.candidate.entries,16);assert.equal(s.sevenOldOpponents.entries,112);
  assert.equal(s.candidate.top4Rate,.5);assert.equal(s.allOldMatchedSeat.winRate,.125);assert.equal(s.candidate.meanRank,4.5);
  for(const d of Object.values(s.differences))assert.deepEqual(d,{delta:0,approx95:[0,0]});
  assert(s.acceptance.top4Passed);assert.equal(s.acceptance.secondary,'inconclusive');
});
test('each win counted once, seven old seats not seven independent control games',()=>{
  const block={allOldRankByFinish:order,games:order.map(newSeat=>({newSeat,rankByFinish:[newSeat,...order.filter(x=>x!==newSeat)]}))};
  const s=summarize([block,block]);assert.equal(s.candidate.winRate,1);assert.equal(s.sevenOldOpponents.winRate,0);
  assert.equal(s.allOldMatchedSeat.wins,2);assert.equal(s.differences.winRate.delta,.875);assert.equal(s.differences.meanRank.delta,-3.5);
});
test('seeded five-tribe lobby is shared by training and evaluation, inherited on resume; normal training still allowed',()=>{
  for(let seed=0;seed<256;seed++){const xs=drawTribes(seed);assert.equal(new Set(xs).size,5);assert(!xs.includes('纳迦'));}
  const a=newModel(707),b=newModel(707),seen=[];
  train(a,2,v=>seen.push(v.activeTribes),{lobby:'five-no-naga'});
  train(b,1,()=>{},{lobby:'five-no-naga'});train(b,1);
  assert.deepEqual(seen,[drawTribes(707),drawTribes(708)]);assert.equal(b.trainLobby,'five-no-naga');
  assert.equal(weightHash(a),weightHash(b));assert.throws(()=>train(b,1,()=>{},{lobby:'unknown'}));
});
