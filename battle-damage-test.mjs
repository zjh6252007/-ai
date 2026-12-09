import assert from 'node:assert/strict';
import {test} from 'node:test';
import {combatDamageCap,startingHealth} from './rules.mjs';
import {runGame} from './engine.mjs';
import {planner,baseline} from './agents.mjs';
import {drawTribes} from './lobby-sampling.mjs';

test('damage cap breakpoints, including exactly five and exactly four real players',()=>{
  for(const n of [5,6,7,8]){
    assert.deepEqual([1,2,3,4,7,8,60].map(t=>combatDamageCap(t,n)),[5,5,5,10,10,15,15]);
  }
  for(const n of [0,1,2,3,4])for(const t of [1,3,4,7,8,60])assert.equal(combatDamageCap(t,n),null);
  assert.deepEqual(['smith','broker','blade','warden'].map(startingHealth),[45,45,45,51]);
});

test('replay and HP settlement use the same round-wide cap, not the number left after earlier fights',()=>{
  const g=runGame(0,[planner,...Array(7).fill(baseline)],{activeTribes:drawTribes(0)});
  for(const seat of g.history[0].recruit)assert.equal(seat.start.hp,seat.start.hero==='warden'?51:45);
  let clipped=false,unlimited=false,crossed=false,ghost=false;
  for(const h of g.history){
    const live=h.recruit.filter(r=>r.end.hp>0).length;
    const cap=live<=4?null:h.turn<=3?5:h.turn<=7?10:15;
    for(const b of h.battles){
      assert.equal(b.damageCap,cap);assert.equal(b.damage,Math.min(b.rawDamage,cap??Infinity));
      if(b.winner===-1){assert.equal(b.damage,0);continue;}
      const loser=b.winner===1?b.left:b.right;
      if(!(b.ghost&&loser===b.right)){
        const seat=h.recruit.find(r=>r.seat===loser).end;
        assert.equal(h.hp[loser],Math.max(0,seat.hp-Math.max(0,b.damage-seat.armor)));
      }
      clipped||=b.damage<b.rawDamage;unlimited||=cap===null&&b.damage>15;ghost||=b.ghost;
    }
    crossed||=live>4&&h.hp.filter(hp=>hp>0).length<=4;
  }
  assert(clipped&&unlimited&&crossed&&ghost);
});
