import assert from 'node:assert/strict';
import {workerData,parentPort} from 'node:worker_threads';
import {actor} from './learned-policy.mjs';
import {loadModel} from './selfplay.mjs';
import {runGame} from './engine.mjs';
import {drawTribes} from './lobby-sampling.mjs';
import {winnerRow} from './champion-audit.mjs';
import {turn24} from './scheduled-level.mjs';

const {files,jobs}=workerData, focal=loadModel(files.focal), old=loadModel(files.opponent);
const rows=[];
for(const {seed,id,seat,activeTribes,control} of jobs){
  assert.deepEqual(activeTribes,drawTribes(seed));assert.equal(new Set(activeTribes).size,5);assert(!activeTribes.includes('纳迦'));
  const play=policy=>runGame(seed,Array.from({length:8},(_,j)=>j===seat-1?policy:actor(old,false)),{record:true,activeTribes});
  // Each of the eight seats is independently replayed against the archived control.
  const replayed=(id-1)%257===0;
  if(replayed){
    const check=play(actor(focal,false));
    assert.deepEqual(check.rank.map(s=>s+1),control.rankByFinish);
    assert.equal(check.end,control.ending);
  }
  const levels=[],g=play(turn24(actor(focal,false),e=>levels.push(e)));
  const logs=g.history.map(h=>h.recruit.find(r=>r.seat===seat-1)).filter(Boolean);
  const turns=[2,4].map(turn=>{
    const log=logs.find(r=>r.start.turn===turn),events=levels.filter(e=>e.turn===turn);
    assert(events.length<=1);
    const e=events[0];
    if(e){
      const d=log.decisions.find(d=>d.atMs===e.atMs);
      assert.equal(d.action,'level');assert.equal(d.goldBefore,e.gold);assert.equal(d.goldBefore-d.goldAfter,e.cost);
      assert(log.end.tier>=e.to);
    }
    return {turn,startTier:log?.start.tier??null,endTier:log?.end.tier??null,endBoard:log?.end.board.length??null,event:e??null};
  });
  const {progression,...champion}=winnerRow(g,id);
  rows.push({id,replayed,scheduled:{rank:g.rank.indexOf(seat-1)+1,rankByFinish:g.rank.map(s=>s+1),turns,finalTier:logs.at(-1).end.tier},champion});
}
parentPort.postMessage(rows);
